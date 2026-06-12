import { describe, expect, it } from 'vitest'

import type { AIReplyOutput } from '../../src/ai/schemas'
import { MemoryExtractor } from '../../src/brain/MemoryExtractor'
import type { Message } from '../../src/domain/types'

describe('MemoryExtractor', () => {
  it('turns clean reply memory hints into evidence-backed long-term memories', () => {
    const extractor = new MemoryExtractor()
    const reply: AIReplyOutput = {
      text: '那今天就慢一点。',
      emotion: 'concerned',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
      relationshipDeltaSuggestion: { affection: 1 },
      memoryCandidateHints: ['用户今天说自己有点累'],
    }
    const sourceMessage: Message = {
      id: 'msg_user_1',
      role: 'user',
      source: 'chat',
      text: '今天有点累',
      createdAt: '2026-06-09T08:00:00.000Z',
    }

    const memories = extractor.fromReplyHints(reply, sourceMessage, '2026-06-09T08:00:02.000Z')

    expect(memories).toMatchObject([
      {
        kind: 'fact',
        summary: '用户今天说自己有点累',
        evidenceMessageIds: ['msg_user_1'],
        confidence: 0.7,
        createdAt: '2026-06-09T08:00:02.000Z',
      },
    ])
    expect(memories[0]?.id).toMatch(/^mem_/)
  })

  it('trims, deduplicates, and ignores empty reply memory hints before saving them', () => {
    const extractor = new MemoryExtractor()
    const reply: AIReplyOutput = {
      text: '我记住啦。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
      relationshipDeltaSuggestion: {},
      memoryCandidateHints: [
        '  用户喜欢雨天散步  ',
        '',
        '   ',
        '用户喜欢雨天散步',
        '用户最近睡得很晚',
      ],
    }
    const sourceMessage: Message = {
      id: 'msg_user_2',
      role: 'user',
      source: 'chat',
      text: '我喜欢雨天散步，但最近睡得很晚。',
      createdAt: '2026-06-09T08:10:00.000Z',
    }

    const memories = extractor.fromReplyHints(reply, sourceMessage, '2026-06-09T08:10:02.000Z')

    expect(memories.map((memory) => memory.summary)).toEqual(['用户喜欢雨天散步', '用户最近睡得很晚'])
    expect(memories).toMatchObject([
      { evidenceMessageIds: ['msg_user_2'] },
      { evidenceMessageIds: ['msg_user_2'] },
    ])
  })

  it('drops extracted memories that are not grounded in the user evidence text', () => {
    const extractor = new MemoryExtractor()
    const sourceMessage: Message = {
      id: 'msg_user_falling_behind',
      role: 'user',
      source: 'chat',
      text: '感觉大家都在往前走，只有我一直停在原地。',
      createdAt: '2026-06-10T08:10:00.000Z',
    }

    const memories = extractor.fromExtraction({
      memories: [
        {
          kind: 'fact',
          summary: '用户明天有重要的面试',
          confidence: 0.9,
        },
        {
          kind: 'fact',
          summary: '用户觉得自己一直停在原地',
          confidence: 0.82,
        },
      ],
    }, [sourceMessage], '2026-06-10T08:10:02.000Z')

    expect(memories.map((memory) => memory.summary)).toEqual(['用户觉得自己一直停在原地'])
    expect(memories[0]?.evidenceMessageIds).toEqual(['msg_user_falling_behind'])
  })
})
