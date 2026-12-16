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

// Reuzencijfers van '#', 5 regels hoog en 6 breed: strak blokfont.
const FONT: Record<string, string[]> = {
  '0': ['######', '##  ##', '##  ##', '##  ##', '######'],
  '1': ['  ##  ', '####  ', '  ##  ', '  ##  ', '######'],
  '2': ['######', '    ##', '######', '##    ', '######'],
  '3': ['######', '    ##', ' #####', '    ##', '######'],
  '4': ['##  ##', '##  ##', '######', '    ##', '    ##'],
  '5': ['######', '##    ', '######', '    ##', '######'],
  '6': ['######', '##    ', '######', '##  ##', '######'],
  '7': ['######', '    ##', '   ## ', '  ##  ', '  ##  '],
  '8': ['######', '##  ##', '######', '##  ##', '######'],
  '9': ['######', '##  ##', '######', '    ##', '######'],
  '%': ['##  ##', '   ## ', '  ##  ', ' ##   ', '##  ##'],
  '~': ['      ', ' ##  #', '#  ## ', '      ', '      '],
}

/**
 * Het percentage in reuzenletters met een 3D-rand: massieve blokken '█' en rechts en
 * onder een rand van '╗║╝═╚', zoals een terminal-banner. Niet schuin, zodat de cijfers
 * leesbaar blijven; binnen de omtrek van een cijfer (de gaten in 0, 8, ...) komt geen rand.
 */
export function giant(text: string): string[] {
  const rows = 5
  const glyphs = [...text].map(ch => FONT[ch] ?? FONT['~']!)
  const flat: string[] = []
  const inside: boolean[][] = []
  for (let r = 0; r < rows; r += 1) {
    let line = ''
    const mask: boolean[] = []
    glyphs.forEach((g, gi) => {
      const part = g[r] ?? ''
      const first = part.indexOf('#')
      const last = part.lastIndexOf('#')
      for (let i = 0; i < part.length; i += 1) mask.push(first >= 0 && i > first && i < last)
      line += part
      if (gi < glyphs.length - 1) {
        line += '  '
        mask.push(false, false)
      }
    })
    flat.push(line)
    inside.push(mask)
  }
  const width = Math.max(...flat.map(l => l.length)) + 1
  const on = (r: number, c: number) => flat[r]?.[c] === '#'
  const out: string[] = []
  for (let r = 0; r <= rows; r += 1) {
    let line = ''
    for (let c = 0; c < width; c += 1) {
      if (on(r, c)) {
        line += '█'
        continue
      }
      if (inside[r]?.[c] === true && on(r, c - 1) === false && on(r - 1, c) === false) {
        line += ' '
        continue
      }
      const ul = on(r - 1, c - 1)
      const u = on(r - 1, c)
      const l = on(r, c - 1)
      const hole = inside[r]?.[c] === true
      if (l && ul) line += '║'
      else if (l) line += '╗'
      else if (hole) line += ' '
      else if (u && ul) line += '═'
      else if (ul) line += '╝'
      else if (u) line += '╚'
      else line += ' '
    }
    out.push(line.trimEnd())
  }
  return out
}

/** Drie gestapelde plakken, elk een teken verschoven voor diepte; de overgang #→%→= golft mee. */
export function slabs(ratio: number, t: number): string[] {
  const f = Math.round(Math.min(1, Math.max(0, ratio)) * BAR)
  const out: string[] = []
  for (let row = 0; row < 3; row += 1) {
    const wave = Math.round(Math.sin(t / 300 + row * 0.9) * 2)
    const fade = Math.max(0, Math.min(f, 9 + wave))
    let s = ''
    for (let i = 0; i < BAR; i += 1) {
      if (i < f - fade) s += '#'
      else if (i < f - 1) s += '%'
      else if (i === f - 1) s += '='
      else s += '.'
    }
    out.push(`${' '.repeat(2 - row)}[${s}]${row === 0 ? '' : row === 1 ? ':' : '::'}`)
  }
  return out
}

function short(label: string, max = 22): string {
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
  return shown.map(s => `${mark(s)} ${short(s.label)}`).join('   ')
}

/** De kopregel: titel, stap of acties, tijd en spinner. */
export function headOf(p: Progress): string {
  const elapsed = Math.max(0, p.now - p.startedAt)
  const { estimated } = ratioOf(p)
  const what = estimated ? `${p.tools} ops` : `stap ${Math.min(p.total, p.done + 1)}/${p.total}`
  return `voortgangsbalk ── ${what} ── ${clock(Math.round(elapsed / 1000))} ${SPINNER[Math.floor(elapsed / 250) % SPINNER.length]}`
}

/** Laatste regel: wat Claude nu doet, als shell-prompt met knipperende cursor. */
export function promptOf(p: Progress): string {
  const cursor = Math.floor((p.now - p.startedAt) / 500) % 2 === 0 ? '_' : ' '
  return `$ ${p.current !== '' ? p.current : 'claude --werkt'}${cursor}`
}

/** Knipt een regel in stukken per soort teken, zodat blokken en '#' fel zijn en randen en '.' gedimd. */
export function runs(line: string): { text: string; dim: boolean }[] {
  const out: { text: string; dim: boolean }[] = []
  for (const ch of line) {
    const dim = ch === '.' || ch === ':' || '╗║╝═╚'.includes(ch)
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
  await update($, progress, p =>
    p === null ? p : { ...p, ...c, tools: p.tools + (tool ? 1 : 0), current: current ?? p.current },
  )
}

export const register: Register = on => {
  let tick: Timer | undefined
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
      tick?.cancel()
      tick = undefined
      await update($, progress, () => null)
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
    const art = [...giant(`${estimated ? '~' : ''}${Math.round(ratio * 100)}%`).map(l => `      ${l}`), '', ...slabs(ratio, t)]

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
