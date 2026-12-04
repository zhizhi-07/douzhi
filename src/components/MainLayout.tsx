import { Outlet } from 'react-router-dom'
import { useState, useEffect } from 'react'
import WechatTabBar from './WechatTabBar'
import { getAllUIIcons } from '../utils/iconStorage'
import { getImage } from '../utils/unifiedStorage'

const MainLayout = () => {
    const [wechatBg, setWechatBg] = useState(() => {
        const preloaded = sessionStorage.getItem('__preloaded_backgrounds__')
        if (preloaded) {
            try {
                const backgrounds = JSON.parse(preloaded)
                return backgrounds.wechat_bg || ''
            } catch { return '' }
        }
        return ''
    })
    const [customIcons, setCustomIcons] = useState<Record<string, string>>({})

    // 加载自定义图标
    useEffect(() => {
        const loadCustomIcons = async () => {
            try {
                let icons = await getAllUIIcons()
                if (Object.keys(icons).length === 0) {
                    const saved = localStorage.getItem('ui_custom_icons')
                    if (saved) {
                        icons = JSON.parse(saved)
                    }
                }
                setCustomIcons(icons)

                setWechatBg(icons['global-background'] || await getImage('wechat_bg') || '')
            } catch (error) {
                console.error('加载自定义图标失败:', error)
            }
        }

        loadCustomIcons()

        const handleIconsChange = () => {
            loadCustomIcons()
        }
        window.addEventListener('uiIconsChanged', handleIconsChange)
        window.addEventListener('wechatBackgroundUpdate', handleIconsChange)

        return () => {
            window.removeEventListener('uiIconsChanged', handleIconsChange)
            window.removeEventListener('wechatBackgroundUpdate', handleIconsChange)
        }
    }, [])

    return (
        <div
            className="h-screen flex flex-col font-serif bg-[#EDEDED] page-fade-in"
            data-main-layout
            style={wechatBg ? {
                backgroundImage: `url(${wechatBg})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundAttachment: 'fixed', // 保持背景固定
            } : {}}
        >
            {/* 页面内容 - 继承背景避免闪烁 */}
            <div className="flex-1 flex flex-col overflow-hidden">
                <Outlet context={{ customIcons, wechatBg }} />
            </div>

            {/* 底部导航栏 */}
            <WechatTabBar customIcons={customIcons} />
        </div>
    )
}

export default MainLayout
