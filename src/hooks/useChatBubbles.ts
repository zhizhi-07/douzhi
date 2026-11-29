/**
 * 聊天气泡样式管理 Hook
 * 使用IndexedDB存储，解决localStorage空间不足问题
 */

import { useState, useEffect } from 'react'

import { readBubbleValues } from '../utils/bubbleStyleStorage'

export const useChatBubbles = (chatId: string | undefined) => {
  const [userBubbleCSS, setUserBubbleCSS] = useState('')
  const [aiBubbleCSS, setAiBubbleCSS] = useState('')
  const [cssLoaded, setCssLoaded] = useState(false)
  
  useEffect(() => {
    let generation = 0
    let active = true
    const load = async () => {
      const version = ++generation
      setCssLoaded(false)
      if (!chatId) { setUserBubbleCSS(''); setAiBubbleCSS(''); setCssLoaded(true); return }
      try {
        const values = await readBubbleValues([`user_bubble_css_${chatId}`, `ai_bubble_css_${chatId}`])
        if (!active || version !== generation) return
        setUserBubbleCSS(values[`user_bubble_css_${chatId}`]); setAiBubbleCSS(values[`ai_bubble_css_${chatId}`])
      } catch (error) {
        if (active && version === generation) { setUserBubbleCSS(''); setAiBubbleCSS(''); console.error('气泡样式加载失败:', error) }
      } finally { if (active && version === generation) setCssLoaded(true) }
    }
    setUserBubbleCSS(''); setAiBubbleCSS('')
    void load()
    const refresh = () => { void load() }
    window.addEventListener('bubbleStyleUpdate', refresh)
    return () => { active = false; generation++; window.removeEventListener('bubbleStyleUpdate', refresh) }
  }, [chatId])

  // 应用CSS到页面
  useEffect(() => {
    const styleId = 'chat-bubble-style'
    let styleElement = document.getElementById(styleId) as HTMLStyleElement
    
    if (!styleElement) {
      styleElement = document.createElement('style')
      styleElement.id = styleId
      document.head.appendChild(styleElement)
    }
    
    const fullCSS = userBubbleCSS + '\n' + aiBubbleCSS
    styleElement.textContent = fullCSS
    
    console.log('💅 [气泡CSS应用]', {
      长度: fullCSS.length,
      预览: fullCSS.substring(0, 200)
    })
    
    return () => {
      if (styleElement?.textContent === fullCSS) styleElement.remove()
    }
  }, [userBubbleCSS, aiBubbleCSS])
  
  return {
    userBubbleCSS,
    aiBubbleCSS,
    cssLoaded
  }
}
