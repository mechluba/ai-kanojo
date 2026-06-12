import type { IsoDateTime, ProactiveOutboxItem } from '../domain/types'
import type { StorageAdapter } from '../storage/StorageAdapter'
import { ProactiveOutbox } from './ProactiveOutbox'

export type ProactiveOutboxDeliveryResult = {
  status: 'delivered' | 'failed'
  detail?: string
  error?: string
}

export type ProactiveOutboxDeliveryAdapter = {
  deliver(item: ProactiveOutboxItem): Promise<ProactiveOutboxDeliveryResult>
}

export type ProactiveOutboxDeliveryRun = {
  deliveredItems: ProactiveOutboxItem[]
  failedItems: ProactiveOutboxItem[]
  expiredItems: ProactiveOutboxItem[]
}

export class ProactiveOutboxDelivery {
  private readonly storage: StorageAdapter
  private readonly outbox: ProactiveOutbox

  constructor(options: {
    storage: StorageAdapter
    outbox?: ProactiveOutbox
  }) {
    this.storage = options.storage
    this.outbox = options.outbox ?? new ProactiveOutbox()
  }

  async deliverPending(input: {
    now: IsoDateTime
    adapter: ProactiveOutboxDeliveryAdapter
  }): Promise<ProactiveOutboxDeliveryRun> {
    const items = await this.storage.proactiveOutboxItems.list()
    const dueItems = items
      .filter((item) => item.deliveryStatus === 'pending')
      .filter((item) => Date.parse(item.scheduledFor) <= Date.parse(input.now))
    const deliveredItems: ProactiveOutboxItem[] = []
    const failedItems: ProactiveOutboxItem[] = []
    const expiredItems: ProactiveOutboxItem[] = []

    for (const item of dueItems) {
      if (Date.parse(item.expiresAt) <= Date.parse(input.now)) {
        const expired = this.outbox.markExpired(item, input.now)
        await this.storage.proactiveOutboxItems.save(expired)
        expiredItems.push(expired)
        continue
      }

      try {
        const result = await input.adapter.deliver(item)
        if (result.status === 'delivered') {
          const delivered = this.outbox.markDelivered(item, input.now)
          await this.storage.proactiveOutboxItems.save(delivered)
          deliveredItems.push(delivered)
          continue
        }
        const failed = this.outbox.markFailed(item, input.now, result.error ?? result.detail ?? 'delivery failed')
        await this.storage.proactiveOutboxItems.save(failed)
        failedItems.push(failed)
      } catch (error) {
        const failed = this.outbox.markFailed(
          item,
          input.now,
          error instanceof Error ? error.message : 'delivery failed',
        )
        await this.storage.proactiveOutboxItems.save(failed)
        failedItems.push(failed)
      }
    }

    return { deliveredItems, failedItems, expiredItems }
  }
}
