// Incoming messages replace matching IDs; a paginated view must never erase history.
export function mergeMessages<T extends { id: string | number; timestamp?: number }>(
  existing: T[], incoming: T[]
): T[] {
  const merged = new Map<string | number, T>()
  for (const message of existing) if (message?.id != null) merged.set(message.id, message)
  for (const message of incoming) if (message?.id != null) {
    const current = merged.get(message.id) as any
    const next = { ...message } as any
    // Old paginated/AI snapshots must not resurrect settled money or spend a packet twice.
    if (current?.transfer && next.transfer) {
      next.transfer = { ...next.transfer, ...current.transfer,
        status: current.transfer.status !== 'pending' ? current.transfer.status : next.transfer.status }
    }
    if (current?.redPacket && next.redPacket) {
      const claims = new Map((next.redPacket.received || []).map((r: any) => [r.userId, r]))
      for (const claim of current.redPacket.received || []) claims.set(claim.userId, claim)
      const received = [...claims.values()] as any[]
      next.redPacket = { ...next.redPacket, ...current.redPacket, received,
        remainingCount: current.redPacket.count - received.length,
        remaining: Math.round((current.redPacket.totalAmount - received.reduce((sum, r) => sum + r.amount, 0)) * 100) / 100 }
    }
    merged.set(message.id, next)
  }
  return [...merged.values()].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0))
}

// Older unsafe numeric generators can leave two distinct records with the same ID.
// Repair within each stored list before merging; do not discard the second record.
export function repairDuplicateMessageIds<T extends { id: string | number }>(messages: T[], createId: () => T['id']): T[] {
  const used = new Set(messages.filter(Boolean).map(message => message.id))
  const seen = new Set<string | number>()
  let changed = false
  const result = messages.map(message => {
    if (!message || message.id == null) return message
    if (!seen.has(message.id)) { seen.add(message.id); return message }
    let id = createId()
    while (used.has(id)) id = createId()
    used.add(id)
    changed = true
    return { ...message, id }
  })
  return changed ? result : messages
}
