import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Progress } from '../types'

const progress = atom({ plugin: 'voortgangsbalk', key: 'progress' } as const, null)

const WIDTH = 30

function clock(seconds: number): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`
}

/** Hoe ver de taak is, van 0 tot 1, en of dat een schatting is. */
export function ratioOf(p: Progress): { ratio: number; estimated: boolean } {
  if (p.total > 0) {
    // Een stap die bezig is telt voor de helft, zodat de balk niet stilstaat.
    const ratio = Math.min(1, (p.done + 0.5 * (p.active ?? 0)) / p.total)
    return { ratio, estimated: false }
  }
  // Geen takenlijst: schat op basis van het aantal acties, nooit boven 90%.
  return { ratio: Math.min(0.9, 1 - Math.exp(-p.tools / 12)), estimated: true }
}

const SPINNER = ['|', '/', '-', '\\']

/** De statusregel, programmer-style: `[=====>....]  38%  stap 2/4  00:01:12  |` */
export function statusOf(p: Progress): string {
  const elapsed = Math.max(0, p.now - p.startedAt)
  const time = clock(Math.round(elapsed / 1000))
  const { ratio, estimated } = ratioOf(p)
  const pct = `${estimated ? '~' : ''}${Math.round(ratio * 100)}%`.padStart(5)
  const what = estimated ? `${p.tools} ops` : `stap ${Math.min(p.total, p.done + 1)}/${p.total}`
  const spin = SPINNER[Math.floor(elapsed / 250) % SPINNER.length]
  return `${barOf(ratio)} ${pct}  ${what}  ${time}  ${spin}`
}

/** `[==========>..............]`: '=' gedaan, '>' de kop, '.' nog te gaan. */
export function barOf(ratio: number): string {
  const filled = Math.round(Math.min(1, Math.max(0, ratio)) * WIDTH)
  const body = filled >= WIDTH ? '='.repeat(WIDTH) : '='.repeat(Math.max(0, filled - 1)) + (filled > 0 ? '>' : '') + '.'.repeat(WIDTH - filled)
  return `[${body}]`
}

/** Tweede regel: wat Claude nu doet, als shell-prompt met knipperende cursor. */
export function promptOf(p: Progress): string {
  const cursor = Math.floor((p.now - p.startedAt) / 500) % 2 === 0 ? '_' : ' '
  return `$ ${p.current !== '' ? p.current : 'claude --werkt'}${cursor}`
}

function counts(tasks: Map<string, string>) {
  let done = 0
  let active = 0
  for (const s of tasks.values()) {
    if (s === 'completed') done += 1
    if (s === 'in_progress') active += 1
  }
  return { total: tasks.size, done, active }
}

async function sync($: EngineInterface, tasks: Map<string, string>, current?: string, tool = false) {
  const c = counts(tasks)
  await update($, progress, p =>
    p === null ? p : { ...p, ...c, tools: p.tools + (tool ? 1 : 0), current: current ?? p.current },
  )
}

export const register: Register = on => {
  let tick: Timer | undefined
  // Blijft over beurten heen bestaan: een takenlijst loopt vaak over meerdere berichten.
  const tasks = new Map<string, string>()

  // Vraag Claude om bij elke taak eerst een stappenplan te maken, zodat de balk echte voortgang toont.
  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    const tool = e.tools.includes('TaskCreate') ? 'TaskCreate' : e.tools.includes('TodoWrite') ? 'TodoWrite' : null
    if (tool === null) return composed
    const how =
      tool === 'TaskCreate'
        ? 'create one task per step with TaskCreate before you start, then use TaskUpdate to set each to in_progress when you begin it and completed as soon as it is done'
        : 'write the full list of steps with TodoWrite before you start, then update it to mark each step in_progress when you begin it and completed as soon as it is done'
    return {
      sections: [
        ...composed.sections.filter(s => s.id !== 'voortgangsbalk:plan'),
        {
          id: 'voortgangsbalk:plan',
          scope: 'session',
          text:
            `# Progress tracking\nThe user sees a progress bar computed from your task list. For every request that takes more than one action, ${how}. ` +
            'List every step you expect up front, so the bar shows how much work is done and how much remains; add steps if the plan grows. Keep steps a similar size.',
        },
      ],
    }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      const now = await $.clock.now()
      const c = counts(tasks)
      // Een lijst die helemaal af is, hoort bij een vorige taak.
      if (c.done === c.total) tasks.clear()
      await update($, progress, () => ({ startedAt: now, now, tools: 0, ...counts(tasks), current: '' }))
      tick?.cancel()
      tick = $.clock.every(500, async () => {
        const t = await $.clock.now()
        await update($, progress, p => (p === null ? p : { ...p, now: t }))
      })
    }
    return next(e)
  })

  on('tool.call', { tool: 'TaskCreate' }, async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny === undefined && ran.isError !== true) {
      const id = (ran.result as { task?: { id?: string } } | undefined)?.task?.id
      if (typeof id === 'string') tasks.set(id, 'pending')
      await sync($, tasks)
    }
    return ran
  })

  on('tool.call', { tool: 'TaskUpdate' }, async ($, e, next) => {
    if (!('taskId' in e)) return next(e)
    const ran = await next(e)
    if (ran.deny === undefined && ran.isError !== true && e.status !== undefined) {
      if (e.status === 'deleted') tasks.delete(e.taskId)
      else tasks.set(e.taskId, e.status)
      await sync($, tasks, e.status === 'in_progress' ? (e.activeForm ?? e.subject ?? tasks.get(e.taskId)) : undefined)
    }
    return ran
  })

  on('tool.call', { tool: 'TaskList' }, async ($, e, next) => {
    const ran = await next(e)
    const list = (ran.result as { tasks?: { id: string; status: string }[] } | undefined)?.tasks
    if (ran.deny === undefined && ran.isError !== true && Array.isArray(list)) {
      tasks.clear()
      for (const t of list) tasks.set(t.id, t.status)
      await sync($, tasks)
    }
    return ran
  })

  on('tool.call', { tool: 'TodoWrite' }, async ($, e, next) => {
    if (!('todos' in e)) return next(e)
    const ran = await next(e)
    if (ran.deny === undefined && ran.isError !== true) {
      tasks.clear()
      e.todos.forEach((t, i) => tasks.set(`todo-${i}`, t.status))
      await sync($, tasks, e.todos.find(t => t.status === 'in_progress')?.activeForm)
    }
    return ran
  })

  on('tool.call', async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined) await sync($, tasks, undefined, true)
    return ran
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      tick?.cancel()
      tick = undefined
      await update($, progress, () => null)
    }
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const p = await read($, progress)
    // Niet op e.props.isWorking vertrouwen: de desktop-app meldt die als false terwijl Claude werkt.
    // De balk staat er van turn.start tot turn.complete; daartussen is `progress` niet null.
    if (e.props.hasSurvey || p === null) {
      return next(e)
    }
    const { Box, Text } = $.ui.resolve(e)
    const estimated = ratioOf(p).estimated

    return (
      <Box flexDirection="column" mono>
        <Text mono color={estimated ? 'yellow' : 'green'}>{statusOf(p)}</Text>
        <Text mono dimColor>{promptOf(p)}</Text>
      </Box>
    )
  })
}
