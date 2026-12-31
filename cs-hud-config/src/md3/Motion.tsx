import {
  cloneElement, createContext, isValidElement, useContext, useLayoutEffect,
  useRef, useState, type ReactElement, type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'

export const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const Leaving = createContext(false)
export const useLeaving = () => useContext(Leaving)

// Only snapshot the changing list. The rest of the window stays live.
export function rearrange(panel: HTMLElement | null, change: () => void) {
  const root = document.documentElement
  const doc = document as Document & {
    startViewTransition?: (update: () => void) => { finished: Promise<void> }
  }
  if (!panel || reduceMotion() || !doc.startViewTransition || root.hasAttribute('data-reflow')) {
    change()
    return
  }
  root.setAttribute('data-reflow', '')
  panel.setAttribute('data-reflow', '')
  const clear = () => {
    panel.removeAttribute('data-reflow')
    root.removeAttribute('data-reflow')
  }
  const transition = doc.startViewTransition(() => flushSync(change))
  transition.finished.then(clear, clear)
}

// Keep only the last committed view alive during exit. Reopening cancels disposal.
export function Presence({ children }: { children: ReactNode }) {
  const inherited = useLeaving()
  const current = isValidElement(children) ? children : null
  const last = useRef<ReactElement | null>(null)
  const [, refresh] = useState(0)
  const visible = !!current
  useLayoutEffect(() => {
    if (current) last.current = current
  }, [current])
  useLayoutEffect(() => {
    if (visible || !last.current) return
    if (reduceMotion()) {
      last.current = null
      return
    }
    const timer = window.setTimeout(() => {
      last.current = null
      refresh(n => n + 1)
    }, 150)
    return () => window.clearTimeout(timer)
  }, [visible])
  const content = current || (last.current && !reduceMotion() ? last.current : null)
  if (!content) return null
  const leaving = inherited || !visible
  return <Leaving.Provider value={leaving}>
    {leaving && typeof content.type === 'string'
      ? cloneElement(content, { 'data-leaving': true, inert: '' })
      : content}
  </Leaving.Provider>
}

// The tracks interpolate to the content's intrinsic height, including wrapped labels.
export function Reveal({ open, children }: { open: boolean; children: ReactNode }) {
  return <div className="ui-fold" data-open={open} ref={el => { if (el) el.inert = !open }}>
    <div><div className="ui-fold-body">{children}</div></div>
  </div>
}
