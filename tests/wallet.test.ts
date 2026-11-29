import 'fake-indexeddb/auto'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
const values = new Map<string, string>()
const storage = { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, String(v)), removeItem: (k: string) => values.delete(k), get length() { return values.size }, key: (i: number) => [...values.keys()][i] ?? null }
vi.mock('../src/utils/coupleSpaceUtils', () => ({ getCoupleSpaceRelation: () => null }))
vi.mock('../src/utils/momentsAI/director', () => ({ triggerAIMomentsInteraction: vi.fn() }))
beforeEach(() => {
  vi.resetModules(); values.clear(); vi.stubGlobal('indexedDB', new IDBFactory()); vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('window', Object.assign(new EventTarget(), { localStorage: storage, setInterval, clearInterval }))
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
})
afterEach(() => vi.restoreAllMocks())
const user = { id: 'user', name: 'Synthetic User' }, peer = { id: 'peer', name: 'Synthetic Peer' }
const dm = { kind: 'private' as const, chatId: 'dm' }, group = { kind: 'group' as const, chatId: 'g' }
function transfer(id = 1, type = 'received', amount = 20): any { return { id, type, messageType: 'transfer', content: '', time: '12:00', timestamp: id, transfer: { amount, message: 'probe', status: 'pending' } } }
function groupTransfer(id = 'msg_12345678901234567890', sender = 'ai', recipient = 'user', amount = 20): any { return { ...transfer(1, 'text', amount), id, groupId: 'g', userId: sender, userName: sender, transfer: { amount, message: 'probe', status: 'pending', toUserId: recipient } } }
async function api() { return { wallet: await import('../src/utils/walletUtils'), db: await import('../src/utils/indexedDBManager'), messages: await import('../src/utils/walletMessages'), private: await import('../src/utils/simpleMessageManager'), group: (await import('../src/utils/groupChatManager')).groupChatManager } }

describe('atomic simulated wallet', () => {
  it('migrates live LS over stale IDB copies once, preserves history and reloads canonical cents', async () => {
    const a = await api(); await a.db.setItem(a.db.STORES.WALLET, 'balance', '1.00')
    storage.setItem('wallet_balance', '12.34'); storage.setItem('wallet_transactions', JSON.stringify([{ id: 'old', amount: '12.34' }]))
    expect(await a.wallet.getBalance()).toBe(12.34); expect(storage.getItem('wallet_balance')).toBeNull()
    await a.wallet.recharge(0.01); vi.resetModules()
    expect(await (await import('../src/utils/walletUtils')).getBalance()).toBe(12.35)
    expect((await a.wallet.getTransactions()).map(t => t.id)).toContain('old')
  })
  it('does not delete invalid legacy sources or write a default ledger', async () => {
    const a = await api(); storage.setItem('wallet_balance', 'oops')
    await expect(a.wallet.getBalance()).rejects.toThrow(); expect(storage.getItem('wallet_balance')).toBe('oops')
    expect(await a.db.getItem(a.db.STORES.WALLET, 'ledger')).toBeNull()
  })
  it('invalid legacy transactions fail without losing either original key', async () => {
    const a = await api(); storage.setItem('wallet_balance', '20'); storage.setItem('wallet_transactions', '{}')
    await expect(a.wallet.getBalance()).rejects.toThrow(); expect(storage.getItem('wallet_balance')).toBe('20'); expect(storage.getItem('wallet_transactions')).toBe('{}')
  })
  it('put success followed by abort rolls back migration and emits no success', async () => {
    const a = await api(); storage.setItem('wallet_balance', '20'); const events = vi.fn(); window.addEventListener('wallet-changed', events)
    const put = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args: any[]) { const req = put.apply(this, args as any); req.addEventListener('success', () => { try { this.transaction.abort() } catch {} }); return req })
    await expect(a.wallet.recharge(5)).rejects.toThrow(); expect(storage.getItem('wallet_balance')).toBe('20'); expect(events).not.toHaveBeenCalled()
    vi.restoreAllMocks(); expect(await a.wallet.getBalance()).toBe(20)
  })
  it('twelve concurrent receives commit only 20, one flow, one system message', async () => {
    const a = await api(); await a.private.saveMessages('dm', [transfer()])
    await Promise.all(Array.from({ length: 12 }, () => a.messages.settleTransfer(dm, 1, 'receive', user)))
    expect(await a.wallet.getBalance()).toBe(20); expect(await a.wallet.getTransactions()).toHaveLength(1)
    const saved: any = await a.db.getItem(a.db.STORES.MESSAGES, 'dm'); expect(saved).toHaveLength(2); expect(saved[0].transfer.status).toBe('received')
    await a.messages.settleTransfer(dm, 1, 'reject', user); expect(await a.wallet.getBalance()).toBe(20)
  })
  it('missing, wrong-direction, recalled and invalid amount transfers cannot credit', async () => {
    const a = await api(); await a.private.saveMessages('dm', [transfer(1, 'sent'), { ...transfer(2), isRecalled: true }, transfer(3, 'received', -20)])
    for (const id of [999, 1, 2, 3]) await expect(a.messages.settleTransfer(dm, id, 'receive', user)).rejects.toThrow()
    expect(await a.wallet.getBalance()).toBe(0)
  })
  it('abort of incoming settlement leaves balance, flow, cache and message pending', async () => {
    const a = await api(); await a.private.saveMessages('dm', [transfer()]); await a.wallet.getBalance()
    const put = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args: any[]) { const req = put.apply(this, args as any); if (this.name === 'messages') req.addEventListener('success', () => this.transaction.abort()); return req })
    await expect(a.messages.settleTransfer(dm, 1, 'receive', user)).rejects.toThrow(); vi.restoreAllMocks()
    expect(await a.wallet.getBalance()).toBe(0); expect(await a.wallet.getTransactions()).toEqual([])
    expect((await a.private.ensureMessagesLoaded('dm'))[0].transfer?.status).toBe('pending')
  })
  it('concurrent sends cannot overspend and retrying the same ID cannot debit twice', async () => {
    const a = await api(); await a.wallet.recharge(100)
    const results = await Promise.allSettled([a.messages.sendMoneyMessage(dm, transfer(1, 'sent', 80)), a.messages.sendMoneyMessage(dm, transfer(2, 'sent', 80))])
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1); expect(await a.wallet.getBalance()).toBe(20)
    const saved: any = await a.db.getItem(a.db.STORES.MESSAGES, 'dm'); expect(saved).toHaveLength(1)
    await a.messages.sendMoneyMessage(dm, saved[0]); expect(await a.wallet.getBalance()).toBe(20)
  })
  it('zero group balance cannot send money or a packet and cannot publish either', async () => {
    const a = await api(); await expect(a.messages.sendMoneyMessage(group, groupTransfer('msg_1', 'user', 'ai', 100))).rejects.toThrow('余额不足')
    const p: any = { ...groupTransfer('msg_2', 'user'), messageType: 'redPacket', transfer: undefined, redPacket: { totalAmount: 100, count: 2, remaining: 100, remainingCount: 2, received: [] } }
    await expect(a.messages.sendMoneyMessage(group, p)).rejects.toThrow('余额不足'); expect(a.group.getMessages('g')).toEqual([])
  })
  it('group receives exact string IDs into the same wallet, no fuzzy matching and no duplicate flow', async () => {
    const a = await api(); a.group.addMessage('g', groupTransfer()); await a.group.flushMessages('g')
    await expect(a.messages.settleTransfer(group, '123', 'receive', user)).rejects.toThrow()
    await Promise.all([a.messages.settleTransfer(group, 'msg_12345678901234567890', 'receive', user), a.messages.settleTransfer(group, 'msg_12345678901234567890', 'receive', user)])
    expect(await a.wallet.getBalance()).toBe(20); expect(await a.wallet.getTransactions()).toHaveLength(1)
  })
  it('AI private reject refunds once, AI accept never refunds', async () => {
    const a = await api(); await a.wallet.recharge(100); await a.messages.sendMoneyMessage(dm, transfer(1, 'sent', 20))
    await a.messages.settleTransfer(dm, 1, 'reject', peer); await a.messages.settleTransfer(dm, 1, 'reject', peer); expect(await a.wallet.getBalance()).toBe(100)
    await a.messages.sendMoneyMessage(dm, transfer(2, 'sent', 20)); await a.messages.settleTransfer(dm, 2, 'receive', peer); await a.messages.settleTransfer(dm, 2, 'reject', peer); expect(await a.wallet.getBalance()).toBe(80)
  })
  it('AI group reject refunds the user, user reject of AI money does not credit', async () => {
    const a = await api(); await a.wallet.recharge(50); await a.messages.sendMoneyMessage(group, groupTransfer('msg_1', 'user', 'ai'))
    await a.messages.settleTransfer(group, 'msg_1', 'reject', { id: 'ai', name: 'AI' }); expect(await a.wallet.getBalance()).toBe(50)
    a.group.addMessage('g', groupTransfer('msg_2')); await a.group.flushMessages('g'); await a.messages.settleTransfer(group, 'msg_2', 'reject', user); expect(await a.wallet.getBalance()).toBe(50)
  })
  it('allowance-funded send/refund changes allowance not wallet and rejects over-limit concurrent sends', async () => {
    const a = await api(); await a.wallet.createIntimatePayRelationAsync('ai', 'AI', 30, undefined, 'character_to_user')
    const result = await Promise.allSettled([a.messages.sendMoneyMessage(dm, transfer(1, 'sent'), 'AI'), a.messages.sendMoneyMessage(dm, transfer(2, 'sent'), 'AI')]); expect(result.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    const sent: any = await a.db.getItem(a.db.STORES.MESSAGES, 'dm'); await a.messages.settleTransfer(dm, sent[0].id, 'reject', peer)
    expect(await a.wallet.getBalance()).toBe(0); expect((await a.wallet.getIntimatePayRelationsAsync())[0].usedAmount).toBe(0)
  })
  it('integer-cent packet distribution conserves 3 cents under concurrent AI/user claims and retry', async () => {
    const a = await api(); await a.wallet.recharge(0.03)
    const p: any = { ...groupTransfer('msg_1', 'user'), transfer: undefined, messageType: 'redPacket', redPacket: { totalAmount: 0.03, count: 3, remaining: 0.03, remainingCount: 3, received: [], blessing: 'probe' } }
    await a.messages.sendMoneyMessage(group, p); vi.spyOn(Math, 'random').mockReturnValue(1)
    await Promise.all([user, { id: 'a', name: 'a' }, { id: 'b', name: 'b' }, user].map(actor => a.messages.claimGroupPacket('g', 'msg_1', actor)))
    const saved: any = await a.db.getItem(a.db.STORES.MESSAGES, 'group_g'); const packet = saved[0].redPacket
    expect(packet.remaining).toBe(0); expect(packet.remainingCount).toBe(0); expect(packet.received.map((r: any) => r.amount)).toEqual([0.01, 0.01, 0.01]); expect(await a.wallet.getBalance()).toBe(0.01)
  })
  it('stale history cannot reset terminal status, packet claims or imported pending credits', async () => {
    const a = await api(), stale = transfer(); await a.private.saveMessages('dm', [stale]); await a.messages.settleTransfer(dm, 1, 'receive', user)
    await a.private.saveMessages('dm', [stale]); expect((await a.private.ensureMessagesLoaded('dm'))[0].transfer?.status).toBe('received')
    await a.db.setItem(a.db.STORES.MESSAGES, 'dm', [stale]); a.private.clearMessageCache(); await a.messages.settleTransfer(dm, 1, 'receive', user)
    expect(await a.wallet.getBalance()).toBe(20)
  })
  it('account switching while waiting cannot settle another account message', async () => {
    const a = await api(); await a.private.saveMessages('dm', [transfer()]); storage.setItem('current_account_id', 'alt'); await a.private.saveMessages('dm', [transfer(1, 'received', 99)]); storage.setItem('current_account_id', 'main')
    const pending = a.messages.settleTransfer(dm, 1, 'receive', user); storage.setItem('current_account_id', 'alt'); await pending
    expect(await a.wallet.getBalance()).toBe(20); expect((await a.private.ensureMessagesLoaded('dm'))[0].transfer?.status).toBe('pending')
  })
  it('settlement journal prevents restored pending state from adding a second system receipt or changing receive into refund', async () => {
    const a = await api(), original = transfer(); await a.private.saveMessages('dm', [original]); await a.messages.settleTransfer(dm, 1, 'receive', user)
    await a.db.setItem(a.db.STORES.MESSAGES, 'dm', [original]); a.private.clearMessageCache(); await a.messages.settleTransfer(dm, 1, 'reject', user)
    const saved: any = await a.db.getItem(a.db.STORES.MESSAGES, 'dm'); expect(saved).toHaveLength(1); expect(saved[0].transfer.status).toBe('received'); expect(await a.wallet.getBalance()).toBe(20)
  })
  it('packet claim journal repairs stale imported packet without distributing twice', async () => {
    const a = await api(); const packet: any = { ...groupTransfer('msg_1'), transfer: undefined, messageType: 'redPacket', redPacket: { totalAmount: 0.03, count: 3, remaining: 0.03, remainingCount: 3, received: [] } }
    await a.db.setItem(a.db.STORES.MESSAGES, 'group_g', [packet]); await a.messages.claimGroupPacket('g', 'msg_1', user)
    const before = await a.wallet.getBalance(); await a.db.setItem(a.db.STORES.MESSAGES, 'group_g', [packet]); await a.messages.claimGroupPacket('g', 'msg_1', user)
    expect(await a.wallet.getBalance()).toBe(before); const saved: any = await a.db.getItem(a.db.STORES.MESSAGES, 'group_g'); expect(saved[0].redPacket.received).toHaveLength(1)
  })
  it('atomic payment request cannot appear paid with no funds, and commits debit/flow/message together', async () => {
    const a = await api(); const payment: any = { ...transfer(), messageType: 'paymentRequest', transfer: undefined, paymentRequest: { amount: 20, itemName: 'item', paymentMethod: 'self', status: 'paid' } }
    await expect(a.messages.sendPrivatePaymentRequest('dm', payment)).rejects.toThrow('余额不足'); expect(await a.db.getItem(a.db.STORES.MESSAGES, 'dm')).toBeNull()
    await a.wallet.recharge(20); await a.messages.sendPrivatePaymentRequest('dm', payment); await a.messages.sendPrivatePaymentRequest('dm', payment)
    expect(await a.wallet.getBalance()).toBe(0); expect(await a.wallet.getTransactions()).toHaveLength(2); expect((await a.private.ensureMessagesLoaded('dm'))).toHaveLength(2)
  })
  it('aborted allowance-funded recharge rolls back both allowance and wallet', async () => {
    const a = await api(); await a.wallet.createIntimatePayRelationAsync('ai', 'AI', 30, undefined, 'character_to_user')
    const put = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args: any[]) { const req = put.apply(this, args as any); if (args[1] === 'ledger') req.addEventListener('success', () => this.transaction.abort()); return req })
    await expect(a.wallet.rechargeWithIntimatePay('AI', 20)).rejects.toThrow(); vi.restoreAllMocks()
    expect(await a.wallet.getBalance()).toBe(0); expect((await a.wallet.getIntimatePayRelationsAsync())[0].usedAmount).toBe(0)
  })
  it('does not mint a refund for an old group transfer that was sent without debiting any balance', async () => {
    const a = await api(); a.group.addMessage('g', groupTransfer('msg_legacy_free', 'user', 'ai', 100)); await a.group.flushMessages('g')
    await a.messages.settleTransfer(group, 'msg_legacy_free', 'reject', { id: 'ai', name: 'AI' })
    expect(await a.wallet.getBalance()).toBe(0); expect(await a.wallet.getTransactions()).toEqual([])
  })
  it.each([NaN, Infinity, -1, 0, 0.001, Number.MAX_VALUE])('rejects invalid recharge %s without any balance or flow', async amount => {
    const a = await api(); await expect(a.wallet.recharge(amount)).rejects.toThrow(); expect(await a.wallet.getBalance()).toBe(0); expect(await a.wallet.getTransactions()).toEqual([])
  })
})
