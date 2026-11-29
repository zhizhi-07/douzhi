import type { Message } from '../types/chat'
import type { GroupMessage } from './groupChatManager'
import { groupChatManager } from './groupChatManager'
import { getAccountChatKey, ensureMessagesLoaded, acceptCommittedMessages } from './simpleMessageManager'
import { cents, walletAtomic, recordMoney, deductAllowance } from './walletLedger'
import { nextMessageId } from './messageId'

export type MoneyChat = { kind: 'private' | 'group'; chatId: string }
export type MoneyActor = { id: string; name: string; avatar?: string }
async function prepare(chat: MoneyChat): Promise<string> {
  if (chat.kind === 'group') {
    await groupChatManager.loadMessagesAsync(chat.chatId)
    await groupChatManager.flushMessages(chat.chatId)
    return 'group_' + chat.chatId
  }
  const key = getAccountChatKey(chat.chatId)
  await ensureMessagesLoaded(chat.chatId)
  return key
}
function publish(chat: MoneyChat, key: string, messages: any[]) {
  if (chat.kind === 'group') groupChatManager.acceptCommittedMessages(chat.chatId, messages)
  else acceptCommittedMessages(chat.chatId, key, messages)
}
function systemMessage(chat: MoneyChat, content: string): any {
  const id = nextMessageId(), timestamp = Date.now()
  const common = { content, aiReadableContent: content, time: new Date(timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }), timestamp, type: 'system', messageType: 'system' }
  return chat.kind === 'group' ? { ...common, id: `msg_${id}`, groupId: chat.chatId, userId: 'system', userName: '系统', userAvatar: '' } : { ...common, id }
}
export async function sendMoneyMessage(chat: MoneyChat, message: Message | GroupMessage, payName?: string): Promise<any[]> {
  const key = await prepare(chat)
  const saved = await walletAtomic((ledger, messages, relations) => {
    if (messages.some(m => m.id === message.id)) return messages
    const transfer = (message as any).transfer, packet = (message as any).redPacket
    const amount = transfer?.amount ?? packet?.totalAmount
    const total = cents(amount)
    const senderIsUser = chat.kind === 'group' ? (message as GroupMessage).userId === 'user' : message.type === 'sent'
    if (!senderIsUser || (!transfer && !packet)) throw new Error('发送方向或消息类型错误')
    if (packet && (!Number.isSafeInteger(packet.count) || packet.count < 1 || packet.count > total)) throw new Error('红包至少每份一分钱')
    if (payName) {
      const relation = deductAllowance(relations, payName, amount)
      transfer.paidByIntimatePay = true
      transfer.intimatePayRelationId = relation.id
      transfer.intimatePayCharacterName = payName
      ledger.transactions.unshift({ id: `send:${key}:${message.id}`, type: 'intimate_pay', amount: amount.toFixed(2), description: '亲密付转账（不扣零钱）', characterName: payName, timestamp: Date.now() })
    } else {
      recordMoney(ledger, -amount, { id: `send:${key}:${message.id}`, type: transfer ? 'transfer_send' : 'red_envelope_send', amount: '', description: transfer ? `转账 - ${transfer.message || ''}` : `发出红包 - ${packet.blessing || ''}`, characterName: transfer?.toUserName })
    }
    messages.push(structuredClone(message))
    return messages
  }, key)
  publish(chat, key, saved)
  return saved
}
export async function settleTransfer(chat: MoneyChat, messageId: string | number, action: 'receive' | 'reject', actor: MoneyActor, peerName = '对方'): Promise<any[]> {
  const key = await prepare(chat)
  const saved = await walletAtomic((ledger, messages, relations) => {
    const message = messages.find(m => String(m.id) === String(messageId))
    if (!message || message.messageType !== 'transfer' || message.isRecalled) throw new Error('转账不存在或已撤回')
    const transfer = message.transfer
    if (!transfer || transfer.status !== 'pending') return messages
    const fromUser = chat.kind === 'group' ? message.userId === 'user' : message.type === 'sent'
    const recipient = chat.kind === 'group' ? transfer.toUserId : (fromUser ? 'peer' : message.type === 'received' ? 'user' : '')
    if (recipient !== actor.id) throw new Error('这不是发给你的转账')
    const amount = transfer.amount; cents(amount)
    const id = `settle:${key}:${message.id}`
    ledger.settlements ??= {}
    const previous = ledger.settlements[id]
    if (previous) {
      transfer.status = previous === 'receive' ? 'received' : chat.kind === 'group' ? 'refunded' : 'expired'
      return messages
    }
    // Ledger ID also prevents re-credit if an imported/stale message resets status to pending.
    // Old group builds never debited outgoing transfers; do not manufacture refunds for those messages.
    const wasDebited = chat.kind === 'private' || ledger.transactions.some(t => t.id === `send:${key}:${message.id}` && t.type === 'transfer_send')
    const walletCredit = (action === 'receive' && actor.id === 'user') || (action === 'reject' && fromUser && wasDebited)
    if (walletCredit) {
      if (action === 'reject' && transfer.paidByIntimatePay) {
        const relation = relations.find(r => r.id === transfer.intimatePayRelationId || (!transfer.intimatePayRelationId && r.characterName === transfer.intimatePayCharacterName && r.type === 'character_to_user'))
        if (!relation) throw new Error('亲密付关系不存在，暂无法退回额度')
        if (!ledger.transactions.some(t => t.id === id)) {
          if (relation.lastResetMonth === new Date().toISOString().slice(0, 7)) relation.usedAmount = Math.max(0, Math.round((relation.usedAmount - amount) * 100) / 100)
          ledger.transactions.unshift({ id, type: 'intimate_pay', amount: amount.toFixed(2), description: '亲密付转账退回额度（非零钱收入）', timestamp: Date.now() })
        }
      } else recordMoney(ledger, amount, { id, type: 'transfer_receive', amount: '', description: action === 'receive' ? `收到转账 - ${transfer.message || ''}` : '转账退还', characterName: peerName })
    }
    ledger.settlements[id] = action
    transfer.status = action === 'receive' ? 'received' : chat.kind === 'group' ? 'refunded' : 'expired'
    message.aiReadableContent = `[${actor.name}${action === 'receive' ? '领取' : '退还'}了转账¥${amount.toFixed(2)}]`
    messages.push(systemMessage(chat, action === 'receive' ? `${actor.name}已收款 ¥${amount.toFixed(2)}${actor.id === 'user' ? '，已存入余额' : ''}` : `${actor.name}已退还 ¥${amount.toFixed(2)}`))
    return messages
  }, key)
  publish(chat, key, saved)
  return saved
}
export async function claimGroupPacket(groupId: string, messageId: string | number, actor: MoneyActor): Promise<any[]> {
  const chat: MoneyChat = { kind: 'group', chatId: groupId }, key = await prepare(chat)
  const saved = await walletAtomic((ledger, messages) => {
    const message = messages.find(m => String(m.id) === String(messageId))
    if (!message || message.messageType !== 'redPacket' || message.isRecalled) throw new Error('红包不存在或已撤回')
    const packet = message.redPacket
    if (!packet || !Array.isArray(packet.received)) throw new Error('红包格式错误')
    ledger.packetClaims ??= {}
    const prefix = `packet:${key}:${message.id}:`
    // Restore committed receipts when a stale backup reintroduces an older packet snapshot.
    for (const [id, receipt] of Object.entries(ledger.packetClaims)) if (id.startsWith(prefix) && !packet.received.some((r: any) => r.userId === receipt.userId)) packet.received.push(receipt)
    const total = cents(packet.totalAmount)
    packet.remainingCount = packet.count - packet.received.length
    packet.remaining = (total - packet.received.reduce((sum: number, r: any) => sum + cents(r.amount), 0)) / 100
    if (packet.received.some((r: any) => r.userId === actor.id) || packet.remainingCount <= 0) return messages
    const remaining = cents(packet.remaining), count = packet.remainingCount
    if (!Number.isSafeInteger(count) || count < 1 || count > remaining) throw new Error('红包余量不合法')
    // Reserve one cent for each other recipient, including when Math.random() is zero or one.
    const max = Math.min(remaining - count + 1, Math.floor(2 * remaining / count))
    const value = count === 1 ? remaining : Math.max(1, Math.min(max, Math.floor(Math.random() * max) + 1))
    const amount = value / 100
    if (actor.id === 'user') recordMoney(ledger, amount, { id: `packet:${key}:${message.id}:user`, type: 'red_envelope_receive', amount: '', description: `收到红包 - ${packet.blessing || ''}`, characterName: message.userName })
    packet.remaining = (remaining - value) / 100
    packet.remainingCount--
    const receipt = { userId: actor.id, userName: actor.name, userAvatar: actor.avatar || '', amount, timestamp: Date.now() }
    ledger.packetClaims[prefix + actor.id] = receipt
    packet.received.push(receipt)
    messages.push(systemMessage(chat, `${actor.name}领取了${message.userName}的红包 ¥${amount.toFixed(2)}`))
    return messages
  }, key)
  publish(chat, key, saved)
  return saved
}

export async function sendPrivatePaymentRequest(chatId: string, message: Message, payName?: string): Promise<any[]> {
  const chat: MoneyChat = { kind: 'private', chatId }, key = await prepare(chat)
  const saved = await walletAtomic((ledger, messages, relations) => {
    if (messages.some(m => m.id === message.id)) return messages
    const payment = message.paymentRequest
    if (!payment) throw new Error('代付消息格式错误')
    cents(payment.amount)
    if (payment.paymentMethod === 'self') recordMoney(ledger, -payment.amount, { id: `pay:${key}:${message.id}`, type: 'intimate_pay', amount: '', description: `购物消费 - ${payment.itemName}` })
    if (payment.paymentMethod === 'intimate') {
      if (!payName) throw new Error('亲密付不存在')
      deductAllowance(relations, payName, payment.amount)
      ledger.transactions.unshift({ id: `pay:${key}:${message.id}`, type: 'intimate_pay', amount: payment.amount.toFixed(2), description: '亲密付购物（不扣零钱）', characterName: payName, timestamp: Date.now() })
    }
    messages.push(structuredClone(message))
    if (payment.paymentMethod !== 'ai') messages.push(systemMessage(chat, `支付成功 ¥${payment.amount.toFixed(2)}（${payment.paymentMethod === 'self' ? '零钱' : '亲密付'}）`))
    return messages
  }, key)
  publish(chat, key, saved)
  return saved
}
