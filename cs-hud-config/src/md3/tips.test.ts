import { describe, expect, it } from 'vitest'
import { draft, selectedTips } from './tips'
import { searchShortcut, SETTINGS_DEFAULTS, shortcutDuplicate } from './settings/model'

describe('Tips quick send', () => {
  it('uses the playlist order and durations, skipping blank and unchecked items', () => {
    const items = [' first  tip ', ' ', 'skip', 'last'].map((body,i) => ({
      ...draft('news', '', body), enabled:i!==2, seconds:i===3?12:5,
    }))
    expect(selectedTips(items).map(t=>[t.body,t.seconds])).toEqual([['first tip',5],['last',12]])
    expect(selectedTips([...items,...items,...items,...items])).toHaveLength(6)
    expect(selectedTips([])).toEqual([])
  })

  it('leaves the global shortcut with Tips and moves search only when necessary', () => {
    const app = {...SETTINGS_DEFAULTS.application, tipsQuickSendShortcut:'CommandOrControl+K'}
    expect(searchShortcut(app)).toBe('Ctrl+Shift+K')
    expect(searchShortcut({...app,tipsQuickSendShortcutEnabled:false})).toBe('Ctrl+K')
    expect(searchShortcut({...app,hudToggleShortcut:'Shift+Control+K'})).toBe('Ctrl+Alt+K')
    expect(shortcutDuplicate({...app,hudToggleShortcut:'Ctrl+K'})).toBe(true)
  })
})
