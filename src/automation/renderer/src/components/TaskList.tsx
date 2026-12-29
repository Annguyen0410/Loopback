import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TaskInfo, UrlWatcherConfig } from '@shared/types'
import { describeTask } from '../lib/tasks'

/** Compact scheduled-task list used on the Home page. */
export default function TaskList() {
  const { t } = useTranslation()
  const [tasks, setTasks] = useState<TaskInfo[]>([])
  const [watchers, setWatchers] = useState<UrlWatcherConfig[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      const res = await window.api.tasks.list()
      if (res.ok && res.data) {
        setTasks(res.data)
        setError(null)
      } else {
        setError(res.error ?? 'Unknown error')
      }
      const config = await window.api.config.get()
      if (config.ok && config.data) setWatchers(config.data.watchers)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
    }
  }, [])

  useEffect(() => {
    void reload()
    const unsubscribe = window.api.events.onTaskUpdate(() => void reload())
    const timer = window.setInterval(() => void reload(), 5000)
    return () => {
      unsubscribe()
      window.clearInterval(timer)
    }
  }, [reload])

  const toggle = async (task: TaskInfo) => {
    if (busyId) return
    setBusyId(task.id)
    setError(null)
    try {
      const res = await window.api.tasks.setEnabled(task.id, !task.enabled)
      if (res.ok) await reload()
      else setError(res.error ?? 'Unknown error')
    } finally {
      setBusyId(null)
    }
  }

  const runNow = async (task: TaskInfo) => {
    if (busyId) return
    setBusyId(task.id)
    setError(null)
    try {
      const res = await window.api.tasks.runNow(task.id)
      if (res.ok) await reload()
      else setError(`${t('tasks.runFailed')}: ${res.error ?? 'Unknown error'}`)
    } finally {
      setBusyId(null)
    }
  }

  const errorBanner = error && (
    <div className="alert alert-error">
      {error}{' '}
      <button type="button" className="btn btn-sm" onClick={() => void reload()}>
        {t('common.retry')}
      </button>
    </div>
  )

  if (tasks.length === 0) {
    return (
      <div>
        {errorBanner}
        {!error && <p className="muted" style={{ margin: 0 }}>{t('tasks.noTasks')}</p>}
      </div>
    )
  }

  return (
    <div>
      {errorBanner}
      {tasks.map((task) => {
        const { name, description } = describeTask(t, task, watchers)
        const busy = busyId === task.id
        return (
          <div key={task.id} className="task-row">
            <label className="toggle" style={{ margin: 0 }}>
              <input type="checkbox" checked={task.enabled} disabled={busy} onChange={() => void toggle(task)} />
              <span>
                <strong>{name}</strong>
                <span className="muted task-desc"> — {description}</span>
              </span>
            </label>
            <span className="badge badge-category">{task.cron}</span>
            {task.running && <span className="badge badge-warn">{t('common.running')}</span>}
            {!task.enabled && <span className="badge">{t('tasks.off')}</span>}
            {task.lastStatus === 'ok' && <span className="badge badge-ok">{t('common.ok')}</span>}
            {task.lastStatus === 'error' && (
              <span className="badge badge-warn" title={task.lastError ?? ''}>
                {t('common.error')}
              </span>
            )}
            <span className="spacer" />
            {task.lastRun && (
              <span className="muted small-hint" style={{ margin: 0 }}>
                {t('tasks.lastRun')}: {new Date(task.lastRun).toLocaleTimeString()}
              </span>
            )}
            <button className="btn btn-sm" disabled={task.running || busy} onClick={() => void runNow(task)}>
              ▶ {t('common.runNow')}
            </button>
          </div>
        )
      })}
    </div>
  )
}
