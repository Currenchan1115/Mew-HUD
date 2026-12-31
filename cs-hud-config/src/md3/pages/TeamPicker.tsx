import { tr } from '../../i18n'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../components'
import type { Team } from '../../api/client'

export function Crest({ team, all = false }: { team?: Team; all?: boolean }) {
  return (
    <span className={'pt-crest' + (team?.logo ? ' has-logo' : '')}>
      {team?.logo ? (
        <img alt="" decoding="async" loading="lazy" draggable={false} src={'http://localhost:3000/team-logos/' + encodeURIComponent(team.logo)} />
      ) : (
        <Icon>{all ? 'groups' : team ? 'shield' : 'person_outline'}</Icon>
      )}
    </span>
  )
}
type Props = {
  label: string
  teams: Team[]
  counts: Map<string, number>
  value: string
  onChange: (v: string) => void
  filter?: boolean
  disabled?: boolean
  batch?: boolean
}
export default function TeamPicker({ label, teams, counts, value, onChange, filter, disabled, batch }: Props) {
  const [open, setOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (!leaving) return
    const id = setTimeout(() => setLeaving(false), 180)
    return () => clearTimeout(id)
  }, [leaving])
  const trigger = useRef<HTMLButtonElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const id = useId()
  const [text, setText] = useState('')
  const [focus, setFocus] = useState(-1)
  const selected = teams.find((t) => t.id === value)
  const clear = value === '*' ? tr('全部档案') : batch ? tr('移出当前队伍') : tr('未分配')
  const options = [
    ...(filter ? [{ id: '*', name: tr('全部档案'), gameName: '' }] : []),
    { id: '', name: batch ? tr('移出当前队伍') : tr('未分配'), gameName: '' },
    ...teams,
  ]
  const matches = options.filter((t) =>
    (t.name + ' ' + (t.gameName || '')).toLocaleLowerCase().includes(text.trim().toLocaleLowerCase()),
  )
  const close = (restore = true) => {
    setLeaving(!matchMedia('(prefers-reduced-motion:reduce)').matches)
    setOpen(false)
    if (restore) trigger.current?.focus({ preventScroll: true })
  }
  const select = (i: number) => {
    const t = matches[i]
    if (t) {
      onChange(t.id || '')
      close()
    }
  }
  useLayoutEffect(() => {
    if (surface.current) surface.current.inert = !open
    if (!open) return
    const flyout = surface.current!
    const reposition = () => {
      const rect = trigger.current!.getBoundingClientRect()
      const edge = trigger.current!.closest('.ps-list')?.getBoundingClientRect().right ?? rect.right
      const room = window.innerWidth - edge
      const w = room >= 395 ? Math.min(448, room - 24) : Math.min(448, window.innerWidth - 32)
      flyout.style.width = w + 'px'
      const h = Math.min(window.innerHeight - 32, flyout.offsetHeight)
      const left =
        room > w + 22
          ? edge + 10
          : rect.left > w + 24
            ? rect.left - 10 - w
            : Math.min(window.innerWidth - w - 16, Math.max(16, rect.left + rect.width * 0.5 - w * 0.5))
      const top = Math.max(
        16,
        Math.min(window.innerHeight - 16 - h, rect.top - (filter ? 10 : Math.round(h * 0.45))),
      )
      Object.assign(flyout.style, {
        left: left + 'px',
        top: top + 'px',
        transformOrigin:
          (room > w + 22 ? 'left ' : rect.left > w + 24 ? 'right ' : 'center ') +
          Math.max(0, rect.top - top + rect.height / 2) +
          'px',
      })
    }
    reposition()
    const outside = (e: Event) => {
      const el = e.target as Node
      if (!trigger.current?.contains(el) && !flyout.contains(el)) close(false)
    }
    search.current?.focus({ preventScroll: true })
    flyout.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    window.addEventListener('resize', reposition)
    const scroll = (e: Event) => {
      if (!flyout.contains(e.target as Node)) reposition()
    }
    document.addEventListener('scroll', scroll, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
      window.removeEventListener('resize', reposition)
      document.removeEventListener('scroll', scroll, true)
    }
  }, [open, filter])
  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])
  useEffect(() => {
    if (open && focus >= 0) document.getElementById(id + '-' + focus)?.scrollIntoView({ block: 'nearest' })
  }, [open, focus, id])
  const show = () => {
    if (open) {
      close()
      return
    }
    setText('')
    setFocus(options.findIndex((t) => t.id === value))
    setLeaving(false)
    setOpen(true)
  }
  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={label + ' · ' + (selected?.name || clear)}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? id : undefined}
        disabled={disabled}
        className={'pt-trigger ' + (filter ? 'pt-filter' : batch ? 'pt-batch' : 'pt-assign')}
        onClick={show}
      >
        <Crest team={selected} all={value === '*'} />
        <span>
          {!filter && <small>{label}</small>}
          <strong>{selected?.name || clear}</strong>
        </span>
        {filter && <b>{counts.get(value) || 0}</b>}
        <Icon>{filter && value === '*' ? 'expand_more' : 'unfold_more'}</Icon>
      </button>
      {(open || leaving) &&
        createPortal(
          <div
            ref={surface}
            className={'pt-menu' + (leaving ? ' pt-leaving' : '')}
            aria-hidden={leaving}
            onAnimationEnd={(e) => {
              if (e.animationName === 'ar-menu-out') setLeaving(false)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                close()
                return
              }
              if (e.target !== search.current) return
              const diff: Record<string, number> = { ArrowDown: 2, ArrowUp: -2, ArrowRight: 1, ArrowLeft: -1 }
              if (e.key === 'Enter') {
                e.preventDefault()
                select(Math.max(0, focus))
              } else if (diff[e.key] && (!text || !['ArrowRight', 'ArrowLeft'].includes(e.key))) {
                e.preventDefault()
                setFocus((n) => Math.min(matches.length - 1, Math.max(0, n < 0 ? 0 : n + diff[e.key])))
              }
            }}
          >
            <div className="pt-query">
              <Icon>search</Icon>
              <input
                ref={search}
                role="combobox"
                autoComplete="off"
                aria-label={tr('搜索') + label}
                aria-expanded
                aria-controls={id}
                aria-activedescendant={focus >= 0 ? id + '-' + focus : undefined}
                placeholder={tr("搜索队伍")}
                value={text}
                onChange={(e) => {
                  setText(e.target.value)
                  setFocus(0)
                  surface.current?.querySelector('.pt-options')?.scrollTo(0, 0)
                }}
              />
              <button
                type="button"
                data-tip={text ? tr('清除搜索') : tr('关闭')}
                aria-label={text ? tr('清除搜索') : tr('关闭')}
                onClick={() => {
                  if (!text) return close()
                  setText('')
                  setFocus(options.findIndex((t) => t.id === value))
                  search.current?.focus()
                }}
              >
                <Icon>close</Icon>
              </button>
            </div>
            <div className="pt-options" role="listbox" aria-label={label} id={id}>
              {matches.map((t, i) => (
                <button
                  type="button"
                  role="option"
                  key={t.id}
                  id={id + '-' + i}
                  aria-selected={value === t.id}
                  className={focus === i ? 'is-focused' : ''}
                  data-tip={t.name}
                  onClick={() => select(i)}
                >
                  <Crest team={t.id && t.id !== '*' ? t : undefined} all={t.id === '*'} />
                  <span>{t.name}</span>
                  {value === t.id ? <Icon>check</Icon> : <small>{counts.get(t.id || '') || 0}</small>}
                </button>
              ))}
              {!matches.length && <div className="pt-empty">{tr("无匹配队伍")}</div>}
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
