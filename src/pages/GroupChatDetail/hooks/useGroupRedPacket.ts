import { getStoredUserProfileJSON } from '../../../utils/userProfileStorage'
/**
 * 群聊红包处理Hook
 * 处理红包打开、领取、转账接收/退还等
 */

import { useState, useCallback } from 'react'
import { groupChatManager, type GroupMessage } from '../../../utils/groupChatManager'
import { claimGroupPacket, settleTransfer } from '../../../utils/walletMessages'
import { getUserInfo } from '../../../utils/userUtils'

// 获取成员头像
const getMemberAvatar = (userId: string): string => {
  if (userId === 'user') {
    try {
      const userInfo = JSON.parse(getStoredUserProfileJSON() || '{}')
      return userInfo.avatar || ''
    } catch (e) {
      return ''
    }
  }
  return ''
}

export const useGroupRedPacket = (
  groupId: string | undefined,
  setMessages: React.Dispatch<React.SetStateAction<GroupMessage[]>>,
  scrollToBottom: () => void
) => {
  // 红包弹窗状态
  const [openRedPacketId, setOpenRedPacketId] = useState<string | number | null>(null)
  const [showRedPacketDetail, setShowRedPacketDetail] = useState(false)
  const [detailRedPacketId, setDetailRedPacketId] = useState<string | null>(null)

  // 打开红包（抢红包）- 显示拆红包弹窗
  const handleOpenRedPacket = useCallback((messageId: string | number) => {
    if (!groupId) return
    
    const messages = groupChatManager.getMessages(groupId)
    const redPacketMsg = messages.find(m => m.id === messageId.toString() || m.id === `msg_${messageId}`)
    
    if (!redPacketMsg || !redPacketMsg.redPacket) return
    
    // 检查是否已领取
    const hasReceived = redPacketMsg.redPacket.received.some(r => r.userId === 'user')
    
    if (hasReceived) {
      // 已领取，显示详情页
      setDetailRedPacketId(redPacketMsg.id)
      setShowRedPacketDetail(true)
      return
    }

    // 检查是否已抢完
    if (redPacketMsg.redPacket.remainingCount <= 0 || redPacketMsg.redPacket.remaining <= 0) {
      // 已抢完，显示详情页
      setDetailRedPacketId(redPacketMsg.id)
      setShowRedPacketDetail(true)
      return
    }

    // 打开拆红包弹窗
    setOpenRedPacketId(messageId)
  }, [groupId])

  const handleConfirmOpenRedPacket = useCallback(async () => {
    if (!groupId || !openRedPacketId) return
    const id = String(openRedPacketId)
    const target = groupChatManager.getMessages(groupId).find(m => m.id === id || m.id === `msg_${id}`)
    if (!target) return
    try {
      const user = getUserInfo()
      const messages = await claimGroupPacket(groupId, target.id, { id: 'user', name: user.nickname || user.realName || '用户', avatar: getMemberAvatar('user') })
      setMessages(messages)
      setOpenRedPacketId(null)
      setDetailRedPacketId(target.id)
      setShowRedPacketDetail(true)
    } catch (error) { alert(`领取失败：${error instanceof Error ? error.message : '请重试'}`) }
  }, [groupId, openRedPacketId, setMessages])

  const settle = useCallback(async (messageId: string | number, action: 'receive' | 'reject') => {
    if (!groupId) return
    const id = String(messageId)
    const target = groupChatManager.getMessages(groupId).find(m => m.id === id || m.id === `msg_${id}`)
    if (!target) return
    try {
      const user = getUserInfo()
      setMessages(await settleTransfer({ kind: 'group', chatId: groupId }, target.id, action, { id: 'user', name: user.nickname || user.realName || '用户' }, target.userName))
    } catch (error) { alert(`操作失败：${error instanceof Error ? error.message : '请重试'}`) }
  }, [groupId, setMessages])
  const handleReceiveTransfer = useCallback((id: string | number) => settle(id, 'receive'), [settle])
  const handleRejectTransfer = useCallback((id: string | number) => settle(id, 'reject'), [settle])

  // 关闭红包弹窗
  const closeRedPacketModal = useCallback(() => {
    setOpenRedPacketId(null)
  }, [])

  // 关闭红包详情
  const closeRedPacketDetail = useCallback(() => {
    setShowRedPacketDetail(false)
    setDetailRedPacketId(null)
  }, [])

  return {
    // 状态
    openRedPacketId,
    showRedPacketDetail,
    detailRedPacketId,
    
    // 操作
    handleOpenRedPacket,
    handleConfirmOpenRedPacket,
    handleReceiveTransfer,
    handleRejectTransfer,
    closeRedPacketModal,
    closeRedPacketDetail
  }
}
