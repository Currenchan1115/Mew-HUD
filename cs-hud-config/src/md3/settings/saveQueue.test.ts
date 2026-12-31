import { describe, expect, it } from 'vitest'
import { SettingsSaveQueue } from './saveQueue'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((success, failure) => { resolve = success; reject = failure })
  return { promise, resolve, reject }
}

describe('SettingsSaveQueue', () => {
  it('serializes minimal section patches in enqueue order', async () => {
    const first = deferred<{ success: boolean }>()
    const calls: Record<string, unknown>[] = []
    const queue = new SettingsSaveQueue(async patch => {
      calls.push(patch)
      if (calls.length === 1) return first.promise
      return { success: true }
    })

    const saveHud = queue.enqueue('hud', { overlayScale: 1.1 })
    const saveFeatures = queue.enqueue('features', { radar: false })
    await Promise.resolve()
    expect(calls).toEqual([{ hud: { overlayScale: 1.1 } }])
    first.resolve({ success: true })
    await Promise.all([saveHud, saveFeatures])
    expect(calls).toEqual([
      { hud: { overlayScale: 1.1 } },
      { features: { radar: false } },
    ])
  })

  it('continues after a failed write and preserves backend errors', async () => {
    let attempt = 0
    const queue = new SettingsSaveQueue(async () => {
      attempt += 1
      return attempt === 1 ? { success: false, error: '快捷键注册失败' } : { success: true }
    })
    await expect(queue.enqueue('application', { hudToggleShortcut: 'Ctrl+H' })).rejects.toThrow('快捷键注册失败')
    await expect(queue.enqueue('application', { hudToggleShortcut: 'Ctrl+J' })).resolves.toMatchObject({ success: true })
    expect(attempt).toBe(2)
  })

  it('serializes dedicated IPC tasks with config writes', async () => {
    const order: string[] = []
    const queue = new SettingsSaveQueue(async () => { order.push('config'); return { success: true } })
    await Promise.all([
      queue.enqueue('appearance', { colorMode: 'light' }),
      queue.enqueueTask(async () => { order.push('startup'); return { success: true } }),
      queue.enqueue('hud', { dataMode: 'vscript' }),
    ])
    expect(order).toEqual(['config', 'startup', 'config'])
  })
})
