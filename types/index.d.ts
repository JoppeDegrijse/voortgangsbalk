export type Progress = {
  startedAt: number
  now: number
  tools: number
  total: number
  done: number
  active?: number
  current: string
}

declare module 'claude-code' {
  interface PluginState {
    voortgangsbalk: { progress: Progress | null }
  }
}
