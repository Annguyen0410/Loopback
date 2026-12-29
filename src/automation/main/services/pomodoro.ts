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
  const raw = getState<Partial<Session>>(KEY)
  if (!raw || typeof raw !== 'object') return fresh()
  const phase: PomodoroPhase = raw.phase === 'work' || raw.phase === 'short' || raw.phase === 'long' ? raw.phase : 'work'
  const completedWork =
    typeof raw.completedWork === 'number' && Number.isFinite(raw.completedWork)
      ? Math.max(0, Math.trunc(raw.completedWork))
      : 0
  let running = raw.running === true
  let endsAt = typeof raw.endsAt === 'number' && Number.isFinite(raw.endsAt) ? raw.endsAt : null
  if (running && endsAt === null) {
    running = false
  }
  if (running && endsAt !== null && endsAt <= Date.now()) {
    // Apply the phase transition that happened while the app was closed,
    // silently (no notifications for a session the user did not watch).
    let nextCompleted = completedWork
    let nextPhase: PomodoroPhase
    if (phase === 'work') {
      nextCompleted += 1
      nextPhase = nextCompleted % LONG_EVERY === 0 ? 'long' : 'short'
    } else {
      nextPhase = 'work'
    }
    return { phase: nextPhase, running: false, remainingMs: phaseMs(nextPhase), endsAt: null, completedWork: nextCompleted }
  }
  let remainingMs = running && endsAt !== null ? Math.max(0, endsAt - Date.now()) : raw.remainingMs
  if (typeof remainingMs !== 'number' || !Number.isFinite(remainingMs) || remainingMs <= 0) {
    remainingMs = phaseMs(phase)
  }
  return {
    phase,
    running,
    remainingMs,
    endsAt: running && endsAt !== null ? endsAt : null,
    completedWork
  }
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
  if (!session.running) {
    // Skipping an idle/paused phase just resets its clock — it never counts as
    // a completed focus block or sends a phase-end notification.
    session.remainingMs = phaseMs(session.phase)
    session.endsAt = null
    persist()
    return pomodoroStatus()
  }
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

/** Stop the 1s clock before the database closes on app quit. */
export function stopPomodoro(): void {
  stopTimer()
}
