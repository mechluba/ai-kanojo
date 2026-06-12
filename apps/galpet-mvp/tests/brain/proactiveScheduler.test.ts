import { describe, expect, it } from 'vitest'

import { ProactiveScheduler } from '../../src/brain/ProactiveScheduler'
import type { ProactiveEngineResult } from '../../src/brain/ProactiveEngine'

const tickResult: ProactiveEngineResult = {
  candidates: [],
  reason: 'no_day_events',
  diagnostics: {
    reason: 'no_day_events',
    summary: 'no day events available for proactive contact',
    eventCount: 0,
    eligibleEventCount: 0,
    quietHoursBlocked: false,
    recentCandidateCount: 0,
    recentIgnoredCount: 0,
  },
}

describe('ProactiveScheduler', () => {
  it('runs the first due tick and exposes next run time', async () => {
    const scheduler = new ProactiveScheduler({ intervalMs: 15 * 60 * 1000 })
    const calls: string[] = []

    const run = await scheduler.runDue({
      now: '2026-06-09T10:00:00.000Z',
      trigger: 'startup',
      tick: async (now) => {
        calls.push(now)
        return tickResult
      },
    })

    expect(run).toMatchObject({
      status: 'ran',
      trigger: 'startup',
      lastRunAt: '2026-06-09T10:00:00.000Z',
      nextRunAt: '2026-06-09T10:15:00.000Z',
    })
    expect(calls).toEqual(['2026-06-09T10:00:00.000Z'])
  })

  it('skips ticks during cooldown and runs again after the interval', async () => {
    const scheduler = new ProactiveScheduler({ intervalMs: 15 * 60 * 1000 })
    let calls = 0
    const tick = async () => {
      calls += 1
      return tickResult
    }

    await scheduler.runDue({ now: '2026-06-09T10:00:00.000Z', trigger: 'startup', tick })
    const skipped = await scheduler.runDue({ now: '2026-06-09T10:10:00.000Z', trigger: 'interval', tick })
    const ran = await scheduler.runDue({ now: '2026-06-09T10:15:00.000Z', trigger: 'interval', tick })

    expect(skipped).toMatchObject({
      status: 'skipped',
      reason: 'cooldown',
      nextRunAt: '2026-06-09T10:15:00.000Z',
    })
    expect(ran.status).toBe('ran')
    expect(calls).toBe(2)
  })

  it('hydrates the last run time so reloads keep scheduler cooldown', async () => {
    const scheduler = new ProactiveScheduler({
      intervalMs: 15 * 60 * 1000,
      lastRunAt: '2026-06-09T10:00:00.000Z',
    })
    let calls = 0

    const skipped = await scheduler.runDue({
      now: '2026-06-09T10:05:00.000Z',
      trigger: 'startup',
      tick: async () => {
        calls += 1
        return tickResult
      },
    })

    expect(skipped).toMatchObject({
      status: 'skipped',
      reason: 'cooldown',
      lastRunAt: '2026-06-09T10:00:00.000Z',
      nextRunAt: '2026-06-09T10:15:00.000Z',
    })
    expect(calls).toBe(0)
  })

  it('can hydrate the last run time after construction', async () => {
    const scheduler = new ProactiveScheduler({ intervalMs: 15 * 60 * 1000 })
    scheduler.hydrateLastRunAt('2026-06-09T10:00:00.000Z')

    const snapshot = scheduler.getSnapshot('2026-06-09T10:05:00.000Z')

    expect(snapshot).toMatchObject({
      lastRunAt: '2026-06-09T10:00:00.000Z',
      nextRunAt: '2026-06-09T10:15:00.000Z',
      due: false,
    })
  })

  it('resets hydrated cooldown when local product state is cleared', () => {
    const scheduler = new ProactiveScheduler({
      intervalMs: 15 * 60 * 1000,
      lastRunAt: '2026-06-09T10:00:00.000Z',
    })

    scheduler.reset()

    expect(scheduler.getSnapshot('2026-06-09T10:05:00.000Z')).toMatchObject({
      due: true,
      inFlight: false,
      lastRunAt: undefined,
      nextRunAt: undefined,
    })
  })

  it('does not start another tick while one is already in flight', async () => {
    const scheduler = new ProactiveScheduler({ intervalMs: 15 * 60 * 1000 })
    let release: (value: ProactiveEngineResult) => void = () => undefined
    const first = scheduler.runDue({
      now: '2026-06-09T10:00:00.000Z',
      trigger: 'startup',
      tick: () =>
        new Promise<ProactiveEngineResult>((resolve) => {
          release = resolve
        }),
    })

    const skipped = await scheduler.runDue({
      now: '2026-06-09T10:00:01.000Z',
      trigger: 'interval',
      tick: async () => tickResult,
    })

    release(tickResult)
    await first

    expect(skipped).toMatchObject({
      status: 'skipped',
      reason: 'in_flight',
    })
  })
})
