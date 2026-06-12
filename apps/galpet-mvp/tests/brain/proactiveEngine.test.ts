import { describe, expect, it } from 'vitest'

import { ProactiveEngine } from '../../src/brain/ProactiveEngine'
import { createDefaultRelationshipState } from '../../src/domain/types'

describe('ProactiveEngine', () => {
  it('does not create a strong proactive candidate without a real HerDayEvent', () => {
    const engine = new ProactiveEngine()

    const result = engine.evaluate({
      now: '2026-06-09T16:55:00.000Z',
      events: [],
      relationship: createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      recentCandidateCount: 0,
      recentIgnoredCount: 0,
      quietHours: { enabled: false },
    })

    expect(result.bestCandidate).toBeUndefined()
    expect(result.candidates).toEqual([])
    expect(result.reason).toBe('no_day_events')
  })

  it('scores arbitrary day events instead of relying on scene-specific routes', () => {
    const engine = new ProactiveEngine()

    const result = engine.evaluate({
      now: '2026-06-09T16:55:00.000Z',
      events: [
        {
          id: 'event_walk_1',
          title: '傍晚散步',
          summary: '她傍晚想出去走走。',
          timeWindow: {
            start: '2026-06-09T16:30:00.000Z',
            end: '2026-06-09T18:00:00.000Z',
          },
          mood: 'gentle',
          tags: ['walk'],
          contactDesire: 0.88,
          interruptionRisk: 0.18,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'active',
        },
      ],
      relationship: {
        ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
        trust: 30,
        familiarity: 20,
        stage: 'friend',
      },
      recentCandidateCount: 0,
      recentIgnoredCount: 0,
      quietHours: { enabled: false },
    })

    expect(result.bestCandidate).toMatchObject({
      eventId: 'event_walk_1',
      reason: 'event_contact_desire',
      status: 'candidate',
    })
    expect(result.bestCandidate?.score).toBeGreaterThan(0.5)
  })

  it('can create a candidate shortly before a planned event starts', () => {
    const engine = new ProactiveEngine()

    const result = engine.evaluate({
      now: '2026-06-09T16:55:00.000Z',
      events: [
        {
          id: 'event_exam_1',
          title: '晚间小测',
          summary: '她二十五分钟后要去参加小测。',
          timeWindow: {
            start: '2026-06-09T17:20:00.000Z',
            end: '2026-06-09T18:10:00.000Z',
          },
          mood: 'nervous',
          tags: ['exam'],
          contactDesire: 0.84,
          interruptionRisk: 0.18,
          memoryAnchors: ['memory_exam'],
          mediaIntents: [],
          status: 'planned',
        },
      ],
      relationship: createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      recentCandidateCount: 0,
      recentIgnoredCount: 0,
      quietHours: { enabled: false },
    })

    expect(result.reason).toBe('candidate_ready')
    expect(result.diagnostics).toMatchObject({ eligibleEventCount: 1 })
    expect(result.bestCandidate).toMatchObject({
      eventId: 'event_exam_1',
      status: 'candidate',
      why: {
        eventStatus: 'planned',
        eventTitle: '晚间小测',
      },
    })
  })

  it('explains why a candidate is ready using event, relationship, cooldown, and ignored-message factors', () => {
    const engine = new ProactiveEngine()

    const result = engine.evaluate({
      now: '2026-06-09T16:55:00.000Z',
      events: [
        {
          id: 'event_walk_1',
          title: '傍晚散步',
          summary: '她傍晚想出去走走。',
          timeWindow: {
            start: '2026-06-09T16:30:00.000Z',
            end: '2026-06-09T18:00:00.000Z',
          },
          mood: 'gentle',
          tags: ['walk'],
          contactDesire: 0.88,
          interruptionRisk: 0.18,
          memoryAnchors: ['memory_rain'],
          mediaIntents: [],
          status: 'active',
        },
      ],
      relationship: {
        ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
        trust: 30,
        familiarity: 20,
        stage: 'friend',
      },
      recentCandidateCount: 1,
      recentIgnoredCount: 1,
      quietHours: { enabled: false },
    })

    expect(result.diagnostics).toMatchObject({
      reason: 'candidate_ready',
      quietHoursBlocked: false,
      eventCount: 1,
      eligibleEventCount: 1,
    })
    expect(result.bestCandidate?.why).toMatchObject({
      eventTitle: '傍晚散步',
      contactDesire: 0.88,
      interruptionRisk: 0.18,
      relationshipBoost: 0.125,
      cooldownPenalty: 0.12,
      ignoredPenalty: 0.18,
      scoreFormula: 'contactDesire - interruptionRisk + relationshipBoost - cooldownPenalty - ignoredPenalty',
      memoryAnchorCount: 1,
    })
    expect(result.bestCandidate?.why.summary).toContain('傍晚散步')
  })

  it('records proactive source, score factors, blocked reasons, and final decisions for every evaluated candidate', () => {
    const engine = new ProactiveEngine()

    const result = engine.evaluate({
      now: '2026-06-09T20:30:00.000Z',
      events: [
        {
          id: 'event_weather_rain',
          title: '明早下雨提醒',
          summary: '用户明早出门前可能需要带伞。',
          timeWindow: {
            start: '2026-06-09T20:00:00.000Z',
            end: '2026-06-09T21:30:00.000Z',
          },
          mood: 'gentle',
          tags: ['source:weather', 'rain'],
          contactDesire: 0.9,
          interruptionRisk: 0.1,
          memoryAnchors: ['env_rain_tomorrow', 'user_schedule_commute'],
          mediaIntents: [],
          status: 'active',
        },
        {
          id: 'event_family_story',
          title: '原生家庭深聊',
          summary: '她想聊一点更深的家庭记忆。',
          timeWindow: {
            start: '2026-06-09T20:00:00.000Z',
            end: '2026-06-09T21:30:00.000Z',
          },
          mood: 'shy',
          tags: ['source:story_arc', 'stage:close'],
          contactDesire: 0.95,
          interruptionRisk: 0.06,
          memoryAnchors: ['story_origin_family', 'nagisa_019_discovering_old_guilt'],
          mediaIntents: [],
          status: 'active',
        },
      ],
      relationship: {
        ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
        stage: 'friend',
        trust: 42,
        familiarity: 34,
      },
      recentCandidateCount: 1,
      recentIgnoredCount: 0,
      quietHours: { enabled: false },
    })

    expect(result.reason).toBe('candidate_ready')
    expect(result.bestCandidate).toMatchObject({
      eventId: 'event_weather_rain',
      sourceId: 'weather',
      contextIds: ['env_rain_tomorrow', 'user_schedule_commute'],
      finalDecision: 'ready',
      blockedReasons: [],
      scoreBreakdown: [
        { factorId: 'contact_desire', value: 0.9 },
        { factorId: 'interruption_risk', value: -0.1 },
        { factorId: 'relationship_boost', value: 0.19 },
        { factorId: 'cooldown_penalty', value: -0.12 },
      ],
    })
    expect(result.bestCandidate?.decisionFactors).toEqual(expect.arrayContaining([
      expect.objectContaining({ factorId: 'contact_desire', scoreDelta: 0.9, blocked: false }),
      expect.objectContaining({ factorId: 'interruption_risk', scoreDelta: -0.1, blocked: false }),
      expect.objectContaining({ factorId: 'relationship_boost', scoreDelta: 0.19, blocked: false }),
      expect.objectContaining({ factorId: 'cooldown', scoreDelta: -0.12, blocked: false }),
    ]))
    expect(result.diagnostics?.candidateEvaluations).toMatchObject([
      {
        eventId: 'event_weather_rain',
        sourceId: 'weather',
        finalDecision: 'ready',
        contextIds: ['env_rain_tomorrow', 'user_schedule_commute'],
      },
      {
        eventId: 'event_family_story',
        sourceId: 'story_arc',
        finalDecision: 'blocked',
        blockedReasons: [
          {
            factorId: 'relationship_stage',
            reason: 'requires close relationship stage',
          },
        ],
      },
    ])
  })

  it('allows custom decision factors to block otherwise ready candidates', () => {
    const engine = new ProactiveEngine({
      decisionFactors: [
        {
          id: 'do_not_disturb_tag',
          label: '勿扰标签',
          evaluate({ event }) {
            const blocked = event.tags.includes('do-not-disturb')
            return {
              factorId: 'do_not_disturb_tag',
              label: '勿扰标签',
              scoreDelta: blocked ? -1 : 0,
              blocked,
              reason: blocked ? 'event tag says this source should not interrupt now' : 'event has no do-not-disturb tag',
              contextIds: event.memoryAnchors,
            }
          },
        },
      ],
    })

    const result = engine.evaluate({
      now: '2026-06-09T20:30:00.000Z',
      events: [
        {
          id: 'event_soft_checkin',
          title: '轻量关心',
          summary: '她想问问用户现在还好吗。',
          timeWindow: {
            start: '2026-06-09T20:00:00.000Z',
            end: '2026-06-09T21:30:00.000Z',
          },
          mood: 'gentle',
          tags: ['source:recent_chat', 'do-not-disturb'],
          contactDesire: 0.92,
          interruptionRisk: 0.08,
          memoryAnchors: ['message_recent'],
          mediaIntents: [],
          status: 'active',
        },
      ],
      relationship: {
        ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
        stage: 'friend',
        trust: 40,
        familiarity: 40,
      },
      recentCandidateCount: 0,
      recentIgnoredCount: 0,
      quietHours: { enabled: false },
    })

    expect(result.reason).toBe('no_eligible_events')
    expect(result.bestCandidate).toBeUndefined()
    expect(result.diagnostics?.candidateEvaluations).toEqual([
      expect.objectContaining({
        eventId: 'event_soft_checkin',
        finalDecision: 'blocked',
        decisionFactors: expect.arrayContaining([
          expect.objectContaining({ factorId: 'do_not_disturb_tag', blocked: true }),
        ]),
        blockedReasons: [
          expect.objectContaining({
            factorId: 'do_not_disturb_tag',
            label: '勿扰标签',
          }),
        ],
      }),
    ])
  })

  it('applies default profile, relationship, and story factors to proactive candidates', () => {
    const engine = new ProactiveEngine()

    const result = engine.evaluate({
      now: '2026-06-09T20:30:00.000Z',
      events: [
        {
          id: 'event_story_repeat',
          title: '再次聊原生家庭',
          summary: '她想再次聊已经聊过的原生家庭剧情。',
          timeWindow: {
            start: '2026-06-09T20:00:00.000Z',
            end: '2026-06-09T21:30:00.000Z',
          },
          mood: 'gentle',
          tags: ['source:story_arc', 'stage:friend', 'story:discussed'],
          contactDesire: 0.95,
          interruptionRisk: 0.05,
          memoryAnchors: ['story_origin_family'],
          mediaIntents: [],
          status: 'active',
        },
        {
          id: 'event_light_checkin',
          title: '轻量问候',
          summary: '她想轻轻问候用户。',
          timeWindow: {
            start: '2026-06-09T20:00:00.000Z',
            end: '2026-06-09T21:30:00.000Z',
          },
          mood: 'gentle',
          tags: ['source:recent_chat'],
          contactDesire: 0.62,
          interruptionRisk: 0.08,
          memoryAnchors: ['msg_recent'],
          mediaIntents: [],
          status: 'active',
        },
      ],
      relationship: {
        ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
        stage: 'friend',
        trust: 40,
        familiarity: 40,
      },
      userProfile: {
        id: 'profile',
        summary: '用户通常白天活跃。',
        interests: [],
        sensitivities: [],
        activeHours: { startHour: 9, endHour: 18 },
        updatedAt: '2026-06-09T08:00:00.000Z',
      },
      recentCandidateCount: 0,
      recentIgnoredCount: 0,
      quietHours: { enabled: false },
    })

    expect(result.reason).toBe('no_eligible_events')
    expect(result.diagnostics?.candidateEvaluations).toEqual(expect.arrayContaining([
      expect.objectContaining({
        eventId: 'event_story_repeat',
        finalDecision: 'blocked',
        decisionFactors: expect.arrayContaining([
          expect.objectContaining({ factorId: 'story_repeat_policy', blocked: true }),
          expect.objectContaining({ factorId: 'relationship_proactive_frequency', blocked: false }),
        ]),
      }),
      expect.objectContaining({
        eventId: 'event_light_checkin',
        finalDecision: 'blocked',
        decisionFactors: expect.arrayContaining([
          expect.objectContaining({ factorId: 'user_active_hours', blocked: true }),
          expect.objectContaining({ factorId: 'relationship_proactive_frequency', blocked: false }),
        ]),
      }),
    ]))
  })

  it('explains when quiet hours block proactive contact', () => {
    const engine = new ProactiveEngine()

    const result = engine.evaluate({
      now: '2026-06-09T23:30:00',
      events: [
        {
          id: 'event_night_1',
          title: '夜里想说话',
          summary: '她夜里想和用户说话。',
          timeWindow: {
            start: '2026-06-09T23:00:00',
            end: '2026-06-10T00:30:00',
          },
          mood: 'gentle',
          tags: ['night'],
          contactDesire: 0.9,
          interruptionRisk: 0.1,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'active',
        },
      ],
      relationship: createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      recentCandidateCount: 0,
      recentIgnoredCount: 0,
      quietHours: { enabled: true, startHour: 22, endHour: 7 },
    })

    expect(result.reason).toBe('quiet_hours')
    expect(result.diagnostics).toMatchObject({
      quietHoursBlocked: true,
      eligibleEventCount: 1,
      summary: 'quiet hours blocked proactive contact',
    })
  })

  it('blocks close-stage proactive events when the relationship is still a stranger', () => {
    const engine = new ProactiveEngine()

    const result = engine.evaluate({
      now: '2026-06-09T20:30:00.000Z',
      events: [
        {
          id: 'event_private_call',
          title: '睡前私密通话',
          summary: '她很想在睡前和用户说一点更亲近的话。',
          timeWindow: {
            start: '2026-06-09T20:00:00.000Z',
            end: '2026-06-09T21:30:00.000Z',
          },
          mood: 'shy',
          tags: ['night', 'stage:close'],
          contactDesire: 0.96,
          interruptionRisk: 0.05,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'active',
        },
      ],
      relationship: createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      recentCandidateCount: 0,
      recentIgnoredCount: 0,
      quietHours: { enabled: false },
    })

    expect(result.bestCandidate).toBeUndefined()
    expect(result.candidates).toEqual([])
    expect(result.reason).toBe('relationship_stage_blocked')
    expect(result.diagnostics).toMatchObject({
      reason: 'relationship_stage_blocked',
      eligibleEventCount: 1,
      summary: 'relationship stage blocked proactive contact',
    })
  })

  it('blocks an otherwise eligible event when the user recently dismissed that same event', () => {
    const engine = new ProactiveEngine()

    const result = engine.evaluate({
      now: '2026-06-09T16:55:00.000Z',
      events: [
        {
          id: 'event_walk_1',
          title: '傍晚散步',
          summary: '她傍晚想出去走走。',
          timeWindow: {
            start: '2026-06-09T16:30:00.000Z',
            end: '2026-06-09T18:00:00.000Z',
          },
          mood: 'gentle',
          tags: ['walk'],
          contactDesire: 0.95,
          interruptionRisk: 0.05,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'active',
        },
      ],
      relationship: createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      recentCandidateCount: 0,
      recentIgnoredCount: 1,
      recentlyDismissedEventIds: ['event_walk_1'],
      quietHours: { enabled: false },
    })

    expect(result).toMatchObject({
      candidates: [],
      reason: 'recently_dismissed_event',
      diagnostics: {
        summary: 'recently dismissed event blocked proactive contact',
        eligibleEventCount: 0,
      },
    })
  })

  it('blocks an otherwise eligible event when that same event was recently completed', () => {
    const engine = new ProactiveEngine()

    const result = engine.evaluate({
      now: '2026-06-09T16:55:00.000Z',
      events: [
        {
          id: 'event_walk_1',
          title: '傍晚散步',
          summary: '她傍晚想出去走走。',
          timeWindow: {
            start: '2026-06-09T16:30:00.000Z',
            end: '2026-06-09T18:00:00.000Z',
          },
          mood: 'gentle',
          tags: ['walk'],
          contactDesire: 0.95,
          interruptionRisk: 0.05,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'active',
        },
      ],
      relationship: createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      recentCandidateCount: 1,
      recentIgnoredCount: 0,
      recentlyCompletedEventIds: ['event_walk_1'],
      quietHours: { enabled: false },
    })

    expect(result).toMatchObject({
      candidates: [],
      reason: 'recently_completed_event',
      diagnostics: {
        summary: 'recently completed event blocked proactive contact',
        eligibleEventCount: 0,
      },
    })
  })

  it('uses heroine life state to lower or block proactive contact when she is quiet or fragile', () => {
    const engine = new ProactiveEngine()

    const result = engine.evaluate({
      now: '2026-06-09T23:20:00.000Z',
      events: [
        {
          id: 'event_late_photo',
          title: '睡前想发照片',
          summary: '她睡前有点想发一张照片。',
          timeWindow: {
            start: '2026-06-09T23:00:00.000Z',
            end: '2026-06-10T00:00:00.000Z',
          },
          mood: 'gentle',
          tags: ['source:media_intent', 'selfie'],
          contactDesire: 0.86,
          interruptionRisk: 0.08,
          memoryAnchors: ['life_state_current'],
          mediaIntents: [{ kind: 'photo', description: '睡前便签旁边的自拍' }],
          status: 'active',
        },
      ],
      heroineLifeState: {
        id: 'life_state_current',
        currentActivity: '睡前整理便签',
        location: 'room',
        mood: 'calm',
        energy: 'low',
        bodyState: 'fragile',
        availability: 'quiet',
        activeEventId: 'event_late_photo',
        contextIds: ['event_late_photo'],
        mediaIntents: [{ kind: 'photo', description: '睡前便签旁边的自拍' }],
        enteredAt: '2026-06-09T23:00:00.000Z',
        updatedAt: '2026-06-09T23:20:00.000Z',
        transitionReason: 'day_event_started',
      },
      relationship: {
        ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
        stage: 'friend',
        trust: 40,
        familiarity: 40,
      },
      recentCandidateCount: 0,
      recentIgnoredCount: 0,
      quietHours: { enabled: false },
    })

    expect(result.reason).toBe('no_eligible_events')
    expect(result.diagnostics?.candidateEvaluations).toEqual([
      expect.objectContaining({
        eventId: 'event_late_photo',
        finalDecision: 'blocked',
        decisionFactors: expect.arrayContaining([
          expect.objectContaining({
            factorId: 'heroine_life_state',
            blocked: true,
            scoreDelta: -0.5,
          }),
        ]),
        blockedReasons: [
          expect.objectContaining({ factorId: 'heroine_life_state', label: '角色生活状态' }),
        ],
      }),
    ])
  })
})
