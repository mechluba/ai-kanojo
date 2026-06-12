import { describe, expect, it } from 'vitest'

import { WebPlatformAdapter } from '../../src/platform/WebPlatformAdapter'
import type { HerDayEvent, ProactiveCandidate } from '../../src/domain/types'

describe('WebPlatformAdapter', () => {
  it('maps the newest shown proactive candidate into an in-app prompt view', () => {
    const adapter = new WebPlatformAdapter()

    const prompt = adapter.selectInAppPrompt({
      candidates: [
        shownCandidate({
          id: 'candidate_old',
          eventId: 'event_old',
          createdAt: '2026-06-09T16:00:00.000Z',
          teaser: '早一点的消息。',
        }),
        shownCandidate({
          id: 'candidate_new',
          eventId: 'event_walk',
          createdAt: '2026-06-09T16:55:00.000Z',
          teaser: '傍晚有点想和你说说话。',
          why: {
            eventTitle: '傍晚散步',
            eventStatus: 'active',
            contactDesire: 0.9,
            interruptionRisk: 0.1,
            relationshipBoost: 0.04,
            cooldownPenalty: 0,
            ignoredPenalty: 0,
            scoreFormula: 'contactDesire - interruptionRisk + relationshipBoost - cooldownPenalty - ignoredPenalty',
            memoryAnchorCount: 1,
            summary: '傍晚散步触发主动消息。',
          },
        }),
      ],
      events: [
        dayEvent({ id: 'event_old', title: '午后读书' }),
        dayEvent({ id: 'event_walk', title: '傍晚散步' }),
      ],
    })

    expect(prompt).toEqual({
      id: 'prompt_candidate_new',
      channel: 'in_app',
      candidateId: 'candidate_new',
      eventId: 'event_walk',
      heroineName: '海子姐',
      status: 'shown',
      title: '傍晚散步',
      body: '傍晚有点想和你说说话。',
      reason: 'event_contact_desire',
      explanation: {
        eventTitle: '傍晚散步',
        eventStatus: 'active',
        contactDesire: 0.9,
        interruptionRisk: 0.1,
        relationshipBoost: 0.04,
        cooldownPenalty: 0,
        ignoredPenalty: 0,
        scoreFormula: 'contactDesire - interruptionRisk + relationshipBoost - cooldownPenalty - ignoredPenalty',
        memoryAnchorCount: 1,
        summary: '傍晚散步触发主动消息。',
      },
      createdAt: '2026-06-09T16:55:00.000Z',
      deepLink: {
        route: 'galpet://proactive/candidates/candidate_new',
        candidateId: 'candidate_new',
        eventId: 'event_walk',
      },
      canOpen: true,
      canDismiss: true,
    })
  })

  it('does not surface hidden, completed, expired, or dismissed candidates as prompts', () => {
    const adapter = new WebPlatformAdapter()

    const prompt = adapter.selectInAppPrompt({
      candidates: [
        shownCandidate({ id: 'candidate_1', status: 'candidate' }),
        shownCandidate({ id: 'candidate_2', status: 'completed' }),
        shownCandidate({ id: 'candidate_3', status: 'expired' }),
        shownCandidate({ id: 'candidate_4', status: 'dismissed' }),
      ],
      events: [dayEvent()],
    })

    expect(prompt).toBeUndefined()
  })

  it('does not surface prompts for terminal day events', () => {
    const adapter = new WebPlatformAdapter()

    for (const status of ['dismissed', 'done'] as const) {
      const prompt = adapter.selectInAppPrompt({
        candidates: [
          shownCandidate({
            id: `candidate_shown_${status}`,
            eventId: `event_${status}`,
            status: 'shown',
          }),
          shownCandidate({
            id: `candidate_opened_${status}`,
            eventId: `event_${status}`,
            status: 'opened',
          }),
        ],
        events: [dayEvent({ id: `event_${status}`, status })],
      })

      expect(prompt).toBeUndefined()
    }
  })

  it('keeps opened prompts visible but not dismissible', () => {
    const adapter = new WebPlatformAdapter()

    const prompt = adapter.selectInAppPrompt({
      candidates: [shownCandidate({ status: 'opened' })],
      events: [dayEvent()],
    })

    expect(prompt).toMatchObject({
      status: 'opened',
      canOpen: false,
      canDismiss: false,
    })
  })

  it('prefers an openable shown prompt over an opened prompt', () => {
    const adapter = new WebPlatformAdapter()

    const prompt = adapter.selectInAppPrompt({
      candidates: [
        shownCandidate({
          id: 'candidate_opened',
          status: 'opened',
          createdAt: '2026-06-09T17:00:00.000Z',
          teaser: '已经打开过的通知。',
        }),
        shownCandidate({
          id: 'candidate_waiting',
          status: 'shown',
          createdAt: '2026-06-09T16:55:00.000Z',
          teaser: '还在等你打开的新通知。',
        }),
      ],
      events: [dayEvent()],
    })

    expect(prompt).toMatchObject({
      candidateId: 'candidate_waiting',
      status: 'shown',
      body: '还在等你打开的新通知。',
      canOpen: true,
      canDismiss: true,
    })
  })
})

function shownCandidate(overrides: Partial<ProactiveCandidate> = {}): ProactiveCandidate {
  return {
    id: 'candidate_1',
    eventId: 'event_walk',
    score: 0.72,
    reason: 'event_contact_desire',
    risk: 0.1,
    teaser: '她有件事想告诉你。',
    status: 'shown',
    createdAt: '2026-06-09T16:55:00.000Z',
    ...overrides,
  }
}

function dayEvent(overrides: Partial<HerDayEvent> = {}): HerDayEvent {
  return {
    id: 'event_walk',
    title: '傍晚散步',
    summary: '她想在傍晚出门走走。',
    timeWindow: {
      start: '2026-06-09T16:30:00.000Z',
      end: '2026-06-09T18:00:00.000Z',
    },
    mood: 'gentle',
    tags: ['walk'],
    contactDesire: 0.9,
    interruptionRisk: 0.1,
    memoryAnchors: [],
    mediaIntents: [],
    status: 'active',
    ...overrides,
  }
}
