/** Simulated money only. Integer cents and message state commit in one IDB transaction. */
import { initDB, STORES } from './indexedDBManager'
import type { Transaction, IntimatePayRelation } from './walletUtils'

export interface WalletLedger {
  version: 1
  balanceCents: number
  transactions: Transaction[]
  settlements?: Record<string, 'receive' | 'reject'>
  packetClaims?: Record<string, { userId: string; userName: string; userAvatar: string; amount: number; timestamp: number }>
}
export function cents(amount: number, allowZero = false): number {
  const value = Math.round(amount * 100)
  if (!Number.isFinite(amount) || !Number.isSafeInteger(value) || value < (allowZero ? 0 : 1) || Math.abs(value / 100 - amount) > 1e-8) {
    throw new Error('金额必须是有效的两位小数正数')
  }
  return value
}
const requestValue = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

export async function walletAtomic<T>(
  update: (ledger: WalletLedger, messages: any[], relations: IntimatePayRelation[]) => T,
  messageKey?: string, notify = true
): Promise<T> {
  const db = await initDB()
  // Capture legacy source, but remove it only after the canonical ledger commits.
  const legacyBalance = localStorage.getItem('wallet_balance')
  const legacyTransactions = localStorage.getItem('wallet_transactions')
  const legacyRelations = localStorage.getItem('intimate_pay_relations')
  const tx = db.transaction(messageKey ? [STORES.WALLET, STORES.MESSAGES] : [STORES.WALLET], 'readwrite')
  const committed = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error || new Error('钱包事务中止，未更改余额'))
    tx.onerror = () => reject(tx.error || new Error('钱包保存失败'))
  })
  // A failed callback aborts the entire transaction, including all earlier puts.
  const wallet = tx.objectStore(STORES.WALLET)
  try {
    const [saved, oldBalance, oldTransactions, savedRelations, messages] = await Promise.all([
      requestValue(wallet.get('ledger')),
      requestValue(wallet.get('balance')),
      requestValue(wallet.get('transactions')),
      requestValue(wallet.get('intimate_pay_relations')),
      messageKey ? requestValue(tx.objectStore(STORES.MESSAGES).get(messageKey)) : Promise.resolve([])
    ])
    const ledger: WalletLedger = saved ?? {
      version: 1,
      // LS was the live writer in older builds; old IDB migration copies can be stale.
      balanceCents: cents(Number(legacyBalance ?? oldBalance ?? 0), true),
      transactions: legacyTransactions !== null ? JSON.parse(legacyTransactions) : (oldTransactions ?? [])
    }
    const relations = savedRelations ?? (legacyRelations ? JSON.parse(legacyRelations) : [])
    if (ledger.version !== 1 || !Number.isSafeInteger(ledger.balanceCents) || ledger.balanceCents < 0 || !Array.isArray(ledger.transactions) || !Array.isArray(relations) || (messages != null && !Array.isArray(messages))) throw new Error('钱包或消息格式错误，原数据已保留')
    const workingMessages = messages ?? []
    const result = update(ledger, workingMessages, relations)
    wallet.put(ledger, 'ledger')
    wallet.put(relations, 'intimate_pay_relations')
    // Keep historical backup keys synchronized for older backups/readers.
    wallet.put((ledger.balanceCents / 100).toFixed(2), 'balance')
    wallet.put(ledger.transactions, 'transactions')
    if (messageKey) walletKeyPut(tx, messageKey, workingMessages)
    await committed
    for (const [key, raw] of [['wallet_balance', legacyBalance], ['wallet_transactions', legacyTransactions], ['intimate_pay_relations', legacyRelations]]) {
      try { if (raw !== null && localStorage.getItem(key!) === raw) localStorage.removeItem(key!) } catch { /* IDB is canonical even if optional LS cleanup is unavailable. */ }
    }
    if (notify) window.dispatchEvent(new Event('wallet-changed'))
    return result
  } catch (error) {
    try { tx.abort() } catch { /* Already aborted/committed. */ }
    await committed.catch(() => {})
    throw error
  }
}
function walletKeyPut(tx: IDBTransaction, key: string, messages: any[]) {
  tx.objectStore(STORES.MESSAGES).put(messages, key)
}

export function recordMoney(ledger: WalletLedger, amount: number, transaction: Omit<Transaction, 'timestamp'>): boolean {
  const existing = ledger.transactions.find(t => t.id === transaction.id)
  if (existing) {
    if (existing.type !== transaction.type || cents(Number(existing.amount)) !== cents(Math.abs(amount))) throw new Error('交易ID已用于不同金额或类型')
    return false
  }
  const delta = amount < 0 ? -cents(-amount) : cents(amount)
  const next = ledger.balanceCents + delta
  if (!Number.isSafeInteger(next) || next < 0) throw new Error('余额不足或金额超出范围')
  ledger.balanceCents = next
  ledger.transactions.unshift({ ...transaction, amount: (Math.abs(delta) / 100).toFixed(2), timestamp: Date.now() })
  return true
}
export async function changeWallet(amount: number, transaction: Omit<Transaction, 'id' | 'timestamp' | 'amount'>, id = crypto.randomUUID()): Promise<boolean> {
  return walletAtomic(ledger => recordMoney(ledger, amount, { ...transaction, id, amount: '' }))
}
export function deductAllowance(relations: IntimatePayRelation[], name: string, amount: number): IntimatePayRelation {
  const cost = cents(amount)
  const relation = relations.find(r => r.characterName === name && r.type === 'character_to_user')
  if (!relation) throw new Error('亲密付关系不存在')
  const month = new Date().toISOString().slice(0, 7)
  if (relation.lastResetMonth !== month) { relation.usedAmount = 0; relation.lastResetMonth = month }
  if (cents(relation.monthlyLimit, true) - cents(relation.usedAmount, true) < cost) throw new Error('亲密付额度不足')
  relation.usedAmount = (cents(relation.usedAmount, true) + cost) / 100
  return relation
}
