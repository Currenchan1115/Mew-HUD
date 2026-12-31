import { ChoiceMenu } from './DesktopControls'
import { Presence } from './Motion'
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type PropsWithChildren,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'

export function MdIcon({ children, filled = false, className = '' }: PropsWithChildren<{ filled?: boolean; className?: string }>) {
  return <span className={`material-symbols-rounded ${filled ? 'is-filled' : ''} ${className}`} aria-hidden="true">{children}</span>
}

type ButtonProps = PropsWithChildren<ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'filled' | 'tonal' | 'outlined' | 'text'
  icon?: string
}>

export function MdButton({ variant = 'tonal', icon, className = '', children, ...props }: ButtonProps) {
  return (
    <button className={`md3e-button md3e-button--${variant} ${className}`} {...props}>
      {icon && <MdIcon>{icon}</MdIcon>}
      <span>{children}</span>
    </button>
  )
}

export function MdIconButton({ label, icon, selected = false, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  icon: string
  selected?: boolean
}) {
  return (
    <button
      className={`md3e-icon-button ${selected ? 'is-selected' : ''} ${className}`}
      aria-label={label}
      data-tip={label}
      {...props}
    >
      <MdIcon filled={selected}>{icon}</MdIcon>
    </button>
  )
}

export function MdSwitch({ checked, onChange, label, disabled = false }: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className="md3e-switch"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="md3e-switch__track"><span className="md3e-switch__handle">{checked && <MdIcon>check</MdIcon>}</span></span>
    </button>
  )
}

export type ChoiceOption<T extends string> = { value: T; label: string; icon?: string; description?: string; disabled?: boolean; preview?:ReactNode }

export function SegmentedChoice<T extends string>({ label, value, options, onChange, compact = false, tone = 'primary' }: {
  label: string
  value: T
  options: ChoiceOption<T>[]
  onChange: (value: T) => void
  compact?: boolean
  tone?: 'primary' | 'secondary' | 'tertiary'
}) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const moveSelection = (index: number, event: React.KeyboardEvent<HTMLButtonElement>) => {
    let nextIndex: number | null = null
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % options.length
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + options.length) % options.length
    if (event.key === 'Home') nextIndex = 0
    if (event.key === 'End') nextIndex = options.length - 1
    if (nextIndex === null) return
    for (let attempts = 0; attempts < options.length && options[nextIndex].disabled; attempts += 1) {
      nextIndex = event.key === 'ArrowLeft' || event.key === 'ArrowUp'
        ? (nextIndex - 1 + options.length) % options.length
        : (nextIndex + 1) % options.length
    }
    if (options[nextIndex].disabled) return
    event.preventDefault()
    onChange(options[nextIndex].value)
    buttons.current[nextIndex]?.focus()
  }

  return (
    <div className={`md3e-segmented is-${tone} ${compact ? 'is-compact' : ''}`} role="radiogroup" aria-label={label}>
      {options.map((option, index) => (
        <button
          type="button"
          key={option.value}
          ref={node => { buttons.current[index] = node }}
          role="radio"
          aria-checked={value === option.value}
          tabIndex={value === option.value ? 0 : -1}
          className={`${value === option.value ? 'is-selected' : ''} ${option.disabled ? 'is-disabled' : ''}`.trim()}
          disabled={option.disabled}
          onClick={() => { if (!option.disabled) onChange(option.value) }}
          onKeyDown={event => moveSelection(index, event)}
        >
          {option.preview}
          {option.icon && <MdIcon filled={value === option.value}>{option.icon}</MdIcon>}
          <span><strong>{option.label}</strong>{option.description && <small>{option.description}</small>}</span>
        </button>
      ))}
    </div>
  )
}

export function SettingRow({ title, description, icon, children, htmlFor }: {
  title: string
  description?: string
  icon?: string
  children: ReactNode
  htmlFor?: string
}) {
  const copy = <span className="md3e-setting-row__copy"><strong>{title}</strong>{description && <small>{description}</small>}</span>
  return (
    <div className="md3e-setting-row">
      {icon && <span className="md3e-setting-row__icon"><MdIcon>{icon}</MdIcon></span>}
      {htmlFor ? <label htmlFor={htmlFor}>{copy}</label> : copy}
      <div className="md3e-setting-row__control">{children}</div>
    </div>
  )
}

export function TextField({ label, supporting, error, leadingIcon, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & {
  label: string
  supporting?: string
  error?: string
  leadingIcon?: string
}) {
  const generatedId = useId()
  const id = props.id || generatedId
  const supportId = supporting || error ? `${id}-support` : undefined
  return (
    <label className={`md3e-field ${error ? 'is-error' : ''} ${className}`} htmlFor={id}>
      <span className="md3e-field__label">{label}</span>
      <span className="md3e-field__container">
        {leadingIcon && <MdIcon>{leadingIcon}</MdIcon>}
        <input {...props} id={id} aria-describedby={supportId} aria-invalid={Boolean(error)} />
      </span>
      {(error || supporting) && <small id={supportId}>{error || supporting}</small>}
    </label>
  )
}

export function SelectField({ label, value, onChange, options, supporting }: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  supporting?: string
}) {
  return (
    <div className="md3e-field">
      <span className="md3e-field__label">{label}</span>
      <ChoiceMenu label={label} value={value} options={options} onChange={onChange} />
      {supporting && <small>{supporting}</small>}
    </div>
  )
}

export function MdSlider({ label, value, minimum, maximum, step, format, onChange, onCommit }: {
  label: string
  value: number
  minimum: number
  maximum: number
  step: number
  format: (value: number) => string
  onChange: (value: number) => void
  onCommit: (value: number) => void
}) {
  const id = useId()
  const keyboardTimer = useRef<number | null>(null)
  const percent = ((value - minimum) / (maximum - minimum)) * 100
  const commitNow = (next: number) => {
    if (keyboardTimer.current !== null) window.clearTimeout(keyboardTimer.current)
    keyboardTimer.current = null
    onCommit(next)
  }
  return (
    <div className="md3e-slider-field">
      <label htmlFor={id}>{label}<output htmlFor={id}>{format(value)}</output></label>
      <input
        id={id}
        type="range"
        min={minimum}
        max={maximum}
        step={step}
        value={value}
        style={{ '--md3e-slider-value': `${percent}%` } as React.CSSProperties}
        onChange={event => onChange(Number(event.target.value))}
        onPointerUp={event => commitNow(Number(event.currentTarget.value))}
        onBlur={event => commitNow(Number(event.currentTarget.value))}
        onKeyUp={event => {
          if (event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End' || event.key === 'PageUp' || event.key === 'PageDown') {
            const next = Number(event.currentTarget.value)
            if (keyboardTimer.current !== null) window.clearTimeout(keyboardTimer.current)
            keyboardTimer.current = window.setTimeout(() => commitNow(next), 480)
          }
        }}
      />
    </div>
  )
}

type SnackbarMessage = { id: number; text: string; tone: 'success' | 'error' | 'info'; action?: { label: string; run: () => void } }
type SnackbarContextValue = { push: (text: string, tone?: SnackbarMessage['tone'], action?: SnackbarMessage['action']) => void }
const SnackbarContext = createContext<SnackbarContextValue | null>(null)

export function SnackbarProvider({ children }: PropsWithChildren) {
  const [messages, setMessages] = useState<SnackbarMessage[]>([])
  const value = useMemo<SnackbarContextValue>(() => ({
    push(text, tone = 'info', action) {
      const id = Date.now() + Math.random()
      setMessages(current => [...current.slice(-1), { id, text, tone, action }])
    },
  }), [])

  useEffect(() => {
    if (!messages.length) return
    const id = messages[0].id
    const duration = messages[0].action ? 10000 : 4200
    const timer = window.setTimeout(() => setMessages(current => current.filter(message => message.id !== id)), duration)
    return () => window.clearTimeout(timer)
  }, [messages])

  const message = messages[0]
  return (
    <SnackbarContext.Provider value={value}>
      {children}
      {createPortal(<div className="md3e-snackbar-host" aria-live="polite"><Presence>{message && (
        <div key={message.id} className={`md3e-snackbar is-${message.tone}`} role={message.tone === 'error' ? 'alert' : 'status'}>
          <MdIcon>{message.tone === 'error' ? 'error' : message.tone === 'success' ? 'check_circle' : 'info'}</MdIcon>
          <span>{message.text}</span>
          {message.action && <button type="button" onClick={() => { message.action?.run(); setMessages(current => current.filter(item => item.id !== message.id)) }}>{message.action.label}</button>}
        </div>
      )}</Presence></div>, document.body)}
    </SnackbarContext.Provider>
  )
}

export function useSnackbar() {
  const context = useContext(SnackbarContext)
  if (!context) throw new Error('useSnackbar must be used inside SnackbarProvider')
  return context
}
