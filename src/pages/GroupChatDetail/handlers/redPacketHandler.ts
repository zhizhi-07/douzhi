import { claimGroupPacket } from '../../../utils/walletMessages'
/**
 * 红包指令处理器
 * 拆分自GroupChatDetail.tsx，保持代码整洁
 */

import { flushSync } from 'react-dom'
import type { GroupMessage } from '../../../utils/groupChatManager'

interface RedPacketHandlerContext {
  id: string
  member: { id: string; name: string }
  currentMessages: GroupMessage[]
  groupChatManager: any
  setMessages: (messages: GroupMessage[]) => void
  getMemberAvatar: (userId: string) => string
}

/**
 * 处理AI领取红包指令
 */
export async function handleRedPacketClaim(
  content: string,
  context: RedPacketHandlerContext
): Promise<{ newContent: string; hasCommand: boolean }> {
  const { id, member, currentMessages, setMessages, getMemberAvatar } = context
  
  if (!content.includes('[领取红包]')) {
    return { newContent: content, hasCommand: false }
  }
  
  console.log(`🧧 [AI指令] ${member.name} 领取红包`)
  
  // 查找可领取的红包（用户发的，还有剩余，且该成员未领取过）
  const availableRedPacket = currentMessages.find(msg => 
    (msg as any).messageType === 'redPacket' &&
    (msg as any).redPacket?.remainingCount > 0 &&
    msg.userId === 'user' &&
    !(msg as any).redPacket?.received?.some((r: any) => r.userId === member.id)
  )
  
  if (availableRedPacket) {
    const updatedMessages = await claimGroupPacket(id, availableRedPacket.id, { id: member.id, name: member.name, avatar: getMemberAvatar(member.id) })
    currentMessages.splice(0, currentMessages.length, ...updatedMessages)
    flushSync(() => setMessages([...currentMessages]))
  }
  
  // 从内容中移除指令部分
  const newContent = content.replace(/\[领取红包\]/, '').trim()
  return { newContent, hasCommand: true }
}
