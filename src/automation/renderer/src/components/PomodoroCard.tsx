import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PomodoroStatus } from '@shared/types'

const PHASE_LABEL: Record<PomodoroStatus['phase'], string> = {
  work: 'pomodoro.phase.work',
  short: 'pomodoro.phase.short',
  long: 'pomodoro.phase.long'
}

const PHASE_MS: Record<PomodoroStatus['phase'], number> = {
  work: 25 * 60_000,
  short: 5 * 60_000,
  long: 15 * 60_000
}

function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/**
 * Pomodoro focus timer card for the Home page. The clock itself runs in the
 * main process (services/pomodoro.ts), so this card only mirrors status once a
 * second and sends start/pause/reset/skip — closing or hiding the window never
 * stops a focus block.
 */
export default function PomodoroCard() {
  const { t } = useTranslation()
  const [status, setStatus] = useState<PomodoroStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  const refresh = useCallback(async () => {
    const res = await window.api.pomodoro.status()
    if (res.ok && res.data) {
      setStatus(res.data)
      setError(null)
    } else if (!res.ok) {
      setError(res.error ?? 'Could not load the Pomodoro timer')
    }
  }, [])

  useEffect(() => {
    void refresh()
    timer.current = setInterval(() => void refresh(), 1000)
    return () => {
      if (timer.current) clearInterval(timer.current)
    }
  }, [refresh])

  const act = async (fn: () => Promise<{ ok: boolean; data?: PomodoroStatus; error?: string }>) => {
    if (busy) return
    setBusy(true)
    try {
      const res = await fn()
      if (res.ok && res.data) {
        setStatus(res.data)
        setError(null)
      } else {
        if (res.error) setError(res.error)
        void refresh()
      }
    } finally {
      setBusy(false)
    }
  }

  if (!status) {
    return (
      <div className="provider-header" style={{ borderBottom: 'none', paddingBottom: 0 }}>
        {error ? (
          <>
            <span className="text-warn">{error}</span>
            <span className="spacer" />
            <button className="btn btn-sm" onClick={() => void refresh()}>
              {t('common.retry')}
            </button>
          </>
        ) : (
          <span className="muted">{t('common.loading')}</span>
        )}
      </div>
    )
  }

  const resumable =
    !status.running && status.remainingMs > 0 && status.remainingMs < PHASE_MS[status.phase]

  return (
    <div>
      {error && (
        <div className="alert alert-error" style={{ padding: '6px 10px', marginBottom: 8 }}>
          <span>{error}</span>{' '}
          <button className="btn btn-sm" onClick={() => void refresh()}>
            {t('common.retry')}
          </button>
        </div>
      )}
      <div className="provider-header" style={{ borderBottom: 'none', paddingBottom: 0 }}>
        <span className={`badge ${status.phase === 'work' ? 'badge-warn' : 'badge-ok'}`}>
          {t(PHASE_LABEL[status.phase])}
        </span>
        <span className="badge badge-category">
          {t('pomodoro.completed', { count: status.completedWork })}
        </span>
        <span className="spacer" />
        <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: '1.4em' }}>
          {clock(status.remainingMs)}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        {status.running ? (
          <button className="btn" disabled={busy} onClick={() => void act(() => window.api.pomodoro.pause())}>
            {t('pomodoro.pause')}
          </button>
        ) : (
          <button className="btn btn-primary" disabled={busy} onClick={() => void act(() => window.api.pomodoro.start())}>
            {resumable ? t('pomodoro.resume') : t('pomodoro.start')}
          </button>
        )}
        <button className="btn" disabled={busy} onClick={() => void act(() => window.api.pomodoro.skip())}>
          {t('pomodoro.skip')}
        </button>
        <button className="btn" disabled={busy} onClick={() => void act(() => window.api.pomodoro.reset())}>
          {t('pomodoro.reset')}
        </button>
      </div>
    </div>
  )
}
