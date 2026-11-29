/**
 * 零钱工具函数
 */


// 交易类型
export type TransactionType = 
  | 'recharge'              // 充值
  | 'transfer_send'         // 转账支出
  | 'transfer_receive'      // 转账收入
  | 'red_envelope_send'     // 红包支出
  | 'red_envelope_receive'  // 红包收入
  | 'intimate_pay'          // 亲密付消费
  | 'income'                // 商品收入

// 交易记录
export interface Transaction {
  id: string
  type: TransactionType
  amount: string
  description: string
  timestamp: number
  characterName?: string
}

export { changeWallet } from './walletLedger'
import { walletAtomic, deductAllowance } from './walletLedger'

export const getBalance = async (): Promise<number> => walletAtomic(ledger => ledger.balanceCents / 100, undefined, false)
export const getTransactions = async (): Promise<Transaction[]> => walletAtomic(ledger => structuredClone(ledger.transactions), undefined, false)
export const recharge = async (amount: number): Promise<boolean> => {
  const { changeWallet } = await import('./walletLedger')
  return changeWallet(amount, { type: 'recharge', description: '零钱充值' })
}

// ==================== 亲密付系统 ====================

// 亲密付关系接口
export interface IntimatePayRelation {
  id: string
  characterId: string
  characterName: string
  characterAvatar?: string
  monthlyLimit: number
  usedAmount: number
  createdAt: number
  lastResetMonth: string // YYYY-MM
  type: 'user_to_character' | 'character_to_user'
}

// 内存缓存
let intimatePayCache: IntimatePayRelation[] | null = null
let cacheInitialized = false
window.addEventListener('wallet-changed', () => { cacheInitialized = false })

export const getIntimatePayRelationsAsync = async (): Promise<IntimatePayRelation[]> => {
  const relations = await walletAtomic((_ledger, _messages, relations) => {
    const month = new Date().toISOString().slice(0, 7)
    for (const relation of relations) if (relation.lastResetMonth !== month) { relation.usedAmount = 0; relation.lastResetMonth = month }
    return structuredClone(relations)
  }, undefined, false)
  intimatePayCache = relations
  cacheInitialized = true
  return relations
}

// 同步版本（使用缓存，首次调用可能返回空）
export const getIntimatePayRelations = (): IntimatePayRelation[] => {
  // 触发异步加载
  if (!cacheInitialized) {
    void getIntimatePayRelationsAsync().catch(error => console.error('亲密付加载失败:', error))
  }
  return intimatePayCache || []
}

export const createIntimatePayRelationAsync = async (
  characterId: string, characterName: string, monthlyLimit: number, characterAvatar?: string,
  type: 'user_to_character' | 'character_to_user' = 'user_to_character'
): Promise<boolean> => {
  const { cents } = await import('./walletLedger'); cents(monthlyLimit)
  const success = await walletAtomic((_ledger, _messages, relations) => {
    if (relations.some(r => r.characterId === characterId && r.type === type)) return false
    relations.push({ id: crypto.randomUUID(), characterId, characterName, characterAvatar, monthlyLimit, usedAmount: 0, createdAt: Date.now(), lastResetMonth: new Date().toISOString().slice(0, 7), type })
    return true
  })
  cacheInitialized = false
  return success
}

// 获取单个亲密付关系
export const getIntimatePayRelation = (
  characterId: string,
  type?: 'user_to_character' | 'character_to_user'
): IntimatePayRelation | null => {
  const relations = getIntimatePayRelations()
  
  if (type) {
    return relations.find(r => r.characterId === characterId && r.type === type) || null
  }
  
  return relations.find(r => r.characterId === characterId) || null
}

export const updateIntimatePayLimit = async (characterId: string, newLimit: number): Promise<boolean> => {
  const { cents } = await import('./walletLedger'); cents(newLimit)
  const success = await walletAtomic((_ledger, _messages, relations) => {
    const relation = relations.find(r => r.characterId === characterId && r.type === 'user_to_character')
    if (!relation) return false
    relation.monthlyLimit = newLimit
    return true
  })
  cacheInitialized = false
  return success
}
export const deleteIntimatePayRelation = async (characterId: string, type?: 'user_to_character' | 'character_to_user'): Promise<boolean> => {
  const success = await walletAtomic((_ledger, _messages, relations) => {
    const before = relations.length
    for (let i = relations.length - 1; i >= 0; i--) if (relations[i].characterId === characterId && (!type || relations[i].type === type)) relations.splice(i, 1)
    return relations.length !== before
  })
  cacheInitialized = false
  return success
}

// 使用亲密付（扣除已使用额度）
export const useIntimatePay = async (characterName: string, amount: number): Promise<boolean> => {
  try {
    await walletAtomic((_ledger, _messages, relations) => { deductAllowance(relations, characterName, amount) })
    cacheInitialized = false
    return true
  } catch { return false }
}

export const rechargeWithIntimatePay = async (name: string, amount: number): Promise<void> => {
  const { recordMoney } = await import('./walletLedger')
  await walletAtomic((ledger, _messages, relations) => {
    deductAllowance(relations, name, amount)
    recordMoney(ledger, amount, { id: crypto.randomUUID(), type: 'recharge', amount: '', description: `${name}的亲密付充值`, characterName: name })
  })
  cacheInitialized = false
}
