import 'fake-indexeddb/auto'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { normalizeBackup, selectStyleDatabase, mergeStyleDatabase } from '../src/utils/backupSchema'
import { isStyleStorageKey } from '../src/utils/styleStorageKeys'
import type { StoreBackup, DatabaseBackup } from '../src/utils/backupSchema'
const data = new Map<string, string>()
const storage = { get length() { return data.size }, key: (i: number) => [...data.keys()][i] ?? null,
  getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, String(value)) }, removeItem: (key: string) => { data.delete(key) } }
beforeEach(() => {
  vi.resetModules(); data.clear(); vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('localStorage', storage); vi.stubGlobal('window', Object.assign(new EventTarget(), { localStorage: storage }))
})
afterEach(() => { vi.restoreAllMocks() })
const store = (keys: IDBValidKey[], values: any[], keyPath: string | null = null): StoreBackup => ({ keys, values, keyPath, indexes: [] })

it('includes the actual theme settings but not personal notes, identities or API keys', () => {
  for (const key of ['custom_font', 'chat_custom_css', 'iconAdjustParams', 'switch_knob_color', 'slider_thumb_color', 'desktop_time_color', 'show_status_bar', 'focus_mode', 'time_background_enabled', 'adaptive_desktop', 'music_disc_color', 'music_frame_scale', 'offline-bg-chat', 'wallpaper_chat', 'user_avatar_frame_offset_x_chat', 'custom_send_sound']) expect(isStyleStorageKey(key), key).toBe(true)
  for (const key of ['apiSettings', 'cf_auth_token', 'user_info', 'user_accounts', 'desktop_memo', 'desktop_bubble1', 'couple_check_ins', 'chat_settings_role', 'messages_chat']) expect(isStyleStorageKey(key), key).toBe(false)
})
it('removes private records from mixed AppStorage while preserving all runtime stores', () => {
  const db: DatabaseBackup = { version: 2, stores: {
    images: store(['desktop_bg', 'private-photo'], ['theme', 'secret image']),
    settings: store(['avatar_frame_settings_chat', 'couple_check_ins'], [{ size: 120 }, ['secret checkin']]),
    messages: store(['chat'], [['secret messages']]), characters: store(['roles'], [['secret roles']]), moments: store(['posts'], [['secret moments']]), audio: store(['custom_sound', 'private-recording'], ['sound data', 'secret recording'])
  } }
  const selected = selectStyleDatabase('AppStorage', db)
  expect(selected.stores.messages.values).toEqual([])
  expect(selected.stores.characters.values).toEqual([])
  expect(selected.stores.moments.values).toEqual([])
  expect(selected.stores.settings.keys).toEqual(['avatar_frame_settings_chat'])
  expect(selected.stores.images.keys).toEqual(['desktop_bg'])
  expect(selected.stores.audio.values).toEqual(['sound data'])
  expect(db.stores.messages.values).toEqual([['secret messages']])
})
it('rejects a theme file that targets canonical private databases before writes', () => {
  expect(() => normalizeBackup({ type: 'style', indexedDB: { DouzhiDB: { messages: { keys: ['chat'], values: [[{ id: 1 }]] } } } })).toThrow('美化备份不能')
  expect(() => normalizeBackup({ type: 'style', indexedDB: { 'characters-db': { all_characters: [] } } })).toThrow('美化备份不能')
  const plan = normalizeBackup({ type: 'style', localStorage: { apiSettings: '{invalid ignored}', cf_auth_token: 'must-not-import', global_button_color: '#123456' }, indexedDB: {} })
  expect(plan.localStorage).toEqual({ global_button_color: '#123456' })
})
it('filters private rows from old mixed theme backups and merges without deleting current data', () => {
  const current: DatabaseBackup = { version: 2, stores: { messages: store(['mine'], [['keep my chat']]), settings: store(['couple_check_ins'], [['keep checkins']]), images: store(['desktop_bg', 'memo_bg'], ['old', 'keep memo']) } }
  const plan = normalizeBackup({ type: 'style', indexedDB: { AppStorage: { messages: { keys: ['foreign'], values: [['never import']] }, images: { keys: ['desktop_bg'], values: ['new'] } } } })
  const result = mergeStyleDatabase(current, plan.databases.AppStorage)
  expect(result.stores.messages).toEqual(current.stores.messages)
  expect(result.stores.settings.keys).toContain('couple_check_ins')
  expect(result.stores.images.values).toEqual(['new', 'keep memo'])
})
it('merges IDB keys by their real type rather than lossy JSON representations', () => {
  const a = new Uint8Array([1]).buffer, b = new Uint8Array([2]).buffer
  const current = { version: 1, stores: { test: store([1, '1', new Date(1), a], ['number', 'string', 'date', 'binary1']) } }
  const incoming = { version: 1, stores: { test: store([new Uint8Array([1]).buffer, b], ['replace binary1', 'binary2']) } }
  const result = mergeStyleDatabase(current, incoming).stores.test
  expect(result.keys).toHaveLength(5)
  expect(result.values).toEqual(['number', 'string', 'date', 'replace binary1', 'binary2'])
})
it('bridges old theme CSS, frames, backgrounds and both icon formats into canonical stores', () => {
  const plan = normalizeBackup({ type: 'style', localStorage: {
    user_bubble_css_chat: '.sent { color: purple }', user_avatar_frame_image_chat: 'data:image/png;base64,dGVzdA==', avatar_size_chat: '125',
    desktop_background: 'data:image/png;base64,dGVzdA==', 'offline-bg-chat': 'data:image/png;base64,dGVzdA==',
    custom_icons: JSON.stringify([{ appId: 'wechat', customIcon: 'data:image/png;base64,dGVzdA==' }]),
    ui_custom_icons: JSON.stringify({ 'chat-back': 'data:image/png;base64,dGVzdA==' })
  }, indexedDB: {} })
  expect(plan.databases.BubbleStyleDB.stores.styles.values[0].value).toContain('purple')
  const settings = plan.databases.AppStorage.stores.settings
  expect(settings.keys).toContain('avatar_frame_settings_chat')
  expect(settings.values[0].avatar_size_chat).toBe('125')
  expect(plan.databases.AppStorage.stores.images.keys).toEqual(['desktop_bg', 'offline-bg-chat'])
  expect(plan.databases.IconStorage.stores.desktop_icons.keys).toEqual(['wechat-app'])
  expect(plan.databases.IconStorage.stores.ui_icons.keys).toEqual(['chat-back'])
})
it('does not let stale legacy copies override canonical records included in the same backup', () => {
  const key = 'user_bubble_css_chat'
  const plan = normalizeBackup({ type: 'style', localStorage: { [key]: 'old CSS' }, indexedDB: { BubbleStyleDB: { styles: { keys: [key], values: [{ key, value: 'new CSS' }] } } } })
  expect(plan.databases.BubbleStyleDB.stores.styles.values[0].value).toBe('new CSS')
})
it('makes destructive full-restore intent explicit, without changing legacy partial files', () => {
  expect(normalizeBackup({ type: 'chat', scope: 'full', indexedDB: {} }).scope).toBe('full')
  expect(normalizeBackup({ type: 'chat', indexedDB: {} }).scope).toBeUndefined()
  expect(() => normalizeBackup({ type: 'style', scope: 'full', indexedDB: {} })).toThrow('范围')
})
it('a successful icon request followed by abort rejects, emits no success and keeps old data', async () => {
  const icons = await import('../src/utils/iconStorage')
  await icons.saveUIIcon('sample', new Blob(['old image'], { type: 'image/png' }))
  let events = 0; window.addEventListener('iconChanged', () => { events++ })
  const put = IDBObjectStore.prototype.put
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args: any[]) {
    const request = put.apply(this, args as any); request.addEventListener('success', () => this.transaction.abort()); return request
  })
  await expect(icons.saveUIIcon('sample', new Blob(['new image']))).rejects.toThrow()
  expect(events).toBe(0)
  const old = await icons.getUIIcon('sample'); expect(await (await fetch(old!)).text()).toBe('old image')
})
it('stores blob URLs as durable icon data rather than stale URL strings', async () => {
  const icons = await import('../src/utils/iconStorage')
  const temporary = URL.createObjectURL(new Blob(['image bytes'], { type: 'image/png' }))
  await icons.saveDesktopIcon('sample', temporary); URL.revokeObjectURL(temporary)
  const restored = await icons.getDesktopIcon('sample')
  expect(restored).not.toBe(temporary); expect(await (await fetch(restored!)).text()).toBe('image bytes')
})
it('keeps both CSS values intact when a paired update aborts', async () => {
  const styles = await import('../src/utils/bubbleStyleStorage')
  await styles.saveBubbleValues({ user_bubble_css_chat: 'old user', ai_bubble_css_chat: 'old ai' })
  const put = IDBObjectStore.prototype.put
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args: any[]) {
    const request = put.apply(this, args as any); request.addEventListener('success', () => this.transaction.abort()); return request
  })
  await expect(styles.saveBubbleValues({ user_bubble_css_chat: 'new user', ai_bubble_css_chat: 'new ai' })).rejects.toThrow()
  expect(await styles.readBubbleValues(['user_bubble_css_chat', 'ai_bubble_css_chat'])).toEqual({ user_bubble_css_chat: 'old user', ai_bubble_css_chat: 'old ai' })
})
it('supports legacy CSS and preserves complete media rules and keyframes without splitting selectors', async () => {
  const styles = await import('../src/utils/bubbleStyleStorage')
  storage.setItem('user_bubble_css_chat', 'legacy')
  expect((await styles.readBubbleValues(['user_bubble_css_chat'])).user_bubble_css_chat).toBe('legacy')
  const css = '@media (min-width: 1px) { .sent { color: purple } } @keyframes test { to { opacity: 1 } }'
  expect(styles.cleanBubbleCSS('```css\n<style>' + css + '</style>\n```')).toBe(css)
  await styles.saveBubbleValues({ user_bubble_css_chat: css, ai_bubble_css_chat: '' })
  expect(storage.getItem('user_bubble_css_chat')).toBeNull()
  expect((await styles.readBubbleValues(['user_bubble_css_chat'])).user_bubble_css_chat).toBe(css)
})
it('propagates aborted background writes instead of publishing a fake memory-only setting', async () => {
  const backgrounds = await import('../src/utils/backgroundStorage')
  await backgrounds.saveBackgroundBase64('moments_cover', 'data:image/png;base64,b2xk')
  const put = IDBObjectStore.prototype.put
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args: any[]) {
    const request = put.apply(this, args as any); request.addEventListener('success', () => this.transaction.abort()); return request
  })
  await expect(backgrounds.saveBackgroundBase64('moments_cover', 'data:image/png;base64,bmV3')).rejects.toThrow()
  expect(await backgrounds.getBackground('moments_cover')).toBe('data:image/png;base64,b2xk')
})

it('legacy theme portrait records cannot export or replace user/account/character identities', () => {
  const current: DatabaseBackup = { version: 1, stores: { avatars: store(['user', 'account_A'], [{ id: 'user', data: 'HOST' }, { id: 'account_A', data: 'ACCOUNT' }], 'id') } }
  expect(selectStyleDatabase('AvatarStorage', current).stores.avatars.values).toEqual([])
  const plan = normalizeBackup({ type: 'style', indexedDB: { AvatarStorage: { avatars: { keys: ['user', 'character_C'], values: [{ id: 'user', data: 'INJECT' }, { id: 'character_C', data: 'INJECT' }] } } } })
  const merged = mergeStyleDatabase(current, plan.databases.AvatarStorage)
  expect(merged.stores.avatars.keys).toEqual(['user', 'account_A'])
  expect(merged.stores.avatars.values).toEqual(current.stores.avatars.values)
})
