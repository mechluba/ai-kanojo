import { describe, expect, it } from 'vitest'

import { StoryArcEngine } from '../../src/brain/StoryArcEngine'
import type { Message, RelationshipState, StoryArcState } from '../../src/domain/types'

const now = '2026-06-11T22:00:00.000Z'

const originFamilyStory: StoryArcState = {
  id: 'story_origin_family',
  title: '原生家庭',
  summary: '渚在足够信任后可以聊家庭亏欠和被等待的感觉。',
  status: 'available',
  requiredStage: 'close',
  triggerTags: ['原生家庭', '父母'],
  relatedBiographyIds: ['nagisa_020_truth_of_parents_sacrifice'],
  discussedMemoryIds: [],
  blockedTopics: ['原生家庭'],
  repeatPolicy: 'once',
  updatedAt: now,
}

function relationship(stage: RelationshipState['stage']): RelationshipState {
  return {
    affection: stage === 'close' ? 90 : 20,
    trust: stage === 'close' ? 90 : 20,
    familiarity: stage === 'close' ? 80 : 10,
    mood: 'calm',
    stage,
    updatedAt: now,
  }
}

function userMessage(text: string): Message {
  return {
    id: 'msg_user_origin',
    role: 'user',
    source: 'chat',
    text,
    createdAt: now,
  }
}

describe('StoryArcEngine', () => {
  it('blocks deep family story arcs below the required relationship stage', () => {
    const engine = new StoryArcEngine()
    const [decision] = engine.evaluate({
      now,
      relationship: relationship('acquaintance'),
      storyArcs: [originFamilyStory],
      memories: [],
      recentMessages: [userMessage('你愿意聊聊原生家庭吗？')],
    })

    expect(decision).toMatchObject({
      storyArcId: 'story_origin_family',
      status: 'blocked',
      reason: 'relationship stage blocked story arc',
    })
    expect(decision.blockedReasons).toMatchObject([
      { factorId: 'relationship_stage' },
    ])
  })

  it('activates a story arc when the trigger matches and relationship is sufficient', () => {
    const engine = new StoryArcEngine()
    const [decision] = engine.evaluate({
      now,
      relationship: relationship('close'),
      storyArcs: [originFamilyStory],
      memories: [],
      recentMessages: [userMessage('你愿意聊聊原生家庭吗？')],
    })

    expect(decision.status).toBe('active')
    expect(decision.matchedTriggerTags).toContain('原生家庭')
  })

  it('blocks already discussed one-shot story arcs', () => {
    const engine = new StoryArcEngine()
    const [decision] = engine.evaluate({
      now,
      relationship: relationship('close'),
      storyArcs: [{ ...originFamilyStory, status: 'discussed', discussedEvidenceIds: ['msg_old'] }],
      memories: [],
      recentMessages: [userMessage('原生家庭这件事呢？')],
    })

    expect(decision).toMatchObject({
      status: 'blocked',
      reason: 'story already discussed',
    })
  })
})
