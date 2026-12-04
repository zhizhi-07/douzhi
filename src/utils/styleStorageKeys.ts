/** Presentation settings only: never identities, API keys or conversations. */
const STYLE_KEYS = new Set([
  'custom_font', 'chat_custom_css', 'iconAdjustParams', 'custom_icons', 'ui_custom_icons',
  'show_status_bar', 'focus_mode', 'time_background_enabled', 'time_background_color',
  'switch_knob_color', 'switch_active_color', 'slider_thumb_color', 'desktop_time_color',
  'adaptive_desktop', 'screen_top_offset', 'screen_bottom_offset', 'desktop_label_text',
  'memo_display_mode', 'music_disc_color', 'music_frame_scale', 'music_frame_position',
  'musicPlayerBackground', 'system_sound_enabled', 'custom_send_sound', 'custom_notify_sound', 'custom_call_sound',
  'desktop_background', 'music_background', 'wechat_background', 'memo_background',
  'hide_message_timestamp', 'timestamp_in_bubble', 'font_size', 'font_color'
])
export const isStyleStorageKey = (key: string): boolean => STYLE_KEYS.has(key) ||
  /^(?:global_(?:button|background|font|text|theme|decoration)(?:_|$)|chat_(?:top_bar|bottom_bar|plus_button|emoji_button|send_button)(?:_|$)|(?:user_|ai_)?avatar_(?:frame|shape|size)(?:_|$)|hide_avatar(?:_|$)|(?:user|ai)_(?:bubble_color|text_color|bubble_css)_|chat_wallpaper_|wallpaper_|chat_background(?:_|$)|offline-bg-|desktop-time-bg-(?:scale|x|y)$)/.test(key)

export function isStyleRecord(database: string, store: string, key: IDBValidKey): boolean {
  // User/account/character portraits are identity data, not avatar frames.
  // Keep accepting legacy theme files with this schema, but never export/apply their portraits.
  if (database === 'AvatarStorage') return false
  if (database !== 'AppStorage') return true
  if (store === 'audio') return typeof key === 'string' && ['custom_sound', 'send_sound', 'notify_sound', 'call_sound'].includes(key)
  if (store === 'settings') return typeof key === 'string' && key.startsWith('avatar_frame_settings_')
  return store === 'images' && typeof key === 'string' && (
    /^(?:desktop|music|wechat|function|memo|calendar)_bg$/.test(key) ||
    /^(?:desktop_bubble[12]_bg|music_frame_image|music_cover_bg_image)$/.test(key) ||
    key.startsWith('wallpaper_') || key.startsWith('offline-bg-')
  )
}
