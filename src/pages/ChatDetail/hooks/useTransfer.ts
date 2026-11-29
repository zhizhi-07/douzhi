import { useState, useCallback } from 'react'
import type { Message } from '../../../types/chat'
import { addNotificationToChat } from '../../../utils/messageUtils'
import { getIntimatePayRelationsAsync } from '../../../utils/walletUtils'
import { blacklistManager } from '../../../utils/blacklistManager'
import { getUserInfo } from '../../../utils/userUtils'
import { sendMoneyMessage, settleTransfer } from '../../../utils/walletMessages'
import { nextMessageId } from '../../../utils/messageId'
import { getAccountChatKey } from '../../../utils/simpleMessageManager'

export const useTransfer = (setMessages: (fn: (prev: Message[]) => Message[]) => void, characterName: string, chatId: string) => {
  const [showTransferSender, setShowTransferSender] = useState(false)
  const handleSendTransfer = useCallback(async (amount: number, message: string, useIntimatePay?: boolean, intimatePayCharacterName?: string) => {
    try {
      if (useIntimatePay && !intimatePayCharacterName) throw new Error('请选择亲密付')
      const transferMsg: Message = {
        id: nextMessageId(), type: 'sent', content: useIntimatePay ? `[使用${intimatePayCharacterName}的亲密付转账¥${amount.toFixed(2)}]` : '',
        time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }), timestamp: Date.now(),
        messageType: 'transfer', blockedByReceiver: blacklistManager.isBlockedByMe(characterName, 'user'),
        transfer: { amount, message, status: 'pending', paidByIntimatePay: useIntimatePay, intimatePayCharacterName }
      }
      await sendMoneyMessage({ kind: 'private', chatId }, transferMsg, useIntimatePay ? intimatePayCharacterName : undefined)
      setShowTransferSender(false)
      if (useIntimatePay) {
        try {
        const relation = (await getIntimatePayRelationsAsync()).find(r => r.characterName === intimatePayCharacterName && r.type === 'character_to_user')
        if (relation) addNotificationToChat(relation.characterId, `💳 ${intimatePayCharacterName} 的亲密付被使用了\n给 ${characterName} 转账 ¥${amount.toFixed(2)}`)
        } catch (error) { console.warn('转账已保存，但亲密付附加通知失败:', error) }
      }
      return true
    } catch (error) { alert(`转账失败：${error instanceof Error ? error.message : '保存失败，请重试'}`); return false }
  }, [characterName, chatId])
  const settle = useCallback(async (messageId: number, action: 'receive' | 'reject') => {
    const key = getAccountChatKey(chatId)
    try {
      const user = getUserInfo()
      const messages = await settleTransfer({ kind: 'private', chatId }, messageId, action, { id: 'user', name: user.nickname || user.realName || '用户' }, characterName)
      if (getAccountChatKey(chatId) === key) setMessages(() => messages)
    } catch (error) { alert(`操作失败：${error instanceof Error ? error.message : '保存失败，请重试'}`) }
  }, [chatId, characterName, setMessages])
  const handleReceiveTransfer = useCallback((id: number) => settle(id, 'receive'), [settle])
  const handleRejectTransfer = useCallback((id: number) => settle(id, 'reject'), [settle])
  return { showTransferSender, setShowTransferSender, handleSendTransfer, handleReceiveTransfer, handleRejectTransfer }
}
