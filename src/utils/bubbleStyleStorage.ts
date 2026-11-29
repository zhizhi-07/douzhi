async function openStyles(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('BubbleStyleDB', 1)
    request.onerror = () => reject(request.error)
    request.onupgradeneeded = () => request.result.createObjectStore('styles', { keyPath: 'key' })
    request.onsuccess = () => resolve(request.result)
  })
}
export async function readBubbleValues(keys: string[]): Promise<Record<string, string>> {
  const db = await openStyles()
  return new Promise((resolve, reject) => {
    const values: Record<string, string> = {}
    const tx = db.transaction('styles', 'readonly')
    tx.oncomplete = () => { db.close(); resolve(values) }
    tx.onabort = tx.onerror = () => { db.close(); reject(tx.error || new Error('气泡设置读取失败')) }
    for (const key of keys) {
      const request = tx.objectStore('styles').get(key)
      request.onsuccess = () => { values[key] = request.result?.value ?? localStorage.getItem(key) ?? '' }
    }
  })
}
export async function saveBubbleValues(values: Record<string, string>): Promise<void> {
  const db = await openStyles()
  const legacy = Object.keys(values).map(key => [key, localStorage.getItem(key)] as const)
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('styles', 'readwrite')
    tx.oncomplete = () => { db.close(); resolve() }
    tx.onabort = tx.onerror = () => { db.close(); reject(tx.error || new Error('气泡设置保存失败，原设置未更改')) }
    try { for (const [key, value] of Object.entries(values)) tx.objectStore('styles').put({ key, value }) }
    catch (error) { tx.abort(); reject(error) }
  })
  for (const [key, raw] of legacy) if (localStorage.getItem(key) === raw) localStorage.removeItem(key)
  window.dispatchEvent(new Event('bubbleStyleUpdate'))
}
export function cleanBubbleCSS(input: string): string {
  return input.replace(/^\s*```(?:css)?\s*/i, '').replace(/```\s*$/, '').replace(/<\/?style[^>]*>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/&nbsp;/g, ' ').trim()
}
