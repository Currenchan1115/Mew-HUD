import { tr } from '../i18n'
import { Presence } from './Motion'
﻿import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './components'

export type MaterialSelectOption = {
  value: string
  label: string
  leading?: ReactNode
}

type Props = {
  label: string
  value: string
  options: MaterialSelectOption[]
  onChange: (value: string) => void
  supportingText?: string
  icon?: string
  disabled?: boolean
  className?: string
  /** Render the menu in document.body so scroll containers cannot clip it. */
  portal?: boolean
  multi?: boolean
  selectedValues?: string[]
  onMultiChange?: (values: string[]) => void
}

export default function MaterialSelect({
  label,
  value,
  options,
  onChange,
  supportingText = '',
  icon,
  disabled = false,
  className = '',
  portal = false,
  multi = false,
  selectedValues = [],
  onMultiChange,
}: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number; width: number } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()
  const selected = options.find(option => option.value === value) || options[0]
  const selectedSet = useMemo(() => new Set(selectedValues), [selectedValues])
  const selectedCount = selectedSet.size
  const shouldFloatDown = portal || className.includes('m3-team-select')
  const menuZIndex = className.includes('m3-batch-select') ? 5000 : 2000

  const updateMenuPosition = () => {
    const rect = rootRef.current?.getBoundingClientRect()
    if (!rect) return
    const width = shouldFloatDown ? Math.max(rect.width, 280) : rect.width
    const gutter = 12
    const left = shouldFloatDown
      ? Math.max(gutter, Math.min(rect.left, window.innerWidth - width - gutter))
      : rect.left
    setMenuPosition({ top: rect.bottom + 6, left, width })
  }

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return options
    return options.filter(option => (
      option.label.toLowerCase().includes(keyword) || option.value.toLowerCase().includes(keyword)
    ))
  }, [options, query])
  const filteredValues = useMemo(() => filtered.map(option => option.value), [filtered])
  const allFilteredSelected = filteredValues.length > 0 && filteredValues.every(optionValue => selectedSet.has(optionValue))

  const choose = (nextValue: string) => {
    if (multi) {
      const next = new Set(selectedSet)
      if (next.has(nextValue)) next.delete(nextValue)
      else next.add(nextValue)
      onMultiChange?.([...next])
      return
    }
    onChange(nextValue)
    setOpen(false)
    setQuery('')
  }

  const toggleAllFiltered = () => {
    const next = new Set(selectedSet)
    if (allFilteredSelected) filteredValues.forEach(optionValue => next.delete(optionValue))
    else filteredValues.forEach(optionValue => next.add(optionValue))
    onMultiChange?.([...next])
  }

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      const target = event.target as Node
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  useLayoutEffect(() => {
    if (!open) return
    updateMenuPosition()
    const reposition = () => updateMenuPosition()
    window.addEventListener('resize', reposition)
    if (!shouldFloatDown) window.addEventListener('scroll', reposition, true)
    return () => {
      window.removeEventListener('resize', reposition)
      if (!shouldFloatDown) window.removeEventListener('scroll', reposition, true)
    }
  }, [open, shouldFloatDown])

  const menu = open ? (
    <div
      ref={menuRef}
      className="m3-search-select-menu"
      onMouseDown={event => event.stopPropagation()}
      style={shouldFloatDown && menuPosition ? {
        position: 'fixed',
        top: menuPosition.top,
        left: menuPosition.left,
        width: menuPosition.width,
        right: 'auto',
        bottom: 'auto',
        zIndex: menuZIndex,
        maxHeight: `calc(100vh - ${menuPosition.top}px - 12px)`,
      } : undefined}
    >
      <label className="m3-quick-picker-search">
        <Icon>search</Icon>
        <input
          autoFocus
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder={tr("搜索{0}",label)}
          aria-label={tr("搜索{0}",label)}
        />
      </label>
      {multi && options.length > 0 && (
        <div className="m3-multi-select-actions">
          <span>{query ? tr("{0} 个匹配项",filtered.length) : tr("共 {0} 名选手",options.length)}</span>
          <div>
            <button type="button" onClick={toggleAllFiltered} disabled={!filteredValues.length}>
              {allFilteredSelected ? tr('取消全选') : query ? tr('选择匹配项') : tr('全选')}
            </button>
            {selectedCount > 0 && <button type="button" onClick={() => onMultiChange?.([])}>{tr("清空")}</button>}
          </div>
        </div>
      )}
      <div id={listboxId} className="m3-quick-picker-options" role="listbox" aria-label={label} aria-multiselectable={multi || undefined}>
        {filtered.map(option => (
          <button
            type="button"
            role="option"
            aria-selected={multi ? selectedSet.has(option.value) : option.value === value}
            className={(multi ? selectedSet.has(option.value) : option.value === value) ? 'is-selected' : ''}
            key={option.value || '__empty'}
            onClick={() => choose(option.value)}
          >
            <span className="m3-search-select-option-copy">
              {option.leading}
              <strong>{option.label}</strong>
            </span>
            {multi
              ? <span className={`m3-multi-check ${selectedSet.has(option.value) ? 'is-checked' : ''}`} aria-hidden="true">{selectedSet.has(option.value) && <Icon>check</Icon>}</span>
              : option.value === value && <Icon>check</Icon>}
          </button>
        ))}
        {!filtered.length && <div className="m3-quick-picker-empty">{tr("没有匹配项目")}</div>}
      </div>
    </div>
  ) : null

  return (
    <div
      ref={rootRef}
      className={`m3-material-select-field m3-search-select ${open ? 'is-open' : ''} ${className}`.trim()}
    >
      <button
        type="button"
        className="m3-search-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        disabled={disabled}
        onClick={() => {
          const nextOpen = !open
          if (nextOpen) updateMenuPosition()
          setOpen(nextOpen)
          setQuery('')
        }}
      >
        {icon && <span className="m3-search-select-icon"><Icon>{icon}</Icon></span>}
        <span className="m3-search-select-copy">
          <small>{label}</small>
          <strong>{multi ? (selectedCount ? tr("已选择 {0} 名选手",selectedCount) : tr('选择其他选手')) : (selected?.label || tr('未选择'))}</strong>
        </span>
        <Icon>{open ? 'arrow_drop_up' : 'arrow_drop_down'}</Icon>
      </button>
      {supportingText && <small className="m3-search-select-supporting">{supportingText}</small>}
      {shouldFloatDown ? createPortal(<Presence>{menu}</Presence>, document.body) : <Presence>{menu}</Presence>}
    </div>
  )
}
