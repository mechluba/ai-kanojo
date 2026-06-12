import { describe, expect, it } from 'vitest'

import { StateExtractionService } from '../../src/brain/StateExtractionService'
import type { MemoryExtractionOutput } from '../../src/ai/schemas'
import type { Message } from '../../src/domain/types'

const now = '2026-06-11T10:00:00.000Z'

function userMessage(text: string): Message {
  return {
    id: 'msg_user_1',
    role: 'user',
    source: 'chat',
    text,
    createdAt: now,
  }
}

describe('StateExtractionService', () => {
  it('extracts user schedule and profile patches only when grounded in user evidence', () => {
    const service = new StateExtractionService()
    const output: MemoryExtractionOutput = {
      memories: [],
      userProfilePatch: {
        activeHours: { startHour: 21, endHour: 24 },
        sensitivities: ['被催'],
        confidence: 0.8,
      },
      userScheduleItems: [
        {
          title: '明天面试',
          summary: '用户明天有重要的面试',
          timeWindow: { start: '2026-06-12T09:00:00.000Z', end: '2026-06-12T10:00:00.000Z' },
          kind: 'interview',
          importance: 0.9,
          interruptionRisk: 0.8,
          memoryAnchors: [],
          confidence: 0.9,
        },
      ],
      relationshipSignals: [],
      storyTriggerSignals: [],
    }

    const result = service.fromExtraction(output, [
      userMessage('我明天有重要的面试。我一般晚上九点后才回消息，别催我。'),
    ], now)

    expect(result.userScheduleItems).toMatchObject([
      { title: '明天面试', kind: 'interview', origin: 'memory_extraction' },
    ])
    expect(result.userProfilePatch).toMatchObject({
      activeHours: { startHour: 21, endHour: 24 },
      sensitivities: ['被催'],
      origin: 'memory_extraction',
    })
  })

  it('drops hallucinated schedule items without user evidence', () => {
    const service = new StateExtractionService()
    const result = service.fromExtraction({
      memories: [],
      userProfilePatch: {},
      userScheduleItems: [
        {
          title: '明天面试',
          summary: '用户明天有重要的面试',
          timeWindow: { start: '2026-06-12T09:00:00.000Z', end: '2026-06-12T10:00:00.000Z' },
          kind: 'interview',
          importance: 0.9,
          interruptionRisk: 0.8,
          memoryAnchors: [],
          confidence: 0.9,
        },
      ],
      relationshipSignals: [],
      storyTriggerSignals: [],
    }, [userMessage('感觉大家都在往前走，只有我停在原地。')], now)

    expect(result.userScheduleItems).toEqual([])
  })

  it('keeps legacy memory-only extraction output', () => {
    const service = new StateExtractionService()
    const result = service.fromExtraction({
      memories: [
        {
          kind: 'fact',
          summary: '用户今天说自己有点累',
          confidence: 0.86,
        },
      ],
    } as MemoryExtractionOutput, [userMessage('今天有点累')], now)

    expect(result.memories).toMatchObject([
      { summary: '用户今天说自己有点累', origin: 'memory_extraction' },
    ])
  })
})
