import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Progress } from '../types'

const progress = atom({ plugin: 'voortgangsbalk', key: 'progress' } as const, null)

const WIDTH = 24

function bar(p: Progress): { line: string; label: string } {
  const seconds = Math.max(0, Math.round((p.now - p.startedAt) / 1000))
  const time = seconds >= 60 ? `${Math.floor(seconds / 60)}m${String(seconds % 60).padStart(2, '0')}s` : `${seconds}s`

  if (p.total > 0) {
    const ratio = Math.min(1, p.done / p.total)
    const filled = Math.round(ratio * WIDTH)
    return {
      line: '█'.repeat(filled) + '░'.repeat(WIDTH - filled),
      label: `${Math.round(ratio * 100)}% · ${p.done} klaar, ${p.total - p.done} te gaan · ${time}`,
    }
  }

  // Geen takenlijst: een heen-en-weer schuivend blokje (onbepaalde voortgang).
  const block = 5
  const span = WIDTH - block
  const step = Math.floor((p.now - p.startedAt) / 250) % (span * 2)
  const pos = step <= span ? step : span * 2 - step
  return {
    line: '░'.repeat(pos) + '█'.repeat(block) + '░'.repeat(span - pos),
    label: `nog geen stappenplan · ${p.tools} acties · ${time}`,
  }
}

async function bump($: EngineInterface, counts: { total: number; done: number }, current?: string) {
  await update($, progress, p =>
    p === null ? p : { ...p, ...counts, tools: p.tools + 1, current: current ?? p.current },
  )
}

export const register: Register = on => {
  let tick: Timer | undefined
  const statuses = new Map<string, string>()
  let created = 0

  const counts = () => {
    let done = 0
    let deleted = 0
    for (const s of statuses.values()) {
      if (s === 'completed') done += 1
      if (s === 'deleted') deleted += 1
    }
    return { total: Math.max(0, created - deleted), done }
  }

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
        ...composed.sections,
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
      // Een onafgewerkt stappenplan van een vorige beurt loopt door; een afgewerkt begint opnieuw.
      const before = counts()
      if (before.done >= before.total) {
        statuses.clear()
        created = 0
      }
      await update($, progress, () => ({ startedAt: now, now, tools: 0, ...counts(), current: '' }))
      tick?.cancel()
      tick = $.clock.every(250, async () => {
        const t = await $.clock.now()
        await update($, progress, p => (p === null ? p : { ...p, now: t }))
      })
    }
    return next(e)
  })

  on('tool.call', { tool: 'TaskCreate' }, async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined && ran.deny === undefined && ran.isError !== true) created += 1
    return ran
  })

  on('tool.call', { tool: 'TaskUpdate' }, async ($, e, next) => {
    if (!('taskId' in e)) return next(e)
    const ran = await next(e)
    if (e.agentId === undefined && e.status !== undefined && ran.deny === undefined) {
      statuses.set(e.taskId, e.status)
      if (e.status === 'in_progress') await bump($, counts(), e.activeForm ?? e.subject)
    }
    return ran
  })

  on('tool.call', { tool: 'TodoWrite' }, async ($, e, next) => {
    if (!('todos' in e)) return next(e)
    const ran = await next(e)
    if (e.agentId === undefined && ran.deny === undefined) {
      statuses.clear()
      created = e.todos.length
      e.todos.forEach((t, i) => statuses.set(String(i), t.status))
      await bump($, counts(), e.todos.find(t => t.status === 'in_progress')?.activeForm)
    }
    return ran
  })

  on('tool.call', async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined) await bump($, counts())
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
    if (e.props.hasSurvey || !e.props.isWorking || p === null) {
      return next(e)
    }
    const { Box, Text } = $.ui.resolve(e)
    const { line, label } = bar(p)
    return (
      <Box flexDirection="column">
        <Box>
          <Text color="cyan">{line}</Text>
          <Text dimColor> {label}</Text>
        </Box>
        {p.current !== '' ? <Text dimColor>↳ {p.current}</Text> : null}
      </Box>
    )
  })
}
