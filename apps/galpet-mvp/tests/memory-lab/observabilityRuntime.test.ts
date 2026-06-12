import { describe, expect, it } from 'vitest'

import { RuntimeLogger, createRuntimeRunId, redactRuntimeLogValue, summarizeRuntimeLogValue } from '../../src/observability/RuntimeLogger'
import { InMemoryStorageAdapter } from '../../src/storage/InMemoryStorageAdapter'

describe('Runtime observability primitives', () => {
  it('creates stable runtime run ids with action prefixes', () => {
    expect(createRuntimeRunId('touch_input')).toMatch(/^run_touch_input_/)
  })

  it('redacts secrets but keeps useful payload fields', () => {
    const redacted = redactRuntimeLogValue({
      apiKey: 'sk-secret',
      Authorization: 'Bearer secret',
      text: 'hello',
      nested: { minimaxApiKey: 'sk-mini', voiceId: 'voice_1' },
    })

    expect(redacted).toEqual({
      apiKey: '[redacted]',
      Authorization: '[redacted]',
      text: 'hello',
      nested: { minimaxApiKey: '[redacted]', voiceId: 'voice_1' },
    })
  })

  it('summarizes binary audio/image data instead of dumping bytes', () => {
    const summary = summarizeRuntimeLogValue({
      audioBytes: new Uint8Array([1, 2, 3, 4]),
      imageBytes: new Uint8Array([5, 6]),
    })

    expect(summary).toEqual({
      audioBytes: '[Uint8Array 4 bytes]',
      imageBytes: '[Uint8Array 2 bytes]',
    })
  })

  it('persists and lists run snapshots by latest first', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.runSnapshots.save({
      id: 'run_old',
      action: 'passive_reply',
      source: 'memory-lab',
      status: 'ok',
      startedAt: '2026-06-12T10:00:00.000Z',
      trigger: { kind: 'user_text', text: 'old' },
      steps: [],
      toolCalls: [],
      stateMutations: [],
      suppressedTexts: [],
    })
    await storage.runSnapshots.save({
      id: 'run_new',
      action: 'touch_input',
      source: 'companion-lab',
      status: 'ok',
      startedAt: '2026-06-12T10:01:00.000Z',
      trigger: { kind: 'touch', entityIds: ['hand'] },
      steps: [],
      toolCalls: [],
      stateMutations: [],
      suppressedTexts: [],
    })

    expect((await storage.runSnapshots.list()).map((run) => run.id)).toEqual(['run_new', 'run_old'])
    expect(await storage.runSnapshots.get('run_old')).toMatchObject({ action: 'passive_reply' })
  })

  it('records run steps, tool calls, state mutations, suppressed text, and final status', async () => {
    const storage = new InMemoryStorageAdapter()
    const logger = new RuntimeLogger({
      storage,
      now: (() => {
        const times = [
          '2026-06-12T10:00:00.000Z',
          '2026-06-12T10:00:00.050Z',
          '2026-06-12T10:00:00.090Z',
        ]
        return () => times.shift() ?? '2026-06-12T10:00:00.100Z'
      })(),
    })

    const run = logger.startRun({
      action: 'passive_reply',
      source: 'memory-lab',
      trigger: { kind: 'user_text', text: 'hi' },
    })
    const step = logger.startStep(run.id, {
      stage: 'context',
      label: 'Context Builder',
      inputIds: ['msg_1'],
    })
    logger.finishStep(run.id, step.id, {
      status: 'ok',
      outputIds: ['ctx_1'],
      reason: 'context built',
    })
    logger.addToolCall(run.id, {
      kind: 'ai',
      toolName: 'reply',
      status: 'ok',
      request: { apiKey: 'sk-secret', text: 'hi' },
      response: { text: 'hello' },
    })
    logger.addStateMutation(run.id, {
      entityType: 'message',
      entityId: 'msg_2',
      operation: 'create',
      after: { text: 'hello' },
    })
    logger.suppressText(run.id, {
      source: 'fallback_reply',
      originalText: 'fake fallback',
      reason: 'AI provider failed',
    })
    await logger.finishRun(run.id, { status: 'ok' })

    const saved = await storage.runSnapshots.get(run.id)
    expect(saved).toMatchObject({
      action: 'passive_reply',
      status: 'ok',
      steps: [{ label: 'Context Builder', status: 'ok' }],
      toolCalls: [{ toolName: 'reply', request: { apiKey: '[redacted]', text: 'hi' } }],
      stateMutations: [{ entityType: 'message', operation: 'create' }],
      suppressedTexts: [{ originalText: 'fake fallback', replacementText: '[suppressed fallback text after failed run]' }],
    })
  })
})
