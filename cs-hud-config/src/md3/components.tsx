import { tr } from '../i18n'
import { Presence } from './Motion'
import { useEffect, type ButtonHTMLAttributes, type PropsWithChildren, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function Icon({ children }: PropsWithChildren) {
  return <span className="material-symbols-rounded" aria-hidden="true">{children}</span>
}

export function IconButton({ label, children, className = '', ...props }: PropsWithChildren<ButtonHTMLAttributes<HTMLButtonElement> & { label: string }>) {
  return <button className={`m3-icon-button ${className}`} data-tip={label} aria-label={label} {...props}>{children}</button>
}

export function PageNotice({ notice }: { notice: { text: string; error?: boolean } | null }) {
  return createPortal(<Presence>{notice && (
    <div className={`m3-snackbar ${notice.error ? 'is-error' : ''}`} role="status">
      <Icon>{notice.error ? 'error' : 'check_circle'}</Icon>
      {notice.text}
    </div>
  )}</Presence>, document.body)
}

export function EmptyState({ icon, title, action }: { icon: string; title: string; action?: ReactNode }) {
  return (
    <div className="m3-empty-state">
      <Icon>{icon}</Icon>
      <strong>{title}</strong>
      {action}
    </div>
  )
}

export function Field({ label, children, supporting }: PropsWithChildren<{ label: string; supporting?: string }>) {
  return (
    <label className="m3-field">
      <span className="m3-field-label">{label}</span>
      {children}
      {supporting && <small>{supporting}</small>}
    </label>
  )
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = tr('删除'),
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean
  title: string
  description: ReactNode
  confirmLabel?: string
  busy?: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [busy, onCancel, open])

  if (!open) return null

  return createPortal((
    <div className="m3-modal-scrim m3-confirm-scrim" role="presentation" onMouseDown={() => { if (!busy) onCancel() }}>
      <section
        className="m3-confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="m3-confirm-title"
        aria-describedby="m3-confirm-description"
        onMouseDown={event => event.stopPropagation()}
      >
        <span className="m3-confirm-icon"><Icon>delete_forever</Icon></span>
        <div className="m3-confirm-copy">
          <span className="m3-label-large">{tr('当前操作不可撤销')}</span>
          <h2 id="m3-confirm-title">{title}</h2>
          <p id="m3-confirm-description">{description}</p>
        </div>
        <div className="m3-confirm-actions">
          <button type="button" className="m3-text-button" disabled={busy} onClick={onCancel}>{tr("取消")}</button>
          <button type="button" className="m3-filled-button m3-error-button" disabled={busy} onClick={onConfirm}>
            <Icon>{busy ? 'progress_activity' : 'delete'}</Icon>
            {busy ? tr('正在删除') : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  ), document.body)
}
