import { flushSync } from 'react-dom'
import type { PointerEvent as ReactPointerEvent } from 'react'

export function reordered<T>(list: T[], from: number, to: number) {
  const copy = list.slice()
  if (from !== to && from >= 0 && to >= 0 && from < list.length && to < list.length)
    copy.splice(to, 0, copy.splice(from, 1)[0])
  return copy
}

// Move visible items between visible positions, preserving the slots of filtered records.
export function moveVisible<T extends { id?: string }>(all: T[], visible: T[], from: string, to: string) {
  const keys = new Set(visible.map((x) => x.id))
  const sorted = reordered(
    visible,
    visible.findIndex((x) => x.id === from),
    visible.findIndex((x) => x.id === to),
  )
  let i = 0
  return all.map((x) => (keys.has(x.id) ? sorted[i++] : x))
}

const reduce = () => matchMedia('(prefers-reduced-motion:reduce)').matches
const ease = 'cubic-bezier(.2,.83,.16,1)'
export function commitSort(list: HTMLElement, apply: () => void) {
  const rows = Array.from(list.querySelectorAll<HTMLElement>('[data-sort-id]'))
  const before = rows.map((n) => n.getBoundingClientRect())
  list.classList.remove('sort-active')
  for (const row of rows) {
    row.classList.remove('sort-lift')
    row.style.removeProperty('translate')
  }
  flushSync(apply)
  if (reduce()) return
  rows.forEach((row, i) => {
    const r = row.getBoundingClientRect(),
      x = before[i].left - r.left,
      y = before[i].top - r.top
    if (Math.abs(x) + Math.abs(y) > 0.75)
      row.animate([{ translate: x + 'px ' + y + 'px' }, { translate: '0 0' }], { duration: 270, easing: ease })
  })
}

export function pointerSort(
  e: ReactPointerEvent,
  list: HTMLElement | null,
  commit: (from: string, to: string) => void,
  horizontal = false,
) {
  if (!list || !e.isPrimary || e.button !== 0 || list.classList.contains('sort-active')) return
  const row = e.currentTarget.closest<HTMLElement>('[data-sort-id]')
  if (!row) return
  const rows = Array.from(list.querySelectorAll<HTMLElement>('[data-sort-id]'))
  const i = rows.indexOf(row)
  if (i < 0 || rows.length < 2) return
  const pointer = e.pointerId,
    scroll = () => (horizontal ? list.scrollLeft : list.scrollTop)
  const start = horizontal ? e.clientX : e.clientY,
    initial = scroll()
  const bounds = list.getBoundingClientRect(),
    lo = horizontal ? bounds.left : bounds.top,
    hi = horizontal ? bounds.right : bounds.bottom
  const pos = rows.map((r) => {
    const b = r.getBoundingClientRect()
    return horizontal ? b.left : b.top
  })
  const extent = horizontal ? row.offsetWidth : row.offsetHeight
  let active = false,
    client = start,
    index = i,
    raf = 0,
    old = performance.now(),
    lastDelta = Number.NaN
  const translate = (node: HTMLElement, n: number) =>
    (node.style.translate = horizontal ? n + 'px 0' : '0 ' + n + 'px')
  const draw = () => {
    const delta = client - start + scroll() - initial
    if (delta === lastDelta) return
    lastDelta = delta
    const center = pos[i] + delta
    let j = index
    while (j < pos.length - 1 && center > (pos[j] + pos[j + 1]) / 2 + 2) j++
    while (j > 0 && center < (pos[j] + pos[j - 1]) / 2 - 2) j--
    translate(
      row,
      Math.max(lo - pos[i] + scroll() - initial, Math.min(delta, hi - pos[i] - extent + scroll() - initial)),
    )
    if (index !== j) {
      index = j
      rows.forEach((r, k) => {
        if (k === i) return
        const dest = k > i && k <= j ? k - 1 : k >= j && k < i ? k + 1 : k
        translate(r, pos[dest] - pos[k])
        r.querySelector('.st-pos')?.setAttribute('data-slot', String(dest + 1))
      })
    }
    row.setAttribute('data-position', String(j + 1))
    row.querySelector('.st-pos')?.setAttribute('data-slot', String(j + 1))
  }
  const tick = (now: number) => {
    if (!row.isConnected || list.querySelectorAll('[data-sort-id]').length !== rows.length) return cancel()
    const zone = Math.min(62, (hi - lo) * 0.17),
      speed =
        Math.min(1, Math.max(0, (lo + zone - client) / zone)) ** 2 * -1 +
        Math.min(1, Math.max(0, (client - hi + zone) / zone)) ** 2
    const amount = speed * Math.min(now - old, 34) * 0.9
    old = now
    if (amount) list.scrollBy(horizontal ? amount : 0, horizontal ? 0 : amount)
    draw()
    raf = requestAnimationFrame(tick)
  }
  const move = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return
    client = horizontal ? event.clientX : event.clientY
    if (!active) {
      if (Math.abs(client - start) < 5) return
      active = true
      row.setPointerCapture(pointer)
      list.classList.add('sort-active')
      row.classList.add('sort-lift')
      old = performance.now()
      raf = requestAnimationFrame(tick)
    }
    event.preventDefault()
    draw()
  }
  const controller = new AbortController()
  const stop = (confirm: boolean) => {
    controller.abort()
    cancelAnimationFrame(raf)
    if (!active) return
    if (row.hasPointerCapture(pointer)) row.releasePointerCapture(pointer)
    const suppress = (ev: MouseEvent) => {
      ev.stopImmediatePropagation()
      ev.preventDefault()
    }
    document.addEventListener('click', suppress, { capture: true, once: true })
    setTimeout(() => document.removeEventListener('click', suppress, true), 0)
    row.removeAttribute('data-position')
    commitSort(list, () => {
      if (confirm && i !== index && row.isConnected) commit(row.dataset.sortId!, rows[index].dataset.sortId!)
    })
  }
  const cancel = () => stop(false)
  const opts = { signal: controller.signal, capture: true }
  window.addEventListener('pointermove', move, opts)
  window.addEventListener(
    'pointerup',
    (event) => {
      if (event.pointerId === pointer) stop(true)
    },
    opts,
  )
  window.addEventListener('pointercancel', cancel, opts)
  window.addEventListener('blur', cancel, { signal: controller.signal })
  window.addEventListener(
    'keydown',
    (event) => {
      if (active) {
        event.stopImmediatePropagation()
        event.preventDefault()
        if (event.key === 'Escape') cancel()
      }
    },
    opts,
  )
}
