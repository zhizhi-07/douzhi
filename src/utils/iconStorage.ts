// 使用IndexedDB存储图标，支持更大容量
const DB_NAME = 'IconStorage'
const DB_VERSION = 2
const UI_ICONS_STORE = 'ui_icons'
const DESKTOP_ICONS_STORE = 'desktop_icons'

// 初始化IndexedDB
const initDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    
    request.onerror = () => reject(request.error)
    request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); resolve(request.result) }
    
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result
      
      // 创建UI图标存储
      if (!db.objectStoreNames.contains(UI_ICONS_STORE)) {
        db.createObjectStore(UI_ICONS_STORE)
      }
      
      // 创建桌面图标存储
      if (!db.objectStoreNames.contains(DESKTOP_ICONS_STORE)) {
        db.createObjectStore(DESKTOP_ICONS_STORE)
      }
    }
  })
}

async function persistIcon(db: IDBDatabase, store: string, change: (target: IDBObjectStore) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite')
    tx.oncomplete = () => {
      db.close()
      window.dispatchEvent(new Event('iconChanged'))
      window.dispatchEvent(new Event('uiIconsChanged'))
      resolve()
    }
    tx.onabort = tx.onerror = () => { db.close(); reject(tx.error || new Error('图标事务中止，原设置未更改')) }
    try { change(tx.objectStore(store)) } catch (error) { tx.abort(); reject(error) }
  })
}
async function durableImage(data: Blob | string): Promise<Blob | string> {
  if (typeof data === 'string' && /^(data:|blob:)/.test(data)) {
    const response = await fetch(data)
    if (!response.ok) throw new Error('图片已失效，请重新选择原文件')
    return response.blob()
  }
  return data
}

// 保存UI图标
export const saveUIIcon = async (iconId: string, imageData: Blob | string): Promise<void> => {
  const data = await durableImage(imageData)
  const db = await initDB()
  await persistIcon(db, UI_ICONS_STORE, target => { target.put(data, iconId) })
}

// 获取UI图标
export const getUIIcon = async (iconId: string): Promise<string | null> => {
  const db = await initDB()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([UI_ICONS_STORE], 'readonly')
    const store = transaction.objectStore(UI_ICONS_STORE)
    const request = store.get(iconId)
    
    request.onsuccess = () => {
      db.close()
      const data = request.result
      if (!data) {
        resolve(null)
        return
      }
      
      // 如果存的是Blob，创建ObjectURL
      if (data instanceof Blob) {
        resolve(URL.createObjectURL(data))
      } else if (typeof data === 'string') {
        // 兼容旧的base64数据
        resolve(data)
      } else {
        resolve(null)
      }
    }
    request.onerror = () => { db.close(); reject(request.error) }
  })
}

// 获取所有UI图标
export const getAllUIIcons = async (): Promise<Record<string, string>> => {
  const db = await initDB()
  const keys = await new Promise<string[]>((resolve, reject) => {
    const request = db.transaction(UI_ICONS_STORE, 'readonly').objectStore(UI_ICONS_STORE).getAllKeys()
    request.onsuccess = () => { db.close(); resolve(request.result as string[]) }
    request.onerror = () => { db.close(); reject(request.error) }
  })
  const rows = await Promise.all(keys.map(async key => [key, await getUIIcon(key)] as const))
  return Object.fromEntries(rows.filter((row): row is readonly [string, string] => row[1] !== null))
}

// 删除UI图标
export const deleteUIIcon = async (iconId: string): Promise<void> => {
  const db = await initDB()
  await persistIcon(db, UI_ICONS_STORE, target => { target.delete(iconId) })
}

// 清空所有UI图标
export const clearAllUIIcons = async (): Promise<void> => {
  const db = await initDB()
  await persistIcon(db, UI_ICONS_STORE, target => { target.clear() })
}

// 保存桌面图标  
export const saveDesktopIcon = async (appId: string, imageData: Blob | string): Promise<void> => {
  const data = await durableImage(imageData)
  const db = await initDB()
  await persistIcon(db, DESKTOP_ICONS_STORE, target => { target.put(data, appId) })
}

// 获取桌面图标
export const getDesktopIcon = async (appId: string): Promise<string | null> => {
  const db = await initDB()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([DESKTOP_ICONS_STORE], 'readonly')
    const store = transaction.objectStore(DESKTOP_ICONS_STORE)
    const request = store.get(appId)
    
    request.onsuccess = () => {
      db.close()
      const data = request.result
      if (!data) {
        resolve(null)
        return
      }
      
      // 如果存的是Blob，创建ObjectURL
      if (data instanceof Blob) {
        resolve(URL.createObjectURL(data))
      } else if (typeof data === 'string') {
        // 兼容旧的base64数据
        resolve(data)
      } else {
        resolve(null)
      }
    }
    request.onerror = () => { db.close(); reject(request.error) }
  })
}

// 获取所有桌面图标
export const getAllDesktopIcons = async (): Promise<Array<{ appId: string; icon: string }>> => {
  const db = await initDB()
  const keys = await new Promise<string[]>((resolve, reject) => {
    const request = db.transaction(DESKTOP_ICONS_STORE, 'readonly').objectStore(DESKTOP_ICONS_STORE).getAllKeys()
    request.onsuccess = () => { db.close(); resolve(request.result as string[]) }
    request.onerror = () => { db.close(); reject(request.error) }
  })
  const rows = await Promise.all(keys.map(async appId => ({ appId, icon: await getDesktopIcon(appId) })))
  return rows.filter((row): row is { appId: string; icon: string } => row.icon !== null)
}

// 删除桌面图标
export const deleteDesktopIcon = async (appId: string): Promise<void> => {
  const db = await initDB()
  await persistIcon(db, DESKTOP_ICONS_STORE, target => { target.delete(appId) })
}

// 清空所有桌面图标
export const clearAllDesktopIcons = async (): Promise<void> => {
  const db = await initDB()
  await persistIcon(db, DESKTOP_ICONS_STORE, target => { target.clear() })
}

// 获取存储使用情况
export const getStorageUsage = async (): Promise<{ used: number, available: number }> => {
  if ('storage' in navigator && 'estimate' in navigator.storage) {
    const estimate = await navigator.storage.estimate()
    return {
      used: estimate.usage || 0,
      available: estimate.quota || 0
    }
  }
  return { used: 0, available: 0 }
}

// 从localStorage迁移到IndexedDB
export const migrateFromLocalStorage = async (): Promise<void> => {
  const uiRaw = localStorage.getItem('ui_custom_icons')
  if (uiRaw) {
    const icons = JSON.parse(uiRaw)
    for (const [key, data] of Object.entries(icons)) {
      if (typeof data === 'string' && data && !await getUIIcon(key)) await saveUIIcon(key, data)
    }
    if (localStorage.getItem('ui_custom_icons') === uiRaw) localStorage.removeItem('ui_custom_icons')
  }
  const desktopRaw = localStorage.getItem('custom_icons')
  if (desktopRaw) {
    const icons = JSON.parse(desktopRaw)
    if (!Array.isArray(icons)) throw new Error('旧桌面图标格式错误，原数据已保留')
    for (const item of icons) {
      const data = item.icon || item.customIcon
      const id = item.appId === 'wechat' ? 'wechat-app' : item.appId
      if (typeof id === 'string' && typeof data === 'string' && data && !await getDesktopIcon(id)) await saveDesktopIcon(id, data)
    }
    if (localStorage.getItem('custom_icons') === desktopRaw) localStorage.removeItem('custom_icons')
  }
}
