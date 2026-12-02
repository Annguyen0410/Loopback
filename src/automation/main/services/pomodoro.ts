/**
 * Pomodoro focus timer for the Daily workflow.
 *
 * A session is a small state machine (work → short break → work → … → long
 * break) that lives here in MAIN so the clock keeps ticking while the window is
 * hidden or the tray is closed. The session persists through the app-config
 * state KV (`pomodoro.session`), and a running phase is restored from its
 * wall-clock end time, so restarting the app never steals focus minutes.
 *
 * Phase ends land in the TaskOrbit notification feed via `pushNotification`;
 * the host's own notify (OS toast) is wired by the caller in ipc.ts.
 */

import { getState, setState } from './app-config'
import { pushNotification } from './notification-service'

export type PomodoroPhase = 'work' | 'short' | 'long'

export interface PomodoroStatus {
  phase: PomodoroPhase
  running: boolean
  remainingMs: number
  endsAt: number | null
  completedWork: number
}

export interface Session extends PomodoroStatus {}

/** Classic 25/5/15 with a long break every fourth work block. */
const WORK_MS = 25 * 60_000
const SHORT_MS = 5 * 60_000
const LONG_MS = 15 * 60_000
const LONG_EVERY = 4

const KEY = 'pomodoro.session'
const TICK_MS = 1000

function phaseMs(phase: PomodoroPhase): number {
  return phase === 'work' ? WORK_MS : phase === 'short' ? SHORT_MS : LONG_MS
}

function fresh(): Session {
  return { phase: 'work', running: false, remainingMs: WORK_MS, endsAt: null, completedWork: 0 }
}

function restore(): Session {
  const s = getState<Session>(KEY)
  if (s && typeof s.phase === 'string' && Number.isFinite(s.remainingMs)) {
    // A phase that ended while the app was closed is finished silently on load;
    // one still running picks its clock back up from the stored wall-clock end.
    if (s.running && Number.isFinite(s.endsAt as number)) {
      if ((s.endsAt as number) <= Date.now()) {
        const next = fresh()
        next.completedWork = Number.isFinite(s.completedWork) ? s.completedWork : 0
        return next
      }
    }
    return { ...s }
  }
  return fresh()
}

let session: Session = fresh()
let loaded = false
let timer: ReturnType<typeof setInterval> | null = null

/**
 * The session is restored lazily: this module is evaluated during bundle load,
 * before bootstrap's `ready()` has initialised the automation paths — touching
 * the state KV that early crashes the whole module (found by automation-app-smoke).
 */
function ensureLoaded(): void {
  if (loaded) return
  loaded = true
  session = restore()
}

function persist(): void {
  setState(KEY, session)
}

function stopTimer(): void {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

function ensureTimer(): void {
  if (timer) return
  timer = setInterval(tick, TICK_MS)
}

function notifyPhaseEnd(finished: PomodoroPhase, next: PomodoroPhase): void {
  const done = session.completedWork
  if (finished === 'work') {
    void pushNotification({
      type: 'pomodoro',
      title: 'Focus block done 🍅',
      body: `${done} completed. ${next === 'long' ? 'Long' : 'Short'} break ready — press Start when you settle in.`,
      priority: 'normal'
    })
  } else {
    void pushNotification({
      type: 'pomodoro',
      title: 'Break over',
      body: 'Next focus block ready — 25 minutes on the clock.',
      priority: 'low'
    })
  }
}

/** Move to the next phase without starting it. */
function advance(): void {
  const finished = session.phase
  if (finished === 'work') {
    session.completedWork += 1
    session.phase = session.completedWork % LONG_EVERY === 0 ? 'long' : 'short'
  } else {
    session.phase = 'work'
  }
  session.remainingMs = phaseMs(session.phase)
  session.endsAt = null
  session.running = false
  stopTimer()
  persist()
  notifyPhaseEnd(finished, session.phase)
}

function tick(): void {
  if (!session.running || !Number.isFinite(session.endsAt as number)) return
  const remaining = (session.endsAt as number) - Date.now()
  if (remaining > 0) {
    session.remainingMs = remaining
    return
  }
  advance()
}

export function pomodoroStatus(): PomodoroStatus {
  ensureLoaded()
  const remaining = session.running && Number.isFinite(session.endsAt as number)
    ? Math.max(0, (session.endsAt as number) - Date.now())
    : session.remainingMs
  return { ...session, remainingMs: remaining }
}

export function startPomodoro(): PomodoroStatus {
  ensureLoaded()
  if (!session.running) {
    session.running = true
    session.endsAt = Date.now() + (session.remainingMs || phaseMs(session.phase))
  }
  ensureTimer()
  persist()
  return pomodoroStatus()
}

export function pausePomodoro(): PomodoroStatus {
  ensureLoaded()
  if (session.running && Number.isFinite(session.endsAt as number)) {
    session.remainingMs = Math.max(0, (session.endsAt as number) - Date.now())
    session.running = false
    session.endsAt = null
    stopTimer()
    persist()
  }
  return pomodoroStatus()
}

export function resetPomodoro(): PomodoroStatus {
  ensureLoaded()
  stopTimer()
  session = fresh()
  persist()
  return pomodoroStatus()
}

export function skipPomodoro(): PomodoroStatus {
  ensureLoaded()
  advance()
  return pomodoroStatus()
}

/** Called once at startup: resumes the clock of a still-running phase. */
export function initPomodoro(): void {
  ensureLoaded()
  if (session.running && Number.isFinite(session.endsAt as number) && (session.endsAt as number) > Date.now()) {
    ensureTimer()
  } else if (session.running) {
    // The phase ended while the app was away — settle it now.
    tick()
    persist()
  }
}
