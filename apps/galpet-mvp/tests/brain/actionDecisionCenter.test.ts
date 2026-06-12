import { describe, expect, it } from 'vitest'

import { ActionDecisionCenter } from '../../src/brain/ActionDecisionCenter'
import { createDefaultRelationshipState, type ProactiveCandidate } from '../../src/domain/types'

describe('ActionDecisionCenter', () => {
  it('plans a visible reply action for ordinary user chat', () => {
    const center = new ActionDecisionCenter()

    const decision = center.decidePassiveReply({
      now: '2026-06-09T08:00:00.000Z',
      text: '感觉大家都在往前走，只有我一直停在原地。',
      relationship: createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      recentMessages: [],
    })

    expect(decision).toMatchObject({
      phase: 'passive_reply',
      action: 'reply_text',
      toolName: 'reply',
      reason: '用户给出了可回应内容，需要生成一条可见角色回复。',
    })
    expect(decision.factors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ factorId: 'input_content', outcome: 'pass' }),
        expect.objectContaining({ factorId: 'relationship_stage', outcome: 'info' }),
      ]),
    )
  })

  it('can plan wait instead of immediate reply when the user appears unfinished', () => {
    const center = new ActionDecisionCenter()

    const decision = center.decidePassiveReply({
      now: '2026-06-09T08:00:00.000Z',
      text: '我想说一个事，但是...',
      relationship: createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      recentMessages: [],
    })

    expect(decision).toMatchObject({
      phase: 'passive_reply',
      action: 'wait',
      toolName: 'wait',
      reason: '用户消息像还没说完，先等待补充比立刻接话更自然。',
    })
    expect(decision.arguments).toMatchObject({ seconds: 20 })
  })

  it('turns a ready proactive candidate into a visible teaser action without opening chat', () => {
    const center = new ActionDecisionCenter()
    const candidate: ProactiveCandidate = {
      id: 'candidate_event_dessert',
      eventId: 'event_dessert',
      sourceId: 'her_day',
      sourceLabel: '她的日程',
      contextIds: ['event_dessert'],
      score: 0.84,
      reason: 'event_contact_desire',
      risk: 0.12,
      teaser: '傍晚有点想和你说说话。',
      status: 'shown',
      createdAt: '2026-06-09T16:00:00.000Z',
    }

    const decision = center.decideProactiveTick({
      now: '2026-06-09T16:00:00.000Z',
      result: {
        reason: 'candidate_ready',
        candidates: [candidate],
        bestCandidate: candidate,
      },
    })

    expect(decision).toMatchObject({
      phase: 'proactive_tick',
      action: 'show_proactive_teaser',
      toolName: 'show_proactive_teaser',
      targetIds: ['candidate_event_dessert', 'event_dessert'],
    })
    expect(decision.factors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ factorId: 'proactive_reason', value: 'candidate_ready', outcome: 'pass' }),
      ]),
    )
  })

  it('does not claim a proactive teaser was shown when the candidate has no visible teaser', () => {
    const center = new ActionDecisionCenter()
    const candidate: ProactiveCandidate = {
      id: 'candidate_event_dessert',
      eventId: 'event_dessert',
      sourceId: 'her_day',
      sourceLabel: '她的日程',
      contextIds: ['event_dessert'],
      score: 0.84,
      reason: 'event_contact_desire',
      risk: 0.12,
      status: 'candidate',
      createdAt: '2026-06-09T16:00:00.000Z',
    }

    const decision = center.decideProactiveTick({
      now: '2026-06-09T16:00:00.000Z',
      result: {
        reason: 'candidate_ready',
        candidates: [candidate],
        bestCandidate: candidate,
      },
    })

    expect(decision).toMatchObject({
      phase: 'proactive_tick',
      action: 'no_action',
      toolName: 'no_action',
      reason: '主动候选还没有可展示提示，未向用户展示。',
    })
    expect(decision.factors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ factorId: 'proactive_teaser_visibility', outcome: 'block' }),
      ]),
    )
  })

  it('does not claim a proactive teaser was newly shown when the candidate is already opened', () => {
    const center = new ActionDecisionCenter()
    const candidate: ProactiveCandidate = {
      id: 'candidate_event_dessert',
      eventId: 'event_dessert',
      sourceId: 'her_day',
      sourceLabel: '她的日程',
      contextIds: ['event_dessert'],
      score: 0.84,
      reason: 'event_contact_desire',
      risk: 0.12,
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
      createdAt: '2026-06-09T16:00:00.000Z',
    }

    const decision = center.decideProactiveTick({
      now: '2026-06-09T16:05:00.000Z',
      result: {
        reason: 'candidate_ready',
        candidates: [candidate],
        bestCandidate: candidate,
      },
    })

    expect(decision).toMatchObject({
      phase: 'proactive_tick',
      action: 'no_action',
      toolName: 'no_action',
      reason: '主动候选已经打开，未重复展示主动提示。',
      targetIds: ['candidate_event_dessert', 'event_dessert'],
    })
    expect(decision.factors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ factorId: 'proactive_teaser_visibility', value: 'opened', outcome: 'block' }),
      ]),
    )
  })

  it('turns blocked proactive ticks into no_action with the blocker reason', () => {
    const center = new ActionDecisionCenter()

    const decision = center.decideProactiveTick({
      now: '2026-06-09T23:30:00.000Z',
      result: {
        reason: 'quiet_hours',
        candidates: [],
        diagnostics: {
          reason: 'quiet_hours',
          summary: 'quiet hours blocked proactive contact',
          eventCount: 1,
          eligibleEventCount: 1,
          quietHoursBlocked: true,
          recentCandidateCount: 0,
          recentIgnoredCount: 0,
          candidateEvaluations: [],
        },
      },
    })

    expect(decision).toMatchObject({
      phase: 'proactive_tick',
      action: 'no_action',
      toolName: 'no_action',
      reason: 'quiet hours blocked proactive contact',
    })
    expect(decision.factors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ factorId: 'proactive_reason', value: 'quiet_hours', outcome: 'block' }),
      ]),
    )
  })

  it('plans a proactive continuation action when continuing an active proactive chat', () => {
    const center = new ActionDecisionCenter()

    const decision = center.decideProactiveContinue({
      now: '2026-06-09T16:10:00.000Z',
      sessionId: 'session_dessert',
      eventId: 'event_dessert',
      text: '你在甜品店吃了什么？',
    })

    expect(decision).toMatchObject({
      phase: 'proactive_continue',
      action: 'continue_proactive_chat',
      toolName: 'continue_proactive_chat',
      targetIds: ['session_dessert', 'event_dessert'],
    })
    expect(decision.factors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ factorId: 'input_content', outcome: 'pass' }),
      ]),
    )
  })

  it('plans an image action when the user asks for a selfie photo', () => {
    const center = new ActionDecisionCenter()

    const decision = center.decidePassiveReply({
      now: '2026-06-09T16:00:00.000Z',
      text: '你在甜品店的话，可以发一张自拍给我吗？',
      relationship: createDefaultRelationshipState('2026-06-09T16:00:00.000Z'),
      recentMessages: [],
    })

    expect(decision).toMatchObject({
      phase: 'passive_reply',
      action: 'send_image',
      toolName: 'generate_image',
      reason: '用户明确请求照片/自拍，需要生成一张角色图片并发送。',
    })
    expect(decision.arguments).toMatchObject({
      intent: 'selfie',
      scene: 'contextual',
      contextCue: '你在甜品店的话，可以发一张自拍给我吗？',
    })
    expect(decision.arguments.scene).not.toBe('dessert_shop')
    expect(decision.factors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ factorId: 'image_request', outcome: 'pass' }),
      ]),
    )
  })
})
