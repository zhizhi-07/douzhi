/**
 * IndexedDB存储工具
 * 提供比localStorage更大的存储空间
 */

const DB_NAME = 'EmojiDB'
const DB_VERSION = 3  // 🔥 再次提高版本号
const STORE_NAME = 'emojis'

let dbInstance: IDBDatabase | null = null
let dbInitPromise: Promise<IDBDatabase> | null = null

/**
 * 初始化数据库连接
 */
function initDB(): Promise<IDBDatabase> {
  // 防止并发初始化
  if (dbInitPromise) return dbInitPromise
  
  dbInitPromise = new Promise((resolve, reject) => {
    // 🔥 先关闭旧连接
    if (dbInstance) {
      try {
        dbInstance.close()
      } catch {}
      dbInstance = null
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onerror = () => {
      dbInitPromise = null
      reject(new Error('打开数据库失败'))
    }

    request.onsuccess = () => {
      dbInstance = request.result
      dbInstance.onversionchange = () => { request.result.close(); dbInstance = null; dbInitPromise = null }
      resolve(dbInstance)
    }

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result
      
      // 如果对象存储不存在，创建它
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
        console.log('📦 创建表情包存储')
      }
    }
  })
  
  return dbInitPromise
}

/**
 * 保存数据到IndexedDB
 */
export async function setItem(key: string, value: any): Promise<void> {
  try {
    const db = await initDB()
    const transaction = db.transaction([STORE_NAME], 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    
    return new Promise((resolve, reject) => {
      const request = store.put(value, key)
      
      transaction.oncomplete = () => resolve()
      transaction.onabort = transaction.onerror = () => reject(transaction.error || new Error('事务中止，数据未保存'))
      request.onerror = () => reject(new Error('保存数据失败'))
    })
  } catch (error) {
    console.error('IndexedDB setItem error:', error)
    throw error
  }
}

/**
 * 从IndexedDB读取数据
 */
export async function getItem<T>(key: string): Promise<T | null> {
  try {
    const db = await initDB()
    const transaction = db.transaction([STORE_NAME], 'readonly')
    const store = transaction.objectStore(STORE_NAME)
    
    return new Promise((resolve, reject) => {
      const request = store.get(key)
      
      request.onsuccess = () => {
        resolve(request.result !== undefined ? request.result : null)
      }
      request.onerror = () => reject(new Error('读取数据失败'))
    })
  } catch (error) {
    console.error('IndexedDB getItem error:', error)
    return null
  }
}

/**
 * 从IndexedDB删除数据
 */
export async function removeItem(key: string): Promise<void> {
  try {
    const db = await initDB()
    const transaction = db.transaction([STORE_NAME], 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    
    return new Promise((resolve, reject) => {
      const request = store.delete(key)
      
      transaction.oncomplete = () => resolve()
      transaction.onabort = transaction.onerror = () => reject(transaction.error || new Error('删除事务中止'))
      request.onerror = () => reject(new Error('删除数据失败'))
    })
  } catch (error) {
    console.error('IndexedDB removeItem error:', error)
    throw error
  }
}

/**
 * 检查IndexedDB是否可用
 */
export function isIndexedDBAvailable(): boolean {
  return typeof indexedDB !== 'undefined'
}
