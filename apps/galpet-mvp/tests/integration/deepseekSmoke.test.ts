import { describe, expect, it } from 'vitest'

import { DeepSeekClient } from '../../src/ai/DeepSeekClient'
import { LocalBrain } from '../../src/brain/LocalBrain'
import { InMemoryStorageAdapter } from '../../src/storage/InMemoryStorageAdapter'
import { resolveSmokeAIEnv } from './smokeAIEnv'

const smokeAI = resolveSmokeAIEnv(process.env)
if (smokeAI.status === 'invalid') {
  throw new Error(smokeAI.reason)
}

describe.skipIf(smokeAI.status !== 'ready')(
  `${smokeAI.status === 'ready' ? smokeAI.providerLabel : 'OpenAI-compatible AI'} smoke test`,
  () => {
    it('runs one real structured reply call', async () => {
      const { apiKey, model, baseUrl, providerLabel } = requireReadySmokeAI()
      const client = new DeepSeekClient({
        apiKey,
        model,
        baseUrl,
        providerLabel,
      })

      const reply = await client.generateReply({
        systemPrompt:
          'You are GalPet. Return JSON only with text, emotion, voiceStyle, motionHint, relationshipDeltaSuggestion, memoryCandidateHints.',
        messages: [{ role: 'user', content: '用一句中文回应：今天有点累。' }],
      })

      expect(reply.text.length).toBeGreaterThan(0)
      expect(['neutral', 'smile', 'shy', 'concerned', 'sad', 'playful']).toContain(reply.emotion)
    }, 60_000)

    it('runs a real action-decision-backed LocalBrain user-message reply flow', async () => {
      const { apiKey, model, baseUrl, providerLabel } = requireReadySmokeAI()
      const storage = new InMemoryStorageAdapter()
      const brain = new LocalBrain({
        storage,
        ai: new DeepSeekClient({ apiKey, model, baseUrl, providerLabel }),
      })

      const reply = await brain.receiveUserMessage({
        text: '今天有点累，你简单回应我一句。',
        now: '2026-06-09T20:00:00.000Z',
      })

      expect(reply.role).toBe('heroine')
      expect(reply.source).toBe('chat')
      expect(reply.text.length).toBeGreaterThan(0)
      const messages = await storage.messages.list()
      expect(messages).toHaveLength(2)
      const userMessage = messages.find((message) => message.role === 'user')
      if (!userMessage) {
        throw new Error('Expected the smoke reply flow to persist the user message')
      }
      expect(await storage.actionDecisionLogs.list()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            phase: 'passive_reply',
            action: 'reply_text',
            toolName: 'reply',
            targetIds: expect.arrayContaining([userMessage.id]),
          }),
        ]),
      )
      expect(await storage.promptLogs.list()).toEqual(
        expect.arrayContaining([expect.objectContaining({ kind: 'reply', status: 'ok' })]),
      )
    }, 60_000)

    it('runs a real LocalBrain day-planning and proactive-candidate flow', async () => {
      const { apiKey, model, baseUrl, providerLabel } = requireReadySmokeAI()
      const storage = new InMemoryStorageAdapter()
      const brain = new LocalBrain({
        storage,
        ai: new DeepSeekClient({ apiKey, model, baseUrl, providerLabel }),
      })

      const result = await brain.tick({ now: '2026-06-09T20:10:00.000Z' })

      expect(await storage.promptLogs.list()).toEqual(
        expect.arrayContaining([expect.objectContaining({ kind: 'day_planning', status: 'ok' })]),
      )
      expect(await storage.herDayEvents.list()).not.toHaveLength(0)
      expect(result.reason).not.toBe('ai_day_planning_failed')
    }, 60_000)

    it('runs a real event-backed proactive tick, session opening, and continuation flow', async () => {
      const { apiKey, model, baseUrl, providerLabel } = requireReadySmokeAI()
      const storage = new InMemoryStorageAdapter()
      await storage.herDayEvents.save({
        id: 'smoke_event_active_walk',
        title: '夜里散步',
        summary: '她路过一条安静的小路，很想把这个瞬间发给用户。',
        timeWindow: {
          start: '2026-06-09T19:30:00.000Z',
          end: '2026-06-09T21:30:00.000Z',
        },
        mood: 'gentle',
        tags: ['walk', 'night'],
        contactDesire: 1,
        interruptionRisk: 0,
        memoryAnchors: [],
        mediaIntents: [{ kind: 'note', description: '夜风和路灯' }],
        status: 'active',
      })
      const brain = new LocalBrain({
        storage,
        ai: new DeepSeekClient({ apiKey, model, baseUrl, providerLabel }),
      })

      const tick = await brain.tick({ now: '2026-06-09T20:12:00.000Z' })
      expect(tick.reason).toBe('candidate_ready')
      expect(tick.bestCandidate).toMatchObject({
        eventId: 'smoke_event_active_walk',
        status: 'shown',
      })
      expect(tick.bestCandidate?.teaser?.length ?? 0).toBeGreaterThan(0)
      if (!tick.bestCandidate) {
        throw new Error('Expected a proactive candidate from the seeded active event')
      }
      expect(await storage.actionDecisionLogs.list()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            phase: 'proactive_tick',
            action: 'show_proactive_teaser',
            toolName: 'show_proactive_teaser',
            targetIds: expect.arrayContaining([tick.bestCandidate.id, 'smoke_event_active_walk']),
          }),
        ]),
      )
      const session = await brain.openProactiveCandidate({
        candidateId: tick.bestCandidate.id,
        now: '2026-06-09T20:13:00.000Z',
      })

      expect(session.openingMessages.length).toBeGreaterThan(0)
      expect(await storage.messages.list()).not.toHaveLength(0)
      expect(await storage.actionDecisionLogs.list()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            phase: 'proactive_open',
            action: 'open_proactive_chat',
            toolName: 'open_proactive_chat',
            targetIds: expect.arrayContaining([tick.bestCandidate.id, 'smoke_event_active_walk']),
          }),
        ]),
      )
      const continued = await brain.receiveProactiveMessage({
        sessionId: session.id,
        text: '我也想继续听你讲这个夜晚。',
        now: '2026-06-09T20:14:00.000Z',
      })

      expect(continued.role).toBe('heroine')
      expect(continued.source).toBe('proactive')
      expect(continued.text.length).toBeGreaterThan(0)
      expect(continued.relatedEventId).toBe('smoke_event_active_walk')
      expect(await storage.actionDecisionLogs.list()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            phase: 'proactive_continue',
            action: 'continue_proactive_chat',
            toolName: 'continue_proactive_chat',
            targetIds: expect.arrayContaining([session.id, 'smoke_event_active_walk']),
          }),
        ]),
      )
      expect(await storage.promptLogs.list()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: 'day_planning', status: 'ok' }),
          expect.objectContaining({ kind: 'proactive_teaser', status: 'ok' }),
          expect.objectContaining({ kind: 'proactive_session', status: 'ok' }),
          expect.objectContaining({ kind: 'reply', status: 'ok' }),
        ]),
      )
    }, 60_000)
  },
)

function requireReadySmokeAI() {
  if (smokeAI.status !== 'ready') {
    throw new Error(smokeAI.reason)
  }
  return smokeAI
}
