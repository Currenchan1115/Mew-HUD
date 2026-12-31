import { normalizeSettings, type SettingsModel } from './model'

let snapshot: SettingsModel | null = null
let pending: Promise<SettingsModel> | null = null
const listeners = new Set<(settings: SettingsModel) => void>()

export const getSettingsSnapshot = () => snapshot

export const setSettingsSnapshot = (next: SettingsModel) => {
  snapshot = next
  listeners.forEach(listener => listener(next))
}

export const subscribeSettingsSnapshot = (listener: (settings: SettingsModel) => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const loadSettingsSnapshot = () => {
  if (snapshot) return Promise.resolve(snapshot)
  if (!window.umaAPI) return Promise.resolve(null)
  if (!pending) {
    pending = window.umaAPI.getConfig()
      .then(result => {
        const next = normalizeSettings(result.full)
        snapshot = next
        return next
      })
      .finally(() => { pending = null })
  }
  return pending
}
