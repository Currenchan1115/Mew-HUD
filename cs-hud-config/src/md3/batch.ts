import { tr } from '../i18n'
export function exportSelectedRecords(filename: string, records: unknown[]) {
  const blob = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

export async function readImportedRecords<T>(file: File, collectionKey: 'players' | 'teams'): Promise<T[]> {
  if (!file.name.toLowerCase().endsWith('.json')) throw new Error(tr('请选择 JSON 档案文件'))
  const parsed = JSON.parse(await file.text()) as unknown
  const records: unknown[] | null = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>)[collectionKey])
      ? (parsed as Record<string, unknown>)[collectionKey] as unknown[]
      : null
  if (!records?.length) throw new Error(tr('文件中没有可导入的档案'))
  return records as T[]
}
