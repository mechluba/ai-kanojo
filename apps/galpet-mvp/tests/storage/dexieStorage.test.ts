import 'fake-indexeddb/auto'

import { afterEach, describe, expect, it } from 'vitest'

import { DexieStorageAdapter } from '../../src/storage/DexieStorageAdapter'
import { createDefaultRelationshipState } from '../../src/domain/types'

const databases: DexieStorageAdapter[] = []

afterEach(async () => {
  await Promise.all(databases.map((database) => database.deleteDatabase()))
  databases.length = 0
})

describe('DexieStorageAdapter', () => {
  it('persists core state across adapter instances with the same database name', async () => {
    const databaseName = `galpet-test-${crypto.randomUUID()}`
    const first = new DexieStorageAdapter({ databaseName })
    databases.push(first)

    await first.messages.save({
      id: 'msg_1',
      role: 'user',
      source: 'chat',
      text: '今天有点累',
      createdAt: '2026-06-09T08:00:00.000Z',
    })
    await first.relationship.save(createDefaultRelationshipState('2026-06-09T08:00:01.000Z'))
    await first.userProfiles.save({
      id: 'user_profile_main',
      summary: '用户在重要节点前容易紧张。',
      interests: ['AI 产品'],
      sensitivities: ['被催促'],
      informationPreferences: ['科技新闻'],
      updatedAt: '2026-06-09T08:00:02.000Z',
    })
    await first.userScheduleItems.save({
      id: 'user_schedule_interview',
      title: '明天面试',
      summary: '用户明天上午有面试。',
      timeWindow: {
        start: '2026-06-10T09:30:00.000Z',
        end: '2026-06-10T10:30:00.000Z',
      },
      kind: 'interview',
      importance: 0.9,
      interruptionRisk: 0.8,
      status: 'planned',
      memoryAnchors: [],
    })
    await first.storyArcs.save({
      id: 'story_origin_family',
      title: '原生家庭深聊',
      summary: '关系足够后才允许触发。',
      status: 'locked',
      requiredStage: 'close',
      triggerTags: ['family'],
      relatedBiographyIds: [],
      discussedMemoryIds: [],
      updatedAt: '2026-06-09T08:00:02.000Z',
    })
    await first.environmentSignals.save({
      id: 'env_rain_tomorrow',
      kind: 'weather',
      title: '明天小雨',
      summary: '明天上午可能下雨。',
      startsAt: '2026-06-10T07:00:00.000Z',
      relevance: 0.8,
      tags: ['rain'],
    })
    await first.characterLoreCandidates.save({
      id: 'lore_1',
      summary: '她小时候错过过幼儿园的合唱练习，所以会记得迟到带来的局促感。',
      originalReplyText: '我小时候也有过类似的感觉。',
      relatedBiographyIds: ['nagisa_004_kindergarten_group_games'],
      contextIds: ['nagisa_004_kindergarten_group_games'],
      confidence: 0.68,
      status: 'accepted',
      createdAt: '2026-06-09T08:00:02.000Z',
      updatedAt: '2026-06-09T08:00:03.000Z',
    })
    await first.heroineLifeStates.save({
      id: 'life_state_current',
      currentActivity: '傍晚散步',
      location: 'outside',
      mood: 'gentle',
      energy: 'normal',
      bodyState: 'okay',
      availability: 'available',
      activeEventId: 'event_1',
      contextIds: ['event_1'],
      mediaIntents: [],
      enteredAt: '2026-06-09T17:00:00.000Z',
      updatedAt: '2026-06-09T17:10:00.000Z',
      transitionReason: 'day_event_started',
      origin: 'ai_generated',
    })
    await first.heroineLifeStateHistory.save({
      id: 'life_state_history_1',
      currentActivity: '傍晚散步',
      location: 'outside',
      mood: 'gentle',
      energy: 'normal',
      bodyState: 'okay',
      availability: 'available',
      activeEventId: 'event_1',
      contextIds: ['event_1'],
      mediaIntents: [],
      enteredAt: '2026-06-09T17:00:00.000Z',
      updatedAt: '2026-06-09T17:10:00.000Z',
      transitionReason: 'day_event_started',
      origin: 'ai_generated',
    })
    await first.touchReactionDecks.save({
      id: 'touch_deck_1',
      basedOnLifeStateId: 'life_state_current',
      basedOnRelationshipStage: 'friend',
      validFrom: '2026-06-09T17:00:00.000Z',
      validUntil: '2026-06-09T18:00:00.000Z',
      scene: 'outside',
      hotspots: [{
        id: 'hand',
        label: '轻点她的手边',
        target: 'body',
        minRelationshipStage: 'friend',
        enabled: true,
        contextIds: ['life_state_current'],
      }],
      reactions: [{
        id: 'touch_reaction_1',
        hotspotId: 'hand',
        gesture: 'tap',
        minRelationshipStage: 'friend',
        outcome: 'accept',
        responseText: '她轻轻停了一下。',
        expression: 'shy',
        motionHint: 'shy_talk',
        voiceStyle: 'soft',
        hapticPattern: 'light_tick',
        relationshipDeltaSuggestion: { trust: 1 },
        cooldownMs: 30000,
        contextIds: ['life_state_current'],
      }],
      createdAt: '2026-06-09T17:00:00.000Z',
      origin: 'runtime_chat',
    })
    await first.touchInputLogs.save({
      id: 'touch_log_1',
      deckId: 'touch_deck_1',
      hotspotId: 'hand',
      gesture: 'tap',
      outcome: 'accept',
      reason: '关系阶段允许轻触手边。',
      relationshipStage: 'friend',
      lifeStateId: 'life_state_current',
      reactionPlanId: 'touch_reaction_1',
      hapticPattern: 'light_tick',
      createdAt: '2026-06-09T17:01:00.000Z',
      origin: 'runtime_chat',
    })
    await first.proactiveDecisionLogs.save({
      id: 'decision_1',
      reason: 'quiet_hours',
      candidateIds: [],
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
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    await first.actionDecisionLogs.save({
      id: 'action_decision_1',
      phase: 'proactive_tick',
      action: 'no_action',
      toolName: 'no_action',
      reason: 'quiet hours blocked proactive contact',
      targetIds: [],
      arguments: {},
      factors: [
        {
          factorId: 'proactive_reason',
          label: '主动判断结果',
          value: 'quiet_hours',
          reason: 'quiet hours blocked proactive contact',
          outcome: 'block',
        },
      ],
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    first.close()

    const second = new DexieStorageAdapter({ databaseName })
    databases.push(second)

    expect(await second.messages.list()).toMatchObject([{ id: 'msg_1', text: '今天有点累' }])
    expect(await second.relationship.get()).toMatchObject({ affection: 10, trust: 8 })
    expect(await second.userProfiles.list()).toMatchObject([{ id: 'user_profile_main' }])
    expect(await second.userScheduleItems.list()).toMatchObject([{ id: 'user_schedule_interview' }])
    expect(await second.storyArcs.list()).toMatchObject([{ id: 'story_origin_family' }])
    expect(await second.environmentSignals.list()).toMatchObject([{ id: 'env_rain_tomorrow' }])
    expect(await second.characterLoreCandidates.list()).toMatchObject([{ id: 'lore_1', status: 'accepted' }])
    expect(await second.heroineLifeStates.list()).toMatchObject([{ id: 'life_state_current', currentActivity: '傍晚散步' }])
    expect(await second.heroineLifeStateHistory.list()).toMatchObject([{ id: 'life_state_history_1', currentActivity: '傍晚散步' }])
    expect(await second.touchReactionDecks.list()).toMatchObject([{ id: 'touch_deck_1', scene: 'outside' }])
    expect(await second.touchInputLogs.list()).toMatchObject([{ id: 'touch_log_1', outcome: 'accept' }])
    expect(await second.proactiveDecisionLogs.list()).toMatchObject([
      {
        id: 'decision_1',
        reason: 'quiet_hours',
        diagnostics: { quietHoursBlocked: true },
      },
    ])
    expect(await second.actionDecisionLogs.list()).toMatchObject([
      { id: 'action_decision_1', phase: 'proactive_tick', action: 'no_action' },
    ])
  })
})
