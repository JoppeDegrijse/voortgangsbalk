export type Step = {
  label: string
  status: string
}

export type Progress = {
  startedAt: number
  now: number
  tools: number
  total: number
  done: number
  active?: number
  current: string
  steps?: Step[]
  finishedAt?: number
}

declare module 'claude-code' {
  interface PluginState {
    voortgangsbalk: { progress: Progress | null }
  }
}
