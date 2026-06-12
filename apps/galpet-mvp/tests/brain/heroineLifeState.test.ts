import { describe, expect, it } from 'vitest'

import { HeroineLifeStateResolver } from '../../src/brain/HeroineLifeStateResolver'
import { createDefaultRelationshipState, type HerDayEvent } from '../../src/domain/types'

describe('HeroineLifeStateResolver', () => {
  it('derives the current heroine life state from the active day event with provenance', () => {
    const now = '2026-06-11T06:30:00.000Z'
    const resolver = new HeroineLifeStateResolver()
    const events: HerDayEvent[] = [
      {
        id: 'event_cafe_photo',
        title: '甜品店试新品',
        summary: '她在甜品店点了草莓芭菲，想拍一张近景自拍给用户看。',
        timeWindow: {
          start: '2026-06-11T06:00:00.000Z',
          end: '2026-06-11T07:00:00.000Z',
        },
        mood: 'bright',
        tags: ['dessert', 'location:cafe', 'body:okay'],
        contactDesire: 0.78,
        interruptionRisk: 0.18,
        memoryAnchors: ['mem_like_dessert'],
        mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
        status: 'active',
        origin: 'ai_generated',
        sourceRunId: 'prompt_day_planning_001',
      },
    ]

    const state = resolver.resolve({
      now,
      dayEvents: events,
      relationship: { ...createDefaultRelationshipState(now), mood: 'bright' },
    })

    expect(state).toMatchObject({
      id: 'life_state_current',
      currentActivity: '甜品店试新品',
      location: 'cafe',
      mood: 'bright',
      energy: 'normal',
      bodyState: 'okay',
      availability: 'available',
      activeEventId: 'event_cafe_photo',
      mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
      origin: 'ai_generated',
      sourceRunId: 'prompt_day_planning_001',
      createdBy: 'HeroineLifeStateResolver',
    })
    expect(state.contextIds).toEqual(['event_cafe_photo', 'mem_like_dessert'])
  })

  it('falls back to a quiet idle state when no event is active', () => {
    const now = '2026-06-11T23:30:00.000Z'
    const resolver = new HeroineLifeStateResolver()

    const state = resolver.resolve({
      now,
      dayEvents: [],
      relationship: createDefaultRelationshipState(now),
    })

    expect(state).toMatchObject({
      currentActivity: '安静待机',
      location: 'room',
      mood: 'calm',
      energy: 'low',
      availability: 'quiet',
      contextIds: [],
      origin: 'runtime_chat',
    })
  })

  it('prefers structured day-event location and availability over text inference', () => {
    const now = '2026-06-11T10:30:00.000Z'
    const resolver = new HeroineLifeStateResolver()

    const state = resolver.resolve({
      now,
      dayEvents: [makeLifeEvent({
        id: 'event_structured_focus',
        title: '上午处理事情',
        summary: '她正在专心做自己的安排。',
        timeWindow: { start: '2026-06-11T09:00:00.000Z', end: '2026-06-11T12:00:00.000Z' },
        location: 'library',
        availability: 'busy',
        activityType: 'study',
        contactDesire: 0.76,
        interruptionRisk: 0.12,
        tags: ['source:her_day', 'focus'],
      })],
      relationship: createDefaultRelationshipState(now),
    })

    expect(state).toMatchObject({
      currentActivity: '上午处理事情',
      location: 'library',
      availability: 'busy',
      activeEventId: 'event_structured_focus',
    })
  })

  it('keeps enteredAt while the same activity continues and records transitions when the activity changes', () => {
    const resolver = new HeroineLifeStateResolver()
    const first = resolver.resolve({
      now: '2026-06-11T06:10:00.000Z',
      dayEvents: [makeLifeEvent({
        id: 'event_cafe',
        title: '甜品店试新品',
        timeWindow: { start: '2026-06-11T06:00:00.000Z', end: '2026-06-11T07:00:00.000Z' },
      })],
      relationship: createDefaultRelationshipState('2026-06-11T06:10:00.000Z'),
    })
    const continuing = resolver.resolve({
      now: '2026-06-11T06:40:00.000Z',
      dayEvents: [makeLifeEvent({
        id: 'event_cafe',
        title: '甜品店试新品',
        timeWindow: { start: '2026-06-11T06:00:00.000Z', end: '2026-06-11T07:00:00.000Z' },
      })],
      relationship: createDefaultRelationshipState('2026-06-11T06:40:00.000Z'),
      previousState: first,
    })
    const changed = resolver.resolve({
      now: '2026-06-11T07:30:00.000Z',
      dayEvents: [makeLifeEvent({
        id: 'event_walk',
        title: '放学路上散步',
        timeWindow: { start: '2026-06-11T07:10:00.000Z', end: '2026-06-11T08:00:00.000Z' },
        tags: ['location:outside'],
      })],
      relationship: createDefaultRelationshipState('2026-06-11T07:30:00.000Z'),
      previousState: continuing,
    })

    expect(first).toMatchObject({
      enteredAt: '2026-06-11T06:10:00.000Z',
      transitionReason: 'day_event_started',
    })
    expect(continuing).toMatchObject({
      enteredAt: '2026-06-11T06:10:00.000Z',
      transitionReason: 'day_event_continues',
      previousStateId: 'life_state_current',
    })
    expect(changed).toMatchObject({
      enteredAt: '2026-06-11T07:30:00.000Z',
      activeEventId: 'event_walk',
      location: 'outside',
      transitionReason: 'day_event_changed',
      previousStateId: 'life_state_current',
    })
  })

  it('lowers energy and availability when a fragile body state continues late at night', () => {
    const resolver = new HeroineLifeStateResolver()

    const state = resolver.resolve({
      now: '2026-06-11T23:20:00.000Z',
      dayEvents: [makeLifeEvent({
        id: 'event_late_notes',
        title: '睡前整理便签',
        timeWindow: { start: '2026-06-11T22:40:00.000Z', end: '2026-06-11T23:50:00.000Z' },
        tags: ['location:room', 'body:fragile'],
        contactDesire: 0.72,
        interruptionRisk: 0.2,
      })],
      relationship: createDefaultRelationshipState('2026-06-11T23:20:00.000Z'),
    })

    expect(state).toMatchObject({
      currentActivity: '睡前整理便签',
      bodyState: 'fragile',
      energy: 'low',
      availability: 'quiet',
      transitionReason: 'day_event_started',
    })
  })

  it('keeps a suppressed state quiet until the recovery window has passed', () => {
    const resolver = new HeroineLifeStateResolver()
    const ignoredState = resolver.resolve({
      now: '2026-06-11T17:00:00.000Z',
      dayEvents: [makeLifeEvent({
        id: 'event_walk',
        title: '放学路上散步',
        timeWindow: { start: '2026-06-11T16:30:00.000Z', end: '2026-06-11T18:00:00.000Z' },
        tags: ['location:outside'],
      })],
      relationship: createDefaultRelationshipState('2026-06-11T17:00:00.000Z'),
    })
    const suppressed = {
      ...ignoredState,
      mood: 'calm',
      availability: 'quiet' as const,
      transitionReason: 'proactive_ignored' as const,
      suppressedUntil: '2026-06-11T17:30:00.000Z',
      emotionalValence: 0.35,
      proactiveDesire: 0.12,
    }

    const stillQuiet = resolver.resolve({
      now: '2026-06-11T17:20:00.000Z',
      dayEvents: [makeLifeEvent({
        id: 'event_walk',
        title: '放学路上散步',
        timeWindow: { start: '2026-06-11T16:30:00.000Z', end: '2026-06-11T18:00:00.000Z' },
        tags: ['location:outside'],
      })],
      relationship: createDefaultRelationshipState('2026-06-11T17:20:00.000Z'),
      previousState: suppressed,
    })
    const recovered = resolver.resolve({
      now: '2026-06-11T17:45:00.000Z',
      dayEvents: [makeLifeEvent({
        id: 'event_walk',
        title: '放学路上散步',
        timeWindow: { start: '2026-06-11T16:30:00.000Z', end: '2026-06-11T18:00:00.000Z' },
        tags: ['location:outside'],
      })],
      relationship: createDefaultRelationshipState('2026-06-11T17:45:00.000Z'),
      previousState: stillQuiet,
    })

    expect(stillQuiet).toMatchObject({
      availability: 'quiet',
      mood: 'calm',
      transitionReason: 'suppression_continues',
      suppressedUntil: '2026-06-11T17:30:00.000Z',
      emotionalValence: 0.35,
      proactiveDesire: 0.12,
    })
    expect(recovered).toMatchObject({
      availability: 'available',
      transitionReason: 'recovered_from_suppression',
    })
    expect(recovered.suppressedUntil).toBeUndefined()
    expect(recovered.proactiveDesire).toBeGreaterThan(stillQuiet.proactiveDesire ?? 0)
  })
})

function makeLifeEvent(overrides: Partial<HerDayEvent> = {}): HerDayEvent {
  return {
    id: 'event_life',
    title: '日常片段',
    summary: '她正在过自己的日常。',
    timeWindow: { start: '2026-06-11T06:00:00.000Z', end: '2026-06-11T07:00:00.000Z' },
    mood: 'bright',
    tags: ['location:dessert_shop', 'body:okay'],
    contactDesire: 0.7,
    interruptionRisk: 0.2,
    memoryAnchors: [],
    mediaIntents: [],
    status: 'active',
    origin: 'ai_generated',
    ...overrides,
  }
}
