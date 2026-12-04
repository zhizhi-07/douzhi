/**
 * 背景设置页面
 */

import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import StatusBar from '../components/StatusBar'
import { migrateFromLocalStorage } from '../utils/backgroundStorage'
import { saveImage, getImage, deleteFromIndexedDB } from '../utils/unifiedStorage'
import { saveUIIcon, getUIIcon, deleteUIIcon } from '../utils/iconStorage'
import { readImageUpload } from '../utils/imageUpload'

const BackgroundCustomizer = () => {
  const navigate = useNavigate()
  const [showStatusBar] = useState(() => {
    const saved = localStorage.getItem('show_status_bar')
    return saved !== 'false'
  })

  // 背景状态
  const [globalBg, setGlobalBg] = useState('')
  const [globalTopbar, setGlobalTopbar] = useState('')
  const [functionBg, setFunctionBg] = useState('')
  const [desktopBg, setDesktopBg] = useState('')
  const [musicBg, setMusicBg] = useState('')
  const [wechatBg, setWechatBg] = useState('')
  const [memoBg, setMemoBg] = useState('')
  const [bubble1Bg, setBubble1Bg] = useState('')
  const [bubble2Bg, setBubble2Bg] = useState('')

  // 加载背景
  useEffect(() => {
    const loadBackgrounds = async () => {
      // 先尝试迁移localStorage旧数据
      await migrateFromLocalStorage()

      // 加载全局背景
      const savedGlobalBg = await getUIIcon('global-background')
      const savedGlobalTopbar = await getUIIcon('global-topbar')

      // 加载所有背景
      const savedFunctionBg = await getImage('function_bg')
      const savedDesktopBg = await getImage('desktop_bg')
      const savedMusicBg = await getImage('music_bg')
      const savedWechatBg = await getImage('wechat_bg')
      const memo = await getImage('memo_bg')
      const bubble1 = await getImage('desktop_bubble1_bg')
      const bubble2 = await getImage('desktop_bubble2_bg')

      if (savedGlobalBg) setGlobalBg(savedGlobalBg)
      if (savedGlobalTopbar) setGlobalTopbar(savedGlobalTopbar)
      if (savedFunctionBg) setFunctionBg(savedFunctionBg)
      if (savedDesktopBg) setDesktopBg(savedDesktopBg)
      if (savedMusicBg) setMusicBg(savedMusicBg)
      if (savedWechatBg) setWechatBg(savedWechatBg)
      if (memo) setMemoBg(memo)
      if (bubble1) setBubble1Bg(bubble1)
      if (bubble2) setBubble2Bg(bubble2)
    }

    loadBackgrounds()
  }, [])

  const [desktopUploading, setDesktopUploading] = useState(false)
  const [musicUploading, setMusicUploading] = useState(false)
  const [wechatUploading, setWechatUploading] = useState(false)
  const [memoUploading, setMemoUploading] = useState(false)
  const [bubble1Uploading, setBubble1Uploading] = useState(false)
  const [bubble2Uploading, setBubble2Uploading] = useState(false)

  const desktopFileRef = useRef<HTMLInputElement>(null)
  const musicFileRef = useRef<HTMLInputElement>(null)
  const wechatFileRef = useRef<HTMLInputElement>(null)
  const memoFileRef = useRef<HTMLInputElement>(null)
  const bubble1FileRef = useRef<HTMLInputElement>(null)
  const bubble2FileRef = useRef<HTMLInputElement>(null)

  const uploadBackground = async (
    e: React.ChangeEvent<HTMLInputElement>, key: string,
    setBackground: (value: string) => void, setUploading: (value: boolean) => void, eventName: string
  ) => {
    const input = e.currentTarget
    const file = input.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const image = await readImageUpload(file)
      await saveImage(key, image)
      setBackground(image)
      window.dispatchEvent(new Event(eventName))
    } catch (error) {
      alert(`图片保存失败：${error instanceof Error ? error.message : '未知错误'}`)
    } finally {
      setUploading(false)
      input.value = ''
    }
  }
  const removeBackground = async (key: string, setBackground: (value: string) => void, eventName: string) => {
    if (!confirm('确定要删除该背景吗？')) return
    try {
      await deleteFromIndexedDB('IMAGES', key)
      setBackground('')
      window.dispatchEvent(new Event(eventName))
    } catch (error) { alert('背景删除失败，原设置已保留') }
  }
  const handleDesktopUpload = (e: React.ChangeEvent<HTMLInputElement>) => uploadBackground(e, 'desktop_bg', setDesktopBg, setDesktopUploading, 'desktopBackgroundUpdate')
  const handleRemoveDesktop = () => removeBackground('desktop_bg', setDesktopBg, 'desktopBackgroundUpdate')
  const handleMusicUpload = (e: React.ChangeEvent<HTMLInputElement>) => uploadBackground(e, 'music_bg', setMusicBg, setMusicUploading, 'musicBackgroundUpdate')
  const handleRemoveMusic = () => removeBackground('music_bg', setMusicBg, 'musicBackgroundUpdate')
  const handleWechatUpload = (e: React.ChangeEvent<HTMLInputElement>) => uploadBackground(e, 'wechat_bg', setWechatBg, setWechatUploading, 'wechatBackgroundUpdate')
  const handleRemoveWechat = () => removeBackground('wechat_bg', setWechatBg, 'wechatBackgroundUpdate')
  const handleMemoUpload = (e: React.ChangeEvent<HTMLInputElement>) => uploadBackground(e, 'memo_bg', setMemoBg, setMemoUploading, 'memoBackgroundUpdate')
  const handleRemoveMemo = () => removeBackground('memo_bg', setMemoBg, 'memoBackgroundUpdate')
  const handleBubble1Upload = (e: React.ChangeEvent<HTMLInputElement>) => uploadBackground(e, 'desktop_bubble1_bg', setBubble1Bg, setBubble1Uploading, 'bubbleBackgroundUpdate')
  const handleRemoveBubble1 = () => removeBackground('desktop_bubble1_bg', setBubble1Bg, 'bubbleBackgroundUpdate')
  const handleBubble2Upload = (e: React.ChangeEvent<HTMLInputElement>) => uploadBackground(e, 'desktop_bubble2_bg', setBubble2Bg, setBubble2Uploading, 'bubbleBackgroundUpdate')
  const handleRemoveBubble2 = () => removeBackground('desktop_bubble2_bg', setBubble2Bg, 'bubbleBackgroundUpdate')

  return (
    <div className="h-screen flex flex-col bg-[#f5f5f5] relative overflow-hidden font-sans soft-page-enter">

      {/* 隐藏的文件输入 */}
      <input ref={desktopFileRef} type="file" accept="image/*" onChange={handleDesktopUpload} className="hidden" />
      <input ref={musicFileRef} type="file" accept="image/*" onChange={handleMusicUpload} className="hidden" />
      <input ref={wechatFileRef} type="file" accept="image/*" onChange={handleWechatUpload} className="hidden" />
      <input ref={memoFileRef} type="file" accept="image/*" onChange={handleMemoUpload} className="hidden" />
      <input ref={bubble1FileRef} type="file" accept="image/*" onChange={handleBubble1Upload} className="hidden" />
      <input ref={bubble2FileRef} type="file" accept="image/*" onChange={handleBubble2Upload} className="hidden" />

      {/* 顶部导航栏 */}
      <div className="relative z-10 px-6 py-5 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate(-1)}
            className="w-12 h-12 flex items-center justify-center rounded-full bg-white/40 backdrop-blur-md border border-white/50 text-slate-600 hover:bg-white/60 transition-all shadow-sm active:scale-95"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div>
            <h1 className="text-xl font-medium text-slate-800">背景设置</h1>
          </div>
        </div>
      </div>

      {/* 背景设置列表 */}
      <div className="flex-1 overflow-y-auto px-6 pb-24 z-0 scrollbar-hide space-y-5">

        {/* 全局背景 */}
        <div className="bg-white/40 backdrop-blur-md rounded-[32px] p-6 border border-white/50 shadow-sm">
          <h2 className="text-xs font-medium text-slate-400 uppercase tracking-widest mb-5">全局背景</h2>
          <div className="flex items-center gap-5">
            <div
              className="w-24 h-24 rounded-[24px] overflow-hidden border-4 border-white shadow-sm flex-shrink-0 flex items-center justify-center bg-slate-100"
              style={{
                backgroundImage: globalBg ? `url(${globalBg})` : 'none',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            >
              {!globalBg && <span className="text-xs text-slate-400">无背景</span>}
            </div>
            <div className="flex-1 grid grid-cols-2 gap-4">
              <button
                onClick={async () => {
                  const input = document.createElement('input')
                  input.type = 'file'
                  input.accept = 'image/*'
                  input.onchange = async (e) => {
                    const file = (e.target as HTMLInputElement).files?.[0]
                    if (file) {
                      try {
                        const dataUrl = await readImageUpload(file)
                        await saveUIIcon('global-background', dataUrl)
                        setGlobalBg(dataUrl)
                      } catch (error) { alert('背景保存失败，原设置已保留') }
                    }
                  }
                  input.click()
                }}
                className="py-3 bg-white/60 hover:bg-white/80 rounded-full text-xs font-medium text-slate-700 transition-all border border-white/60"
              >
                {globalBg ? '更换' : '上传'}
              </button>
              {globalBg && (
                <button
                  onClick={async () => {
                    if (confirm('确定要删除全局背景吗？')) {
                      await deleteUIIcon('global-background')
                      setGlobalBg('')
                      window.dispatchEvent(new Event('uiIconsChanged'))
                    }
                  }}
                  className="py-3 bg-red-50/50 hover:bg-red-50 rounded-full text-xs font-medium text-red-600 transition-all border border-red-100/50"
                >
                  删除
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 桌面背景 */}
        <div className="bg-white/40 backdrop-blur-md rounded-[32px] p-6 border border-white/50 shadow-sm">
          <h2 className="text-xs font-medium text-slate-400 uppercase tracking-widest mb-5">桌面背景</h2>
          <div className="flex items-center gap-5">
            <div
              className="w-24 h-24 rounded-[24px] overflow-hidden border-4 border-white shadow-sm flex-shrink-0 flex items-center justify-center bg-slate-100"
              style={{
                backgroundImage: desktopBg ? `url(${desktopBg})` : 'none',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            >
              {!desktopBg && <span className="text-xs text-slate-400">无背景</span>}
            </div>
            <div className="flex-1 grid grid-cols-2 gap-4">
              <button
                onClick={() => desktopFileRef.current?.click()}
                disabled={desktopUploading}
                className="py-3 bg-white/60 hover:bg-white/80 rounded-full text-xs font-medium text-slate-700 transition-all border border-white/60"
              >
                {desktopUploading ? '上传中...' : desktopBg ? '更换' : '上传'}
              </button>
              {desktopBg && (
                <button
                  onClick={handleRemoveDesktop}
                  className="py-3 bg-red-50/50 hover:bg-red-50 rounded-full text-xs font-medium text-red-600 transition-all border border-red-100/50"
                >
                  删除
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 微信背景 */}
        <div className="bg-white/40 backdrop-blur-md rounded-[32px] p-6 border border-white/50 shadow-sm">
          <h2 className="text-xs font-medium text-slate-400 uppercase tracking-widest mb-5">微信背景</h2>
          <div className="flex items-center gap-5">
            <div
              className="w-24 h-24 rounded-[24px] overflow-hidden border-4 border-white shadow-sm flex-shrink-0 flex items-center justify-center bg-slate-100"
              style={{
                backgroundImage: wechatBg ? `url(${wechatBg})` : 'none',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            >
              {!wechatBg && <span className="text-xs text-slate-400">无背景</span>}
            </div>
            <div className="flex-1 grid grid-cols-2 gap-4">
              <button
                onClick={() => wechatFileRef.current?.click()}
                disabled={wechatUploading}
                className="py-3 bg-white/60 hover:bg-white/80 rounded-full text-xs font-medium text-slate-700 transition-all border border-white/60"
              >
                {wechatUploading ? '上传中...' : wechatBg ? '更换' : '上传'}
              </button>
              {wechatBg && (
                <button
                  onClick={handleRemoveWechat}
                  className="py-3 bg-red-50/50 hover:bg-red-50 rounded-full text-xs font-medium text-red-600 transition-all border border-red-100/50"
                >
                  删除
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 音乐背景 */}
        <div className="bg-white/40 backdrop-blur-md rounded-[32px] p-6 border border-white/50 shadow-sm">
          <h2 className="text-xs font-medium text-slate-400 uppercase tracking-widest mb-5">音乐背景</h2>
          <div className="flex items-center gap-5">
            <div
              className="w-24 h-24 rounded-[24px] overflow-hidden border-4 border-white shadow-sm flex-shrink-0 flex items-center justify-center bg-slate-100"
              style={{
                backgroundImage: musicBg ? `url(${musicBg})` : 'none',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            >
              {!musicBg && <span className="text-xs text-slate-400">无背景</span>}
            </div>
            <div className="flex-1 grid grid-cols-2 gap-4">
              <button
                onClick={() => musicFileRef.current?.click()}
                disabled={musicUploading}
                className="py-3 bg-white/60 hover:bg-white/80 rounded-full text-xs font-medium text-slate-700 transition-all border border-white/60"
              >
                {musicUploading ? '上传中...' : musicBg ? '更换' : '上传'}
              </button>
              {musicBg && (
                <button
                  onClick={handleRemoveMusic}
                  className="py-3 bg-red-50/50 hover:bg-red-50 rounded-full text-xs font-medium text-red-600 transition-all border border-red-100/50"
                >
                  删除
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 备忘录背景 */}
        <div className="bg-white/40 backdrop-blur-md rounded-[32px] p-6 border border-white/50 shadow-sm">
          <h2 className="text-xs font-medium text-slate-400 uppercase tracking-widest mb-5">备忘录背景</h2>
          <div className="flex items-center gap-5">
            <div
              className="w-24 h-24 rounded-[24px] overflow-hidden border-4 border-white shadow-sm flex-shrink-0 flex items-center justify-center bg-slate-100"
              style={{
                backgroundImage: memoBg ? `url(${memoBg})` : 'none',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            >
              {!memoBg && <span className="text-xs text-slate-400">无背景</span>}
            </div>
            <div className="flex-1 grid grid-cols-2 gap-4">
              <button
                onClick={() => memoFileRef.current?.click()}
                disabled={memoUploading}
                className="py-3 bg-white/60 hover:bg-white/80 rounded-full text-xs font-medium text-slate-700 transition-all border border-white/60"
              >
                {memoUploading ? '上传中...' : memoBg ? '更换' : '上传'}
              </button>
              {memoBg && (
                <button
                  onClick={handleRemoveMemo}
                  className="py-3 bg-red-50/50 hover:bg-red-50 rounded-full text-xs font-medium text-red-600 transition-all border border-red-100/50"
                >
                  删除
                </button>
              )}
            </div>
          </div>
        </div>

      </div>
    </div>
  )
}

export default BackgroundCustomizer
