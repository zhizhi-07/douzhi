import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII='

test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.hostname === '127.0.0.1') return route.continue()
    if (url.pathname === '/auth/user') return route.fulfill({ json: { user: { id: 'theme-test', email: 'theme@example.invalid' } } })
    return route.abort()
  })
  page.on('dialog', dialog => dialog.accept())
  await page.goto('/data-manager.html')
})
async function exportBackup(page: Page, type: 'style' | 'chat') {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: type === 'style' ? /导出美化数据/ : /导出聊天数据/ }).click()
  const result = await download
  return JSON.parse(await readFile((await result.path())!, 'utf8'))
}
async function importBackup(page: Page, backup: any) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /导入数据/ }).click()
  await (await chooser).setFiles({ name: 'synthetic-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) })
  await expect(page).not.toHaveURL(/data-manager\.html/, { timeout: 30000 })
}

test('real theme export/import preserves font, CSS, colors, binary assets, frame and private target data after reload', async ({ page }, info) => {
  test.setTimeout(90000)
  await page.evaluate(async png => {
    const write = async (name: string, version: number, store: string, key: string, value: any, inline: string | null = null) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name, version)
        request.onupgradeneeded = () => request.result.createObjectStore(store, inline ? { keyPath: inline } : undefined)
        request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error)
      })
      const tx = db.transaction(store, 'readwrite'); const target = tx.objectStore(store)
      if (inline) target.put(value); else target.put(value, key)
      await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error) }); db.close()
    }
    const fontBlob = await (await fetch('/fonts/喵小九的喵.ttf')).blob()
    const fontURL = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(fontBlob) })
    await write('FontStorage', 1, 'fonts', 'BackupThemeFont', { name: 'BackupThemeFont', family: 'BackupThemeFont', url: fontURL }, 'name')
    localStorage.setItem('custom_font', JSON.stringify({ name: 'BackupThemeFont', family: 'BackupThemeFont', url: null }))
    localStorage.setItem('chat_custom_css', JSON.stringify({ mode: 'custom', custom: { freeCSS: 'body { --theme-test-marker: restored; }' } }))
    localStorage.setItem('iconAdjustParams', JSON.stringify({ 'chat-back': { scale: 115, x: 2, y: 3 } }))
    for (const [key, value] of Object.entries({ global_button_color: '#123456', switch_knob_color: '#abcdef', slider_thumb_color: '#654321', desktop_time_color: '#112233', music_disc_color: '#334455', music_frame_scale: '1.25', adaptive_desktop: 'true', show_status_bar: 'true' })) localStorage.setItem(key, value)
    const shared = await import('/src/utils/unifiedStorage.ts')
    await shared.saveImage('desktop_bg', png)
    await shared.saveToIndexedDB('MESSAGES', 'legacy-private', ['PRIVATE_SOURCE_CHAT'])
    await shared.saveToIndexedDB('SETTINGS', 'couple_check_ins', ['PRIVATE_SOURCE_CHECKIN'])
    await shared.saveAudio('custom_sound', 'data:audio/wav;base64,dGVzdA==')
    const icons = await import('/src/utils/iconStorage.ts'); await icons.saveUIIcon('chat-back', png); await icons.saveDesktopIcon('wechat-app', png)
  }, PNG)
  // A record containing hyphenated keys is constructed separately, without relying on identifier syntax.
  await page.evaluate(async png => (await import('/src/utils/avatarFrameStorage.ts')).saveAvatarFrameSettings('theme-role', { ['avatar_size_theme-role']: '125', ['user_avatar_frame_image_theme-role']: png }), PNG)
  const backup = await exportBackup(page, 'style')
  const serialized = JSON.stringify(backup)
  expect(serialized).not.toContain('PRIVATE_SOURCE_CHAT'); expect(serialized).not.toContain('PRIVATE_SOURCE_CHECKIN')
  for (const key of ['custom_font', 'chat_custom_css', 'iconAdjustParams', 'switch_knob_color', 'slider_thumb_color', 'desktop_time_color', 'music_disc_color']) expect(backup.localStorage[key]).toBeTruthy()
  expect(backup.indexedDB.FontStorage.stores.fonts.values[0].url).toMatch(/^data:/)
  await page.evaluate(async () => {
    localStorage.setItem('auth_channel', 'cloudflare'); localStorage.setItem('cf_auth_token', 'test-only')
    localStorage.setItem('indexeddb_migration_completed', '1.0'); localStorage.setItem('user_info', JSON.stringify({ nickname: 'KEEP_HOST_USER', realName: 'KEEP_HOST_USER' }))
    localStorage.setItem('global_button_color', '#ffffff'); localStorage.removeItem('custom_font'); localStorage.removeItem('iconAdjustParams')
    const db = await import('/src/utils/indexedDBManager.ts')
    await db.setItem(db.STORES.CHARACTERS, 'all', [{ id: 'theme-role', realName: 'Host Role', createdAt: new Date().toISOString() }])
    await db.setItem(db.STORES.MESSAGES, 'theme-role', [{ id: 1, type: 'sent', content: 'KEEP_CANONICAL_CHAT', time: '12:00' }])
    const shared = await import('/src/utils/unifiedStorage.ts')
    await shared.saveToIndexedDB('MESSAGES', 'legacy-private', ['KEEP_HOST_LEGACY_CHAT'])
    await shared.saveToIndexedDB('SETTINGS', 'couple_check_ins', ['KEEP_HOST_CHECKIN'])
    await shared.deleteFromIndexedDB('IMAGES', 'desktop_bg')
    await (await import('/src/utils/iconStorage.ts')).clearAllUIIcons()
  })
  await importBackup(page, backup)
  await page.goto('/decoration/colors')
  await expect(page.getByPlaceholder('#475569').first()).toHaveValue('#123456')
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--global-font-family'))).toBe('BackupThemeFont')
  await expect.poll(() => page.evaluate(async () => { await document.fonts.load('14px BackupThemeFont'); return document.fonts.check('14px BackupThemeFont') })).toBe(true)
  const restored = await page.evaluate(async () => {
    const db = await import('/src/utils/indexedDBManager.ts'); const shared = await import('/src/utils/unifiedStorage.ts')
    const image = await shared.getImage('desktop_bg'); const icon = await (await import('/src/utils/iconStorage.ts')).getUIIcon('chat-back')
    return { user: (await import('/src/utils/userUtils.ts')).getUserInfo().nickname, canonical: await db.getItem(db.STORES.MESSAGES, 'theme-role'), legacy: await shared.getFromIndexedDB('MESSAGES', 'legacy-private'), checkin: await shared.getFromIndexedDB('SETTINGS', 'couple_check_ins'), frame: await (await import('/src/utils/avatarFrameStorage.ts')).loadAvatarFrameSettings('theme-role'), imageBytes: image ? (await (await fetch(image)).arrayBuffer()).byteLength : 0, iconBytes: icon ? (await (await fetch(icon)).arrayBuffer()).byteLength : 0, adjusted: JSON.parse(localStorage.getItem('iconAdjustParams')!), privateSourceInChat: false, hasJournal: (await indexedDB.databases()).some(db => db.name === 'douzhi_maintenance_rollback') }
  })
  expect(restored.user).toBe('KEEP_HOST_USER'); expect(restored.canonical[0].content).toBe('KEEP_CANONICAL_CHAT')
  expect(restored.legacy).toEqual(['KEEP_HOST_LEGACY_CHAT']); expect(restored.checkin).toEqual(['KEEP_HOST_CHECKIN'])
  expect(restored.frame['avatar_size_theme-role']).toBe('125'); expect(restored.imageBytes).toBeGreaterThan(0); expect(restored.iconBytes).toBeGreaterThan(0)
  expect(restored.adjusted['chat-back'].scale).toBe(115); expect(restored.hasJournal).toBe(false)
  await page.reload(); await expect(page.getByPlaceholder('#475569').first()).toHaveValue('#123456')
  await page.screenshot({ path: info.outputPath('theme-roundtrip.png'), fullPage: true })
})

test('legacy localStorage-only themes bridge into current readers without touching host messages', async ({ page }) => {
  const restored = await page.evaluate(async png => {
    const manager = await import('/src/utils/dataManager.ts'); const shared = await import('/src/utils/unifiedStorage.ts')
    await shared.saveToIndexedDB('MESSAGES', 'mine', ['KEEP'])
    const backup = { type: 'style', version: '2.2', localStorage: { user_bubble_css_chat: '.sent { color: purple; }', avatar_size_chat: '140', user_avatar_frame_image_chat: png, desktop_background: png, custom_icons: JSON.stringify([{ appId: 'wechat', customIcon: png }]), ui_custom_icons: JSON.stringify({ 'chat-back': png }) }, indexedDB: {} }
    await manager.importAllData(new File([JSON.stringify(backup)], 'old-theme.json'))
    return { css: (await (await import('/src/utils/bubbleStyleStorage.ts')).readBubbleValues(['user_bubble_css_chat'])).user_bubble_css_chat, frame: await (await import('/src/utils/avatarFrameStorage.ts')).loadAvatarFrameSettings('chat'), icon: await (await import('/src/utils/iconStorage.ts')).getDesktopIcon('wechat-app'), background: await shared.getImage('desktop_bg'), mine: await shared.getFromIndexedDB('MESSAGES', 'mine') }
  }, PNG)
  expect(restored.css).toContain('purple'); expect(restored.frame.avatar_size_chat).toBe('140')
  expect(restored.icon).toBeTruthy(); expect(restored.background).toBeTruthy(); expect(restored.mine).toEqual(['KEEP'])
})

test('a claimed theme cannot import chat or identity records and never starts replacement', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const db = await import('/src/utils/indexedDBManager.ts'); await db.setItem(db.STORES.MESSAGES, 'mine', ['KEEP'])
    localStorage.setItem('cf_auth_token', 'keep-token')
    let error = ''
    try { await (await import('/src/utils/dataManager.ts')).importAllData(new File([JSON.stringify({ type: 'style', indexedDB: { DouzhiDB: { messages: { keys: ['mine'], values: [['REPLACE']] } } } })], 'theme.json')) } catch (e) { error = String(e) }
    return { error, mine: await db.getItem(db.STORES.MESSAGES, 'mine'), token: localStorage.getItem('cf_auth_token'), journal: (await indexedDB.databases()).some(db => db.name === 'douzhi_maintenance_rollback') }
  })
  expect(result.error).toContain('美化备份不能'); expect(result.mine).toEqual(['KEEP']); expect(result.token).toBe('keep-token'); expect(result.journal).toBe(false)
})

test('theme import quota failure rolls back all style records while preserving personal data', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const shared = await import('/src/utils/unifiedStorage.ts'); await shared.saveToIndexedDB('IMAGES', 'desktop_bg', 'old background'); await shared.saveToIndexedDB('MESSAGES', 'mine', ['KEEP'])
    localStorage.setItem('global_button_color', '#111111'); const set = Storage.prototype.setItem; let injected = false
    Storage.prototype.setItem = function (key, value) { if (!injected && key === 'global_button_color' && value === '#222222') { injected = true; throw new DOMException('quota', 'QuotaExceededError') } return set.call(this, key, value) }
    let error = ''
    try { await (await import('/src/utils/dataManager.ts')).importAllData(new File([JSON.stringify({ type: 'style', localStorage: { global_button_color: '#222222' }, indexedDB: { AppStorage: { images: { keys: ['desktop_bg'], values: ['new background'] } } } })], 'theme.json')) } catch (e) { error = String(e) } finally { Storage.prototype.setItem = set }
    return { error, background: await shared.getFromIndexedDB('IMAGES', 'desktop_bg'), mine: await shared.getFromIndexedDB('MESSAGES', 'mine'), color: localStorage.getItem('global_button_color'), journal: await (await import('/src/utils/dataManager.ts')).hasPendingImport() }
  })
  expect(result.error).toContain('已恢复导入前数据'); expect(result.background).toBe('old background'); expect(result.mine).toEqual(['KEEP']); expect(result.color).toBe('#111111'); expect(result.journal).toBe(false)
})

test('new full backups explicitly restore absence and replace extra style data; legacy partial backups keep themes', async ({ page }) => {
  await page.evaluate(async () => {
    const db = await import('/src/utils/indexedDBManager.ts'); await db.setItem(db.STORES.MESSAGES, 'source', [{ id: 1, content: 'SOURCE' }])
  })
  const backup = await exportBackup(page, 'chat'); expect(backup.scope).toBe('full')
  const result = await page.evaluate(async backup => {
    const manager = await import('/src/utils/dataManager.ts')
    localStorage.setItem('global_button_color', '#123456'); localStorage.setItem('cf_auth_token', 'keep-auth')
    const db = await new Promise<IDBDatabase>(resolve => { const request = indexedDB.open('FontStorage', 1); request.onupgradeneeded = () => request.result.createObjectStore('fonts', { keyPath: 'name' }); request.onsuccess = () => resolve(request.result) }); db.close()
    await manager.importAllData(new File([JSON.stringify(backup)], 'full.json'))
    const full = { color: localStorage.getItem('global_button_color'), auth: localStorage.getItem('cf_auth_token'), extraFontDB: (await indexedDB.databases()).some(db => db.name === 'FontStorage') }
    localStorage.setItem('global_button_color', '#654321'); localStorage.setItem('custom_font', JSON.stringify({ name: 'keep', family: 'serif' }))
    await manager.importAllData(new File([JSON.stringify({ type: 'chat', version: '2.2', indexedDB: { DouzhiDB: { messages: { keys: ['legacy'], values: [[]] } } } })], 'partial.json'))
    return { full, partialColor: localStorage.getItem('global_button_color'), partialFont: localStorage.getItem('custom_font') }
  }, backup)
  expect(result.full).toEqual({ color: null, auth: 'keep-auth', extraFontDB: false })
  expect(result.partialColor).toBe('#654321'); expect(JSON.parse(result.partialFont!).name).toBe('keep')
})

test('offline editor uses the same atomic CSS as online bubbles, preserves media rules and removes stale styles', async ({ page }) => {
  await page.evaluate(async () => {
    const styles = await import('/src/utils/bubbleStyleStorage.ts'); await styles.saveBubbleValues({ user_bubble_css_chat: '.sent .message-bubble { color: purple; }', ai_bubble_css_chat: '' })
    const React = (await import('/node_modules/.vite/deps/react.js')).default
    const module = await import('/node_modules/.vite/deps/react-dom_client.js'); const dom = module.createRoot ? module : module.default
    const Editor = (await import('/src/pages/OfflineChat/OfflineBeautifySettings.tsx')).default
    const { useChatBubbles } = await import('/src/hooks/useChatBubbles.ts')
    function Preview() { useChatBubbles('chat'); return React.createElement('div', { className: 'message-container sent' }, React.createElement('div', { className: 'message-bubble', 'data-testid': 'css-preview' }, 'Preview')) }
    const host = document.createElement('div'); host.dataset.testid = 'theme-editor'; document.body.append(host)
    const root = dom.createRoot(host); (window as any).themeRoot = root
    root.render(React.createElement(React.Fragment, {}, React.createElement(Editor, { chatId: 'chat', onClose: () => {} }), React.createElement(Preview)))
  })
  const editor = page.getByTestId('theme-editor'); await expect(editor.locator('textarea')).toHaveValue(/purple/)
  const css = '@media (min-width: 1px) { .message-container.sent .message-bubble { background-color: rgb(12, 34, 56) !important; } } @keyframes theme-test { to { opacity: 1 } }'
  await editor.locator('textarea').fill(css); await editor.getByRole('button', { name: /应用/ }).click()
  await expect(page.getByTestId('css-preview')).toHaveCSS('background-color', 'rgb(12, 34, 56)')
  expect(await page.evaluate(async () => (await (await import('/src/utils/bubbleStyleStorage.ts')).readBubbleValues(['user_bubble_css_chat'])).user_bubble_css_chat)).toBe(css)
  await page.evaluate(() => (window as any).themeRoot.unmount())
  expect(await page.locator('#chat-bubble-style').count()).toBe(0)
})

test('successful icon requests that abort do not publish success or replace a committed icon', async ({ page }) => {
  const result = await page.evaluate(async png => {
    const icons = await import('/src/utils/iconStorage.ts'); await icons.saveUIIcon('chat-back', png)
    let events = 0; const listener = () => events++; window.addEventListener('iconChanged', listener)
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) { const request = put.apply(this, args); if (this.name === 'ui_icons') request.addEventListener('success', () => this.transaction.abort()); return request }
    let error = ''
    try { await icons.saveUIIcon('chat-back', new Blob(['new'])) } catch (e) { error = String(e) } finally { IDBObjectStore.prototype.put = put; window.removeEventListener('iconChanged', listener) }
    const restored = await icons.getUIIcon('chat-back'); const bytes = restored ? (await (await fetch(restored)).arrayBuffer()).byteLength : 0
    return { error, events, bytes }
  }, PNG)
  expect(result.error).toBeTruthy(); expect(result.events).toBe(0); expect(result.bytes).toBeGreaterThan(0)
})

test('legacy background migrates into the display store and a failed migration keeps its original source', async ({ page }) => {
  const result = await page.evaluate(async png => {
    const backgrounds = await import('/src/utils/backgroundStorage.ts'); const shared = await import('/src/utils/unifiedStorage.ts')
    localStorage.setItem('desktop_background', png); await backgrounds.migrateFromLocalStorage()
    const migrated = await shared.getImage('desktop_bg'); const bytes = migrated ? (await (await fetch(migrated)).arrayBuffer()).byteLength : 0
    localStorage.setItem('music_background', png); const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) { const request = put.apply(this, args); if (this.name === 'images') request.addEventListener('success', () => this.transaction.abort()); return request }
    let error = ''
    try { await backgrounds.migrateFromLocalStorage() } catch (e) { error = String(e) } finally { IDBObjectStore.prototype.put = put }
    return { bytes, desktopSource: localStorage.getItem('desktop_background'), musicSource: localStorage.getItem('music_background'), error }
  }, PNG)
  expect(result.bytes).toBeGreaterThan(0); expect(result.desktopSource).toBeNull(); expect(result.error).toBeTruthy(); expect(result.musicSource).toBe(PNG)
})


test('active decoration migrates legacy customIcon without losing canonical icons; failed deletion keeps its preview', async ({ page }) => {
  await page.evaluate(async png => {
    localStorage.setItem('auth_channel', 'cloudflare'); localStorage.setItem('cf_auth_token', 'test-only'); localStorage.setItem('indexeddb_migration_completed', '1.0')
    localStorage.setItem('custom_icons', JSON.stringify([{ appId: 'wechat', customIcon: png }]))
    const icons = await import('/src/utils/iconStorage.ts')
    await icons.saveDesktopIcon('worldbook', png)
    await icons.saveUIIcon('chat-add-btn', png)
  }, PNG)
  await page.goto('/decoration/global')
  await expect(page.getByRole('button', { name: '主界面', exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('custom_icons'))).toBeNull()
  const icons = await page.evaluate(async () => {
    const s = await import('/src/utils/iconStorage.ts')
    return { migrated: !!await s.getDesktopIcon('wechat-app'), existing: !!await s.getDesktopIcon('worldbook') }
  })
  expect(icons).toEqual({ migrated: true, existing: true })
  await page.getByRole('button', { name: '聊天', exact: true }).click()
  await page.getByTitle('加号按钮', { exact: true }).click()
  const remove = page.getByRole('button', { name: '删除', exact: true })
  await expect(remove).toBeVisible()
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.delete
    ;(window as any).__restoreDelete = () => { IDBObjectStore.prototype.delete = original }
    IDBObjectStore.prototype.delete = function (key) {
      const request = original.call(this, key)
      if (this.name === 'ui_icons') request.addEventListener('success', () => this.transaction.abort())
      return request
    }
  })
  const failed = page.waitForEvent('dialog')
  await remove.click()
  expect((await failed).message()).toContain('删除失败')
  await expect(remove).toBeVisible()
  expect(await page.evaluate(async () => !!await (await import('/src/utils/iconStorage.ts')).getUIIcon('chat-add-btn'))).toBe(true)
  await page.evaluate(() => (window as any).__restoreDelete())
  await remove.click()
  await expect(remove).not.toBeVisible()
  expect(await page.evaluate(async () => (await import('/src/utils/iconStorage.ts')).getUIIcon('chat-add-btn'))).toBeNull()
})


test('style export excludes identity portraits and legacy style import preserves all host avatars', async ({ page }) => {
  await page.evaluate(async () => {
    const r = indexedDB.open('AvatarStorage', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('avatars', { keyPath: 'id' })
    const db = await new Promise<IDBDatabase>(ok => { r.onsuccess = () => ok(r.result) })
    const tx = db.transaction('avatars', 'readwrite')
    for (const id of ['user', 'account_A', 'character_C']) tx.objectStore('avatars').put({ id, data: 'PRIVATE_PORTRAIT_' + id, updatedAt: 1 })
    await new Promise<void>(ok => { tx.oncomplete = () => ok() }); db.close()
  })
  const backup = await exportBackup(page, 'style')
  expect(JSON.stringify(backup)).not.toContain('PRIVATE_PORTRAIT_')
  await page.evaluate(async () => {
    await (await import('/src/utils/dataManager.ts')).importAllData(new File([JSON.stringify({ type: 'style', localStorage: { global_button_color: '#654321' }, indexedDB: { AvatarStorage: { avatars: { keys: ['user', 'account_A', 'character_C'], values: ['user', 'account_A', 'character_C'].map(id => ({ id, data: 'INJECTED', updatedAt: 2 })) } } } })], 'legacy-style.json'))
  })
  const restored = await page.evaluate(async () => {
    const r = indexedDB.open('AvatarStorage', 1), db = await new Promise<IDBDatabase>(ok => { r.onsuccess = () => ok(r.result) })
    const request = db.transaction('avatars').objectStore('avatars').getAll()
    const rows = await new Promise<any[]>(ok => { request.onsuccess = () => ok(request.result) }); db.close()
    return { rows, color: localStorage.getItem('global_button_color') }
  })
  expect(restored.color).toBe('#654321')
  expect(restored.rows).toHaveLength(3)
  for (const row of restored.rows) expect(row.data).toBe('PRIVATE_PORTRAIT_' + row.id)
})
