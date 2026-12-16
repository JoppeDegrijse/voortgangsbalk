import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Progress, Step } from '../types'

const progress = atom({ plugin: 'voortgangsbalk', key: 'progress' } as const, null)

const BAR = 44
const SPINNER = ['|', '/', '-', '\\']

// ---------------------------------------------------------------------------
// Rekenwerk
// ---------------------------------------------------------------------------

function clock(seconds: number): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`
}

/** Hoe ver de taak is, van 0 tot 1, en of dat een schatting is. */
export function ratioOf(p: Progress): { ratio: number; estimated: boolean } {
  if (p.finishedAt !== undefined) return { ratio: 1, estimated: false }
  return rawRatioOf(p)
}

function rawRatioOf(p: Progress): { ratio: number; estimated: boolean } {
  if (p.total > 0) {
    // Een stap die bezig is telt voor de helft, zodat de balk niet stilstaat.
    return { ratio: Math.min(1, (p.done + 0.5 * (p.active ?? 0)) / p.total), estimated: false }
  }
  // Geen takenlijst: schat op basis van het aantal acties, nooit boven 90%.
  return { ratio: Math.min(0.9, 1 - Math.exp(-p.tools / 12)), estimated: true }
}

// ---------------------------------------------------------------------------
// ASCII-art
// ---------------------------------------------------------------------------

// Klein ASCII-font, 3 regels hoog: alleen echte ASCII-tekens.
const SMALL: Record<string, [string, string, string]> = {
  '0': [' __ ', '|  |', '|__|'], '1': ['    ', ' /| ', '  | '], '2': [' __ ', ' __|', '|__ '],
  '3': [' __ ', ' __|', ' __|'], '4': ['    ', '|__|', '   |'], '5': [' __ ', '|__ ', ' __|'],
  '6': [' __ ', '|__ ', '|__|'], '7': [' __ ', '   |', '   |'], '8': [' __ ', '|__|', '|__|'],
  '9': [' __ ', '|__|', ' __|'], '%': ['    ', 'O / ', ' / O'], '~': ['    ', ' /\\/', '    '],
  K: ['    ', '|_/ ', '| \\ '], L: ['    ', '|   ', '|__ '], A: [' __ ', '|__|', '|  |'],
  R: [' __ ', '|__|', '|  \\'], '!': ['  ', '| ', 'o '],
}

/** Tekst in het kleine ASCII-font: drie regels. */
export function small(text: string): string[] {
  return [0, 1, 2].map(r => [...text].map(ch => (SMALL[ch] ?? SMALL['~']!)[r]).join(' '))
}

// De ontploffing bij 100%, beeldje voor beeldje.
const BOOM: string[][] = [
  ['', '         .', ''],
  ['        \\|/', '       --*--', '        /|\\'],
  ['    .  \\ | /  .', '   -- -- * -- --', "    '  / | \\  '"],
  ["  *  .  \\ ' /  .  *", ' .  -=< BOOM >=-  .', "  *  '  / , \\  '  *"],
  [" .  '   *   .   '  .", '  *   ( KABOOM )   *', " '  .   *   '   .  '"],
  ["   .    '    .   '", ' *    . ` , .    *', "   '    .    '   ."],
]
const FRAME_MS = 160
/** Hoe lang de balk na 100% blijft staan: ontploffing en daarna "KLAAR!". */
export const LINGER_MS = 3200

/** Het grote stuk van het paneel: percentage, ontploffing of KLAAR!. */
export function heroOf(p: Progress): string[] {
  if (p.finishedAt !== undefined) {
    const frame = Math.floor(Math.max(0, p.now - p.finishedAt) / FRAME_MS)
    const boom = BOOM[frame]
    if (boom !== undefined) return boom
    const twinkle = Math.floor(p.now / 300) % 2 === 0
    const l = twinkle ? [' *  . ', ' .  * ', '  * . '] : [' .  * ', ' *  . ', '  . * ']
    const r = twinkle ? ['  .  *', ' *  . ', '  . * '] : ['  *  .', ' .  * ', '  * . ']
    return small('KLAAR!').map((line, i) => `${l[i]}${line}${r[i]}`)
  }
  const { ratio, estimated } = ratioOf(p)
  return small(`${estimated ? '~' : ''}${Math.round(ratio * 100)}%`).map(l => `  ${l}`)
}

/** Drie gestapelde plakken, elk een teken verschoven voor diepte; de overgang #→%→= golft mee. */
export function slabs(ratio: number, t: number): string[] {
  const f = Math.round(Math.min(1, Math.max(0, ratio)) * BAR)
  const out: string[] = []
  for (let row = 0; row < 3; row += 1) {
    const wave = Math.round(Math.sin(t / 300 + row * 0.9) * 2)
    // Vol is vol: dan geen overgang meer, alleen '#'.
    const fade = f >= BAR ? 0 : Math.max(0, Math.min(f, 9 + wave))
    let s = ''
    for (let i = 0; i < BAR; i += 1) {
      if (i < f - fade) s += '#'
      else if (i < f - 1) s += '%'
      else if (i === f - 1 && f < BAR) s += '='
      else s += '.'
    }
    out.push(`${' '.repeat(2 - row)}[${s}]${row === 0 ? '' : row === 1 ? ':' : '::'}`)
  }
  return out
}

function short(label: string, max = 14): string {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label
}

/** De stappenregel: de laatst afgeronde stap, de huidige en de volgende. */
export function stepsOf(p: Progress): string {
  const { ratio, estimated } = ratioOf(p)
  let shown: Step[]
  if (estimated || p.steps === undefined || p.steps.length === 0) {
    const phase = ratio < 0.3 ? 0 : ratio < 0.75 ? 1 : 2
    shown = ['opstarten', 'aan het werk', 'afronden'].map((label, i) => ({
      label,
      status: i < phase ? 'completed' : i === phase ? 'in_progress' : 'pending',
    }))
  } else {
    const steps = p.steps
    let at = steps.findIndex(s => s.status === 'in_progress')
    if (at < 0) at = steps.findIndex(s => s.status !== 'completed')
    if (at < 0) at = steps.length - 1
    const from = Math.max(0, Math.min(at - 1, steps.length - 3))
    shown = steps.slice(from, from + 3)
  }
  const mark = (s: Step) => (s.status === 'completed' ? '[x]' : s.status === 'in_progress' ? '[>]' : '[ ]')
  return shown.map(s => `${mark(s)} ${short(s.label)}`).join('  ')
}

/** De kopregel: titel, stap of acties, tijd en spinner. */
export function headOf(p: Progress): string {
  const elapsed = Math.max(0, p.now - p.startedAt)
  const { estimated } = ratioOf(p)
  const what = p.finishedAt !== undefined ? 'klaar' : estimated ? `${p.tools} ops` : `stap ${Math.min(p.total, p.done + 1)}/${p.total}`
  return `voortgangsbalk ── ${what} ── ${clock(Math.round(elapsed / 1000))} ${SPINNER[Math.floor(elapsed / 250) % SPINNER.length]}`
}

/** Laatste regel: wat Claude nu doet, als shell-prompt met knipperende cursor. */
export function promptOf(p: Progress): string {
  const cursor = Math.floor((p.now - p.startedAt) / 500) % 2 === 0 ? '_' : ' '
  if (p.finishedAt !== undefined) return `$ echo klaar${cursor}`
  return `$ ${p.current !== '' ? p.current : 'claude --werkt'}${cursor}`
}

/** Knipt een regel in stukken per soort teken, zodat lijnen en '#' fel zijn en '.', ':' en vonkjes gedimd. */
export function runs(line: string): { text: string; dim: boolean }[] {
  const out: { text: string; dim: boolean }[] = []
  for (const ch of line) {
    const dim = ch === '.' || ch === ':' || ch === "'" || ch === '`'
    const last = out[out.length - 1]
    if (last !== undefined && last.dim === dim) last.text += ch
    else out.push({ text: ch, dim })
  }
  return out
}

// ---------------------------------------------------------------------------
// Takenlijst bijhouden
// ---------------------------------------------------------------------------

type Task = { label: string; status: string }

function counts(tasks: Map<string, Task>) {
  let done = 0
  let active = 0
  for (const t of tasks.values()) {
    if (t.status === 'completed') done += 1
    if (t.status === 'in_progress') active += 1
  }
  return { total: tasks.size, done, active, steps: [...tasks.values()].map(t => ({ ...t })) }
}

async function sync($: EngineInterface, tasks: Map<string, Task>, current?: string, tool = false) {
  const c = counts(tasks)
  await update($, progress, p => {
    if (p === null) return p
    const next: Progress = { ...p, ...c, tools: p.tools + (tool ? 1 : 0), current: current ?? p.current }
    const raw = rawRatioOf(next)
    // Alle stappen af: de ontploffing begint. Komt er weer werk bij, dan telt de balk verder.
    if (!raw.estimated && raw.ratio >= 1) return { ...next, finishedAt: p.finishedAt ?? next.now }
    const { finishedAt: _gone, ...rest } = next
    return rest
  })
}

export const register: Register = on => {
  let tick: Timer | undefined
  let linger: Timer | undefined
  // Blijft over beurten heen bestaan: een takenlijst loopt vaak over meerdere berichten.
  const tasks = new Map<string, Task>()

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
      linger?.cancel()
      linger = undefined
      await update($, progress, () => ({ startedAt: now, now, tools: 0, ...counts(tasks), current: '' }))
      tick?.cancel()
      tick = $.clock.every(150, async () => {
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
      if (typeof id === 'string') tasks.set(id, { label: 'subject' in e ? e.subject : id, status: 'pending' })
      await sync($, tasks)
    }
    return ran
  })

  on('tool.call', { tool: 'TaskUpdate' }, async ($, e, next) => {
    if (!('taskId' in e)) return next(e)
    const ran = await next(e)
    if (ran.deny === undefined && ran.isError !== true) {
      const old = tasks.get(e.taskId) ?? { label: e.subject ?? e.taskId, status: 'pending' }
      if (e.status === 'deleted') tasks.delete(e.taskId)
      else tasks.set(e.taskId, { label: e.subject ?? old.label, status: e.status ?? old.status })
      await sync($, tasks, e.status === 'in_progress' ? (e.activeForm ?? e.subject ?? old.label) : undefined)
    }
    return ran
  })

  on('tool.call', { tool: 'TaskList' }, async ($, e, next) => {
    const ran = await next(e)
    const list = (ran.result as { tasks?: { id: string; subject?: string; status: string }[] } | undefined)?.tasks
    if (ran.deny === undefined && ran.isError !== true && Array.isArray(list)) {
      tasks.clear()
      for (const t of list) tasks.set(t.id, { label: t.subject ?? t.id, status: t.status })
      await sync($, tasks)
    }
    return ran
  })

  on('tool.call', { tool: 'TodoWrite' }, async ($, e, next) => {
    if (!('todos' in e)) return next(e)
    const ran = await next(e)
    if (ran.deny === undefined && ran.isError !== true) {
      tasks.clear()
      e.todos.forEach((t, i) => tasks.set(`todo-${i}`, { label: t.content, status: t.status }))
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
      const now = await $.clock.now()
      let finishedAt = now
      // Klaar = 100%: start de ontploffing (als die nog niet liep) en laat het paneel even staan.
      await update($, progress, p => {
        if (p === null) return p
        finishedAt = p.finishedAt ?? now
        return { ...p, now, finishedAt }
      })
      linger?.cancel()
      linger = $.clock.after(Math.max(1500, finishedAt + LINGER_MS - now), async () => {
        tick?.cancel()
        tick = undefined
        linger = undefined
        await update($, progress, () => null)
      })
    }
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const p = await read($, progress)
    // Niet op e.props.isWorking vertrouwen: de desktop-app meldt die als false terwijl Claude werkt.
    // Het paneel staat er van turn.start tot turn.complete; daartussen is `progress` niet null.
    if (e.props.hasSurvey || p === null) {
      return next(e)
    }
    const { Box, Text } = $.ui.resolve(e)
    const { ratio, estimated } = ratioOf(p)
    const color = estimated ? 'yellow' : 'green'
    const t = p.now - p.startedAt
    const art = [...heroOf(p), '', ...slabs(ratio, t)]

    return (
      <Box flexDirection="column" borderStyle="round" borderColor={color} paddingX={1} mono>
        <Text mono bold color={color}>{headOf(p)}</Text>
        <Text mono> </Text>
        {art.map((line, i) => (
          <Box key={`a${i}`} flexDirection="row" mono>
            {runs(line).map((r, j) => (
              <Text key={`a${i}-${j}`} mono color={color} dimColor={r.dim} bold={!r.dim}>{r.text === '' ? ' ' : r.text}</Text>
            ))}
            {line === '' ? <Text mono> </Text> : null}
          </Box>
        ))}
        <Text mono> </Text>
        <Text mono color={color}>{`  ${stepsOf(p)}`}</Text>
        <Text mono dimColor>{promptOf(p)}</Text>
      </Box>
    )
  })
}
