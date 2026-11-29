import { test, expect, type Page } from '@playwright/test'

const pageErrors = new WeakMap<Page, string[]>()
test.afterEach(async ({ page }) => { expect(pageErrors.get(page)).toEqual([]) })
test.beforeEach(async ({ page }) => {
  const errors: string[] = []; pageErrors.set(page, errors); page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => { const url = new URL(route.request().url()); if (url.hostname === '127.0.0.1') return route.continue(); if (url.pathname === '/auth/user') return route.fulfill({ json: { user: { id: 'wallet-synthetic', email: 'wallet@example.invalid' } } }); return route.abort() })
  page.on('dialog', d => d.accept())
  await page.goto('/data-manager.html')
})

test('original hook probes: duplicate 20 stays 20, group zero cannot send 100, incoming group 20 credits 20', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const React = (await import('/node_modules/.vite/deps/react.js')).default, { createRoot } = (await import('/node_modules/.vite/deps/react-dom_client.js')).default
    const { useTransfer } = await import('/src/pages/ChatDetail/hooks/useTransfer.ts'), { useGroupRedPacket } = await import('/src/pages/GroupChatDetail/hooks/useGroupRedPacket.ts'), { useGroupSpecialMessages } = await import('/src/pages/GroupChatDetail/hooks/useGroupSpecialMessages.ts')
    const m = await import('/src/utils/simpleMessageManager.ts'), { groupChatManager: g } = await import('/src/utils/groupChatManager.ts'), w = await import('/src/utils/walletUtils.ts')
    await m.saveMessages('dm', [{ id: 1, type: 'received', messageType: 'transfer', content: '', time: '12:00', timestamp: 1, transfer: { amount: 20, message: 'probe', status: 'pending' } }]); await g.loadMessagesAsync('g')
    let hooks: any; const root = createRoot(document.body.appendChild(document.createElement('div')))
    function Harness() { const [, set] = React.useState([]); hooks = { dm: useTransfer(set, 'AI', 'dm'), group: useGroupRedPacket('g', set, () => {}), send: useGroupSpecialMessages('g', set, () => {}) }; return null }
    root.render(React.createElement(Harness)); await new Promise(r => setTimeout(r, 80))
    await Promise.all([hooks.dm.handleReceiveTransfer(1), hooks.dm.handleReceiveTransfer(1)]); const duplicate = await w.getBalance()
    await w.changeWallet(-20, { type: 'transfer_send', description: 'synthetic reset' })
    hooks.send.handleSelectTransferMember('ai', 'AI'); await new Promise(r => setTimeout(r, 30)); await hooks.send.handleSendTransfer(100, 'probe'); const sentAtZero = g.getMessages('g').some(x => x.transfer?.amount === 100)
    const msg = g.addMessage('g', { userId: 'ai', userName: 'AI', userAvatar: '', type: 'text', messageType: 'transfer', content: '', transfer: { amount: 20, message: 'probe', status: 'pending', toUserId: 'user', toUserName: 'User' } }); await g.flushMessages('g'); await hooks.group.handleReceiveTransfer(msg.id)
    return { duplicate, sentAtZero, groupReceived: await w.getBalance(), status: g.getMessages('g').find(x => x.id === msg.id)?.transfer?.status }
  })
  expect(result).toEqual({ duplicate: 20, sentAtZero: false, groupReceived: 20, status: 'received' })
})

test('actual transfer detail double click commits once, wallet and flow survive page reload', async ({ page }, info) => {
  await page.evaluate(async () => {
    localStorage.setItem('auth_channel', 'cloudflare'); localStorage.setItem('cf_auth_token', 'test-only'); localStorage.setItem('indexeddb_migration_completed', '1.0')
    const m = await import('/src/utils/simpleMessageManager.ts'); await m.saveMessages('wallet-ui', [{ id: 7, type: 'received', content: '', time: '12:00', timestamp: 7, messageType: 'transfer', transfer: { amount: 20, message: 'UI probe', status: 'pending' } }])
  })
  await page.goto('/chat/wallet-ui/transfer/7')
  await expect(page.getByRole('button', { name: '确认收款' })).toBeVisible()
  await page.getByRole('button', { name: '确认收款' }).evaluate(button => { (button as HTMLElement).click(); (button as HTMLElement).click() })
  await expect(page.getByText('已存入零钱', { exact: true })).toBeVisible()
  await page.goto('/wallet'); await expect(page.getByText('20.00', { exact: true })).toBeVisible(); await page.reload(); await expect(page.getByText('20.00', { exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('wallet-20.png') })
  await page.goto('/wallet/transactions'); await expect(page.getByText('收到转账 - UI probe', { exact: true })).toHaveCount(1)
})

test('native IDB abort after message put success leaves all three stores unchanged', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const db = await import('/src/utils/indexedDBManager.ts'), m = await import('/src/utils/simpleMessageManager.ts'), w = await import('/src/utils/walletUtils.ts'), { settleTransfer } = await import('/src/utils/walletMessages.ts')
    await m.saveMessages('abort', [{ id: 1, type: 'received', content: '', time: '', timestamp: 1, messageType: 'transfer', transfer: { amount: 20, status: 'pending' } }]); await w.getBalance()
    const original = IDBObjectStore.prototype.put; let succeeded = false, rejected = false
    IDBObjectStore.prototype.put = function (...args: any[]) { const request = original.apply(this, args as any); if (this.name === 'messages') request.addEventListener('success', () => { succeeded = true; this.transaction.abort() }); return request }
    try { await settleTransfer({ kind: 'private', chatId: 'abort' }, 1, 'receive', { id: 'user', name: 'User' }) } catch { rejected = true } finally { IDBObjectStore.prototype.put = original }
    return { succeeded, rejected, balance: await w.getBalance(), flows: (await w.getTransactions()).length, status: (await db.getItem(db.STORES.MESSAGES, 'abort'))[0].transfer.status }
  })
  expect(result).toEqual({ succeeded: true, rejected: true, balance: 0, flows: 0, status: 'pending' })
})

test('two independent tabs settle the same durable source once and serialize concurrent spending', async ({ page, context }) => {
  await page.evaluate(async () => {
    await (await import('/src/utils/simpleMessageManager.ts')).saveMessages('tabs', [{ id: 1, type: 'received', content: '', time: '', timestamp: 1, messageType: 'transfer', transfer: { amount: 100, status: 'pending' } }])
  })
  const second = await context.newPage(); await second.goto('/data-manager.html')
  const receive = async (p: typeof page) => p.evaluate(async () => (await import('/src/utils/walletMessages.ts')).settleTransfer({ kind: 'private', chatId: 'tabs' }, 1, 'receive', { id: 'user', name: 'User' }))
  await Promise.all([receive(page), receive(second)])
  const spend = async (p: typeof page) => p.evaluate(async () => { try { await (await import('/src/utils/walletUtils.ts')).changeWallet(-80, { type: 'transfer_send', description: 'race' }); return true } catch { return false } })
  const results = await Promise.all([spend(page), spend(second)])
  expect(results.filter(Boolean)).toHaveLength(1)
  const result = await page.evaluate(async () => { const w = await import('/src/utils/walletUtils.ts'); return { balance: await w.getBalance(), flows: (await w.getTransactions()).map(t => t.type) } })
  expect(result.balance).toBe(20); expect(result.flows.sort()).toEqual(['transfer_receive', 'transfer_send']); await second.close()
})

test('group packet hook retains long string ID and commits one receipt/credit under double confirmation', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const React = (await import('/node_modules/.vite/deps/react.js')).default, { createRoot } = (await import('/node_modules/.vite/deps/react-dom_client.js')).default
    const { useGroupRedPacket } = await import('/src/pages/GroupChatDetail/hooks/useGroupRedPacket.ts'), { groupChatManager: g } = await import('/src/utils/groupChatManager.ts')
    const id = 'msg_123456789012345678901234'; g.addMessage('g', { id, userId: 'ai', userName: 'AI', userAvatar: '', content: '', type: 'text', messageType: 'redPacket', redPacket: { totalAmount: 20, count: 1, remaining: 20, remainingCount: 1, received: [], blessing: 'probe' } } as any); await g.flushMessages('g')
    let hook: any; function Harness() { const [, set] = React.useState([]); hook = useGroupRedPacket('g', set, () => {}); return null }
    createRoot(document.body.appendChild(document.createElement('div'))).render(React.createElement(Harness)); await new Promise(r => setTimeout(r, 50)); hook.handleOpenRedPacket(id); await new Promise(r => setTimeout(r, 50)); await Promise.all([hook.handleConfirmOpenRedPacket(), hook.handleConfirmOpenRedPacket()])
    const packet = g.getMessages('g').find(x => x.id === id)!.redPacket; const w = await import('/src/utils/walletUtils.ts')
    return { balance: await w.getBalance(), count: packet?.received.length, remaining: packet?.remaining, flows: (await w.getTransactions()).length }
  })
  expect(result).toEqual({ balance: 20, count: 1, remaining: 0, flows: 1 })
})

test('sender waits for commit, retains failed inputs and suppresses a synchronous double click', async ({ page }) => {
  await page.evaluate(async () => {
    const React = (await import('/node_modules/.vite/deps/react.js')).default, { createRoot } = (await import('/node_modules/.vite/deps/react-dom_client.js')).default
    const Sender = (await import('/src/components/TransferSender.tsx')).default
    ;(window as any).calls = 0
    createRoot(document.body.appendChild(document.createElement('div'))).render(React.createElement(Sender, { show: true, onClose: () => {}, onSend: async () => { (window as any).calls++; await new Promise(r => setTimeout(r, 200)); return false } }))
  })
  await page.getByPlaceholder('请输入金额').fill('20')
  const send = page.getByRole('button', { name: '转账', exact: true }); await send.evaluate(button => { (button as HTMLElement).click(); (button as HTMLElement).click() })
  await expect(send).toBeDisabled(); await expect(send).toBeEnabled(); expect(await page.evaluate(() => (window as any).calls)).toBe(1); await expect(page.getByPlaceholder('请输入金额')).toHaveValue('20')
})

test('legacy LS wallet migrates even if LS writes are full; native reload and backup export preserve ledger', async ({ page }) => {
  const result = await page.evaluate(async () => {
    localStorage.setItem('wallet_balance', '12.34'); const set = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('quota', 'QuotaExceededError') }
    try { const w = await import('/src/utils/walletUtils.ts'); await w.recharge(0.01); return await w.getBalance() } finally { Storage.prototype.setItem = set }
  })
  expect(result).toBe(12.35); await page.reload()
  expect(await page.evaluate(async () => (await import('/src/utils/walletUtils.ts')).getBalance())).toBe(12.35)
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: /导出聊天数据/ }).click(); const file = await download
  const fs = await import('node:fs/promises'), backup = JSON.parse(await fs.readFile((await file.path())!, 'utf8'))
  const store = backup.indexedDB.DouzhiDB.stores.wallet; const index = store.keys.indexOf('ledger'); expect(store.values[index].balanceCents).toBe(1235)
  await page.evaluate(async backup => {
    await (await import('/src/utils/walletUtils.ts')).recharge(99)
    await (await import('/src/utils/dataManager.ts')).importAllData(new File([JSON.stringify(backup)], 'synthetic-wallet-backup.json'))
  }, backup)
  await page.reload()
  expect(await page.evaluate(async () => (await import('/src/utils/walletUtils.ts')).getBalance())).toBe(12.35)
})


test('actual group transfer card opens group detail with exact ID, credits once and hides actions for another recipient', async ({ page }) => {
  await page.evaluate(async () => {
    localStorage.setItem('auth_channel', 'cloudflare'); localStorage.setItem('cf_auth_token', 'test-only'); localStorage.setItem('indexeddb_migration_completed', '1.0')
    const db = await import('/src/utils/indexedDBManager.ts')
    await db.setItem(db.STORES.CHARACTERS, 'all', [{ id: 'wallet-ai', realName: 'Synthetic AI', createdAt: new Date().toISOString() }])
    await db.setItem(db.STORES.MISC, 'group_chats', [{ id: 'group-ui', name: 'Synthetic Wallet Group', memberIds: ['user', 'wallet-ai'], members: [{ id: 'user', role: 'owner' }, { id: 'wallet-ai', role: 'member' }], owner: 'user', createdAt: new Date().toISOString() }])
    await db.setItem(db.STORES.MESSAGES, 'group_group-ui', ['user', 'wallet-ai'].map((recipient, i) => ({ id: `msg_12345678901234567890123${i}`, groupId: 'group-ui', userId: 'wallet-ai', userName: 'Synthetic AI', userAvatar: '', type: 'text', content: '', time: '12:00', timestamp: i + 1, messageType: 'transfer', transfer: { amount: 20, message: i ? 'NOT_FOR_USER' : 'GROUP_REAL_ROUTE', status: 'pending', toUserId: recipient, toUserName: recipient } })))
    await db.updateItem(db.STORES.MESSAGES, 'group_group-ui', (messages: any[]) => [...messages, { id: 'msg_987654321098765432109876', groupId: 'group-ui', userId: 'wallet-ai', userName: 'Synthetic AI', userAvatar: '', type: 'text', content: '', time: '12:00', timestamp: 3, messageType: 'redPacket', redPacket: { totalAmount: 20, count: 1, remaining: 20, remainingCount: 1, received: [], blessing: 'GROUP_REAL_PACKET' } }])

  })
  await page.goto('/group/group-ui')
  await page.locator('.transfer-card').filter({ hasText: 'GROUP_REAL_ROUTE' }).click()
  await expect(page).toHaveURL(/\/group\/group-ui\/transfer\/msg_123456789012345678901230$/)
  const receive = page.getByRole('button', { name: '确认收款' }); await expect(receive).toBeVisible()
  await receive.evaluate(button => { (button as HTMLElement).click(); (button as HTMLElement).click() })
  await expect(page.getByText('已存入零钱', { exact: true })).toBeVisible()
  await page.goto('/wallet'); await expect(page.getByText('20.00', { exact: true })).toBeVisible()
  await page.goto('/group/group-ui'); await page.locator('.transfer-card').filter({ hasText: 'NOT_FOR_USER' }).click()
  await expect(page.getByText('转账详情', { exact: true })).toBeVisible(); await expect(page.getByRole('button', { name: '确认收款' })).toHaveCount(0)
  await page.goto('/group/group-ui'); await page.getByText('GROUP_REAL_PACKET', { exact: true }).click()
  await page.getByRole('button', { name: '開', exact: true }).click()
  await expect.poll(() => page.evaluate(async () => (await import('/src/utils/walletUtils.ts')).getBalance())).toBe(40)
  await page.goto('/wallet'); await expect(page.getByText('40.00', { exact: true })).toBeVisible()

})
