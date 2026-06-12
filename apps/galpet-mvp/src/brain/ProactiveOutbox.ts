import { createId } from '../domain/ids'
import type { ProactiveCandidate, ProactiveOutboxItem } from '../domain/types'

const defaultOutboxTtlMs = 2 * 60 * 60 * 1000

export class ProactiveOutbox {
  createFromCandidate(candidate: ProactiveCandidate, now: string): ProactiveOutboxItem | undefined {
    if (!candidate.teaser || candidate.status !== 'shown') {
      return undefined
    }
    const nowMs = Date.parse(now)
    return {
      id: createId('outbox'),
      candidateId: candidate.id,
      eventId: candidate.eventId,
      teaser: candidate.teaser,
      deliveryStatus: 'pending',
      contextIds: candidate.contextIds ?? [],
      sourceId: candidate.sourceId,
      sourceLabel: candidate.sourceLabel,
      score: candidate.score,
      scheduledFor: now,
      expiresAt: new Date(nowMs + defaultOutboxTtlMs).toISOString(),
      createdAt: now,
      origin: candidate.origin ?? 'ai_generated',
      originDetail: candidate.originDetail ?? 'Proactive outbox from candidate',
      sourceRunId: candidate.sourceRunId,
      createdBy: 'ProactiveOutbox.createFromCandidate',
    }
  }

  markShown(item: ProactiveOutboxItem, now: string): ProactiveOutboxItem {
    if (item.deliveryStatus !== 'pending') {
      return item
    }
    return {
      ...item,
      deliveryStatus: 'shown',
      shownAt: now,
      updatedBy: 'ProactiveOutbox.markShown',
    }
  }

  markOpened(item: ProactiveOutboxItem, now: string): ProactiveOutboxItem {
    if (item.deliveryStatus === 'opened') {
      return item
    }
    return {
      ...item,
      deliveryStatus: 'opened',
      openedAt: item.openedAt ?? now,
      shownAt: item.shownAt ?? now,
      updatedBy: 'ProactiveOutbox.markOpened',
    }
  }

  markDelivered(item: ProactiveOutboxItem, now: string): ProactiveOutboxItem {
    if (item.deliveryStatus === 'opened' || item.deliveryStatus === 'delivered') {
      return item
    }
    return {
      ...item,
      deliveryStatus: 'delivered',
      deliveredAt: item.deliveredAt ?? now,
      updatedBy: 'ProactiveOutbox.markDelivered',
    }
  }

  markFailed(item: ProactiveOutboxItem, now: string, error: string): ProactiveOutboxItem {
    if (item.deliveryStatus === 'opened' || item.deliveryStatus === 'delivered' || item.deliveryStatus === 'ignored') {
      return item
    }
    return {
      ...item,
      deliveryStatus: 'failed',
      failedAt: now,
      error,
      updatedBy: 'ProactiveOutbox.markFailed',
    }
  }

  markExpired(item: ProactiveOutboxItem, now: string): ProactiveOutboxItem {
    if (item.deliveryStatus === 'opened' || item.deliveryStatus === 'delivered' || item.deliveryStatus === 'ignored') {
      return item
    }
    return {
      ...item,
      deliveryStatus: 'expired',
      failedAt: item.failedAt,
      updatedBy: 'ProactiveOutbox.markExpired',
      ...(Date.parse(now) >= Date.parse(item.expiresAt) ? { error: item.error ?? 'outbox item expired' } : {}),
    }
  }

  markIgnored(item: ProactiveOutboxItem, now: string): ProactiveOutboxItem {
    if (item.deliveryStatus === 'opened' || item.deliveryStatus === 'ignored') {
      return item
    }
    if (item.deliveryStatus === 'failed' || item.deliveryStatus === 'expired') {
      return item
    }
    return {
      ...item,
      deliveryStatus: 'ignored',
      ignoredAt: item.ignoredAt ?? now,
      shownAt: item.shownAt ?? item.deliveredAt ?? now,
      updatedBy: 'ProactiveOutbox.markIgnored',
    }
  }
}
