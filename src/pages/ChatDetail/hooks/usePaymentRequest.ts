import { sendPrivatePaymentRequest } from '../../../utils/walletMessages'
import { nextMessageId } from '../../../utils/messageId'
import { useState, useCallback, useEffect } from 'react'
import { Message } from '../../../types/chat'
import { saveMessages } from '../../../utils/simpleMessageManager'
import { getIntimatePayRelationsAsync } from '../../../utils/walletUtils'
import { getUserInfo } from '../../../utils/userUtils'

/**
 * 代付功能 Hook
 */
export const usePaymentRequest = (
  chatId: string,
  characterId: string,
  characterName: string,
  setMessages: (fn: (prev: Message[]) => Message[]) => void
) => {
  const [showPaymentRequestSender, setShowPaymentRequestSender] = useState(false)

  const [hasIntimatePay, setHasIntimatePay] = useState(false)
  useEffect(() => {
    let active = true
    getIntimatePayRelationsAsync().then(relations => {
      if (active) setHasIntimatePay(relations.some(r => r.characterId === characterId && r.type === 'character_to_user' && r.usedAmount < r.monthlyLimit))
    }).catch(() => {})
    return () => { active = false }
  }, [characterId, showPaymentRequestSender])

  const sendPaymentRequest = useCallback(async (itemName: string, amount: number, note: string, paymentMethod: 'ai' | 'self' | 'intimate') => {
    try {
      const userInfo = getUserInfo(), userName = userInfo.nickname || userInfo.realName || '用户'
      const relation = paymentMethod === 'intimate' ? (await getIntimatePayRelationsAsync()).find(r => r.characterId === characterId && r.type === 'character_to_user') : undefined
      const message: Message = {
        id: nextMessageId(), type: 'sent', content: `[代付] ${itemName} ¥${amount.toFixed(2)}`,
        aiReadableContent: `[用户发起代付请求] 商品：${itemName}，金额：¥${amount.toFixed(2)}，支付方式：${paymentMethod}，状态：${paymentMethod === 'ai' ? '待确认' : '已支付'}`,
        time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }), timestamp: Date.now(), messageType: 'paymentRequest',
        paymentRequest: { itemName, amount, note, paymentMethod, status: paymentMethod === 'ai' ? 'pending' : 'paid', requesterId: 'user', requesterName: userName, payerId: paymentMethod === 'ai' ? characterId : undefined, payerName: paymentMethod === 'ai' || paymentMethod === 'intimate' ? characterName : undefined }
      }
      const messages = await sendPrivatePaymentRequest(chatId, message, relation?.characterName)
      setMessages(() => messages)
      setShowPaymentRequestSender(false)
      return true
    } catch (error) { alert(`支付失败：${error instanceof Error ? error.message : '请重试'}`); return false }
  }, [chatId, characterId, characterName, setMessages])

  /**
   * AI 同意代付
   */
  const acceptPayment = useCallback((messageId: number) => {
    setMessages(prev => {
      const updated = prev.map(msg => {
        if (msg.id === messageId && msg.paymentRequest) {
          return {
            ...msg,
            paymentRequest: {
              ...msg.paymentRequest,
              status: 'paid' as const
            }
          }
        }
        return msg
      })

      // 找到对应的代付消息
      const paymentMsg = updated.find(m => m.id === messageId)
      if (paymentMsg?.paymentRequest) {
        // 判断是谁发起的代付请求
        const isUserRequest = paymentMsg.type === 'sent' // 用户发起的请求
        
        // 添加系统消息
        const systemMsg: Message = {
          id: Date.now(),
          type: 'system',
          content: isUserRequest
            ? `${characterName} 已代付 ${paymentMsg.paymentRequest.itemName} ¥${paymentMsg.paymentRequest.amount.toFixed(2)}`
            : `你已代付 ${paymentMsg.paymentRequest.itemName} ¥${paymentMsg.paymentRequest.amount.toFixed(2)}`,
          aiReadableContent: isUserRequest
            ? `【系统提示】你同意了代付请求，已为对方支付 ${paymentMsg.paymentRequest.itemName}，金额 ¥${paymentMsg.paymentRequest.amount.toFixed(2)}。你可以对此做出反应，比如说"已经帮你付了"或调侃对方。`
            : `【系统提示】对方同意了你的代付请求，已为你支付 ${paymentMsg.paymentRequest.itemName}，金额 ¥${paymentMsg.paymentRequest.amount.toFixed(2)}。你可以表示感谢。`,
          time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
          timestamp: Date.now(),
          messageType: 'system'
        }
        updated.push(systemMsg)

        console.log(`✅ [代付] ${isUserRequest ? 'AI同意用户的代付' : '用户同意AI的代付'} ¥${paymentMsg.paymentRequest.amount}`)
      }

      // 保存到 IndexedDB
      saveMessages(chatId, updated)
      return updated
    })
  }, [chatId, characterName, setMessages])

  /**
   * AI 拒绝代付
   */
  const rejectPayment = useCallback((messageId: number) => {
    setMessages(prev => {
      const updated = prev.map(msg => {
        if (msg.id === messageId && msg.paymentRequest) {
          return {
            ...msg,
            paymentRequest: {
              ...msg.paymentRequest,
              status: 'rejected' as const
            }
          }
        }
        return msg
      })

      // 找到对应的代付消息
      const paymentMsg = updated.find(m => m.id === messageId)
      if (paymentMsg?.paymentRequest) {
        // 判断是谁发起的代付请求
        const isUserRequest = paymentMsg.type === 'sent' // 用户发起的请求
        
        // 添加系统消息
        const systemMsg: Message = {
          id: Date.now(),
          type: 'system',
          content: isUserRequest 
            ? `${characterName} 拒绝了代付请求`
            : '你拒绝了代付请求',
          aiReadableContent: isUserRequest
            ? `【系统提示】你拒绝了对方的代付请求（${paymentMsg.paymentRequest.itemName} ¥${paymentMsg.paymentRequest.amount.toFixed(2)}）。你可以解释原因或开玩笑。`
            : `【系统提示】对方拒绝了你的代付请求（${paymentMsg.paymentRequest.itemName} ¥${paymentMsg.paymentRequest.amount.toFixed(2)}）。`,
          time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
          timestamp: Date.now(),
          messageType: 'system'
        }
        updated.push(systemMsg)

        console.log(`❌ [代付] ${isUserRequest ? 'AI拒绝用户的代付' : '用户拒绝AI的代付'}`)
      }

      // 保存到 IndexedDB
      saveMessages(chatId, updated)
      return updated
    })
  }, [chatId, characterName, setMessages])

  /**
   * AI 同意购物车代付
   */
  const acceptCartPayment = useCallback((messageId: number) => {
    setMessages(prev => {
      const updated = prev.map(msg => {
        if (msg.id === messageId && msg.cartPaymentRequest) {
          return {
            ...msg,
            cartPaymentRequest: {
              ...msg.cartPaymentRequest,
              status: 'paid' as const,
              payerName: characterName
            }
          }
        }
        return msg
      })

      // 找到对应的代付消息
      const paymentMsg = updated.find(m => m.id === messageId)
      if (paymentMsg?.cartPaymentRequest) {
        const isUserRequest = paymentMsg.type === 'sent'
        
        // 添加系统消息
        const systemMsg: Message = {
          id: Date.now(),
          type: 'system',
          content: isUserRequest
            ? `${characterName} 已代付购物车 ￥${paymentMsg.cartPaymentRequest.totalAmount.toFixed(2)}`
            : `你已代付购物车 ￥${paymentMsg.cartPaymentRequest.totalAmount.toFixed(2)}`,
          aiReadableContent: isUserRequest
            ? `【系统提示】你同意了购物车代付请求，已为对方支付 ${paymentMsg.cartPaymentRequest.items.length}件商品，金额 ￥${paymentMsg.cartPaymentRequest.totalAmount.toFixed(2)}。你可以对此做出反应。`
            : `【系统提示】对方同意了你的购物车代付请求，已为你支付 ${paymentMsg.cartPaymentRequest.items.length}件商品，金额 ￥${paymentMsg.cartPaymentRequest.totalAmount.toFixed(2)}。你可以表示感谢。`,
          time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
          timestamp: Date.now(),
          messageType: 'system'
        }
        updated.push(systemMsg)

        console.log(`✅ [购物车代付] ${isUserRequest ? 'AI同意用户的代付' : '用户同意AI的代付'} ￥${paymentMsg.cartPaymentRequest.totalAmount}`)
      }

      // 保存到 IndexedDB
      saveMessages(chatId, updated)
      return updated
    })
  }, [chatId, characterName, setMessages])

  /**
   * AI 拒绝购物车代付
   */
  const rejectCartPayment = useCallback((messageId: number) => {
    setMessages(prev => {
      const updated = prev.map(msg => {
        if (msg.id === messageId && msg.cartPaymentRequest) {
          return {
            ...msg,
            cartPaymentRequest: {
              ...msg.cartPaymentRequest,
              status: 'rejected' as const
            }
          }
        }
        return msg
      })

      // 找到对应的代付消息
      const paymentMsg = updated.find(m => m.id === messageId)
      if (paymentMsg?.cartPaymentRequest) {
        const isUserRequest = paymentMsg.type === 'sent'
        
        // 添加系统消息
        const systemMsg: Message = {
          id: Date.now(),
          type: 'system',
          content: isUserRequest
            ? `${characterName} 拒绝了购物车代付请求`
            : `你拒绝了购物车代付请求`,
          aiReadableContent: isUserRequest
            ? `【系统提示】你拒绝了对方的购物车代付请求（金额 ￥${paymentMsg.cartPaymentRequest.totalAmount.toFixed(2)}）。你可以解释原因或表达歉意。`
            : `【系统提示】对方拒绝了你的购物车代付请求（金额 ￥${paymentMsg.cartPaymentRequest.totalAmount.toFixed(2)}）。你可以表示理解。`,
          time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
          timestamp: Date.now(),
          messageType: 'system'
        }
        updated.push(systemMsg)

        console.log(`❌ [购物车代付] ${isUserRequest ? 'AI拒绝用户的代付' : '用户拒绝AI的代付'} ￥${paymentMsg.cartPaymentRequest.totalAmount}`)
      }

      // 保存到 IndexedDB
      saveMessages(chatId, updated)
      return updated
    })
  }, [chatId, characterName, setMessages])

  return {
    showPaymentRequestSender,
    setShowPaymentRequestSender,
    hasIntimatePay,
    sendPaymentRequest,
    acceptPayment,
    rejectPayment,
    acceptCartPayment,
    rejectCartPayment
  }
}
