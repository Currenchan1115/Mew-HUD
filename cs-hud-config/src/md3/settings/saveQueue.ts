import { tr } from '../../i18n'
export type SettingsSection = 'appearance' | 'hud' | 'features' | 'obs' | 'playground' | 'application'
export type SaveResponse = { success: boolean; error?: string; shortcut?: unknown }
export type SaveTransport = (patch: Record<string, unknown>) => Promise<SaveResponse>

export class SettingsSaveQueue {
  private tail: Promise<void> = Promise.resolve()

  constructor(private readonly transport: SaveTransport) {}

  enqueueTask<T>(task: () => Promise<T>) {
    const operation = this.tail.then(task)
    this.tail = operation.then(() => undefined, () => undefined)
    return operation
  }

  enqueue(section: SettingsSection, patch: Record<string, unknown>) {
    return this.enqueueTask(async () => {
      const result = await this.transport({ [section]: patch })
      if (!result.success) throw new Error(result.error || tr('设置保存失败'))
      return result
    })
  }
}
