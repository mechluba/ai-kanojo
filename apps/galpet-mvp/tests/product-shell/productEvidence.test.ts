import { describe, expect, it } from 'vitest'

import type {
  ActionDecisionLog,
  FeedPost,
  HerDayEvent,
  Memory,
  Message,
  ProactiveCandidate,
  ProactiveDecisionLog,
  ProactiveSession,
  PromptLog,
  RelationshipState,
  ReplyPresentation,
} from '../../src/domain/types'
import {
  buildProductCoreLoopChecklist,
  buildProductRuntimeEvidence,
  selectLatestMessageBoundHeroinePresentation,
  selectRecentProductPromptLogs,
} from '../../src/product-shell/productEvidence'

describe('Product Shell runtime evidence', () => {
  it('shows real Live2D renderer state as separate runtime evidence', () => {
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [],
      presentations: [],
      live2dRendererMode: 'real',
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'live2d_renderer',
          label: 'live2d renderer',
          detail: 'real renderer visible pixels verified',
          tone: 'ok',
        },
      ]),
    )
  })

  it('does not treat fallback or failed Live2D renderer state as real renderer evidence', () => {
    expect(buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [],
      presentations: [],
      live2dRendererMode: 'fallback',
    })).toEqual(
      expect.arrayContaining([
        {
          id: 'live2d_renderer',
          label: 'live2d renderer',
          detail: 'waiting for real renderer',
          tone: 'waiting',
        },
      ]),
    )

    expect(buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [],
      presentations: [],
      live2dRendererMode: 'failed',
    })).toEqual(
      expect.arrayContaining([
        {
          id: 'live2d_renderer',
          label: 'live2d renderer',
          detail: 'renderer failed',
          tone: 'error',
        },
      ]),
    )
  })

  it('summarizes latest PromptLog status with request id and duration per real chain step', () => {
    const presentation = makePresentation({ id: 'presentation_1', voiceStatus: 'ready', requestId: 'tts_req_1' })
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [
        makePromptLog({ id: 'old_reply', kind: 'reply', status: 'ok', startedAt: '2026-06-10T08:00:00.000Z' }),
        makePromptLog({
          id: 'latest_reply',
          kind: 'reply',
          status: 'error',
          requestId: 'req_reply_1',
          durationMs: 42,
          startedAt: '2026-06-10T09:00:00.000Z',
        }),
        makePromptLog({
          id: 'day',
          kind: 'day_planning',
          status: 'ok',
          requestId: 'req_day_1',
          durationMs: 88,
          startedAt: '2026-06-10T08:30:00.000Z',
          response: { events: [makeEvent({ id: 'event_1' })] },
        }),
      ],
      messages: [
        makeMessage({ id: 'msg_1', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      presentations: [presentation],
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        { id: 'day_planning', label: 'day planning', detail: 'ok / req req_day_1 / 88 ms', tone: 'ok' },
        { id: 'reply', label: 'reply', detail: 'error / req req_reply_1 / 42 ms', tone: 'error' },
        { id: 'memory_extraction', label: 'memory extraction', detail: 'waiting', tone: 'waiting' },
        { id: 'presentation', label: 'presentation', detail: 'recorded 1 usable Live2D', tone: 'ok' },
        { id: 'voice', label: 'voice', detail: 'ready / volcengine-http / req tts_req_1', tone: 'waiting' },
      ]),
    )
  })

  it('does not show incomplete ok PromptLogs as green runtime evidence', () => {
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [
        makePromptLog({
          id: 'reply_without_timing',
          kind: 'reply',
          status: 'ok',
          startedAt: '2026-06-10T09:00:00.000Z',
          complete: false,
        }),
      ],
      messages: [],
      presentations: [],
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'reply',
          label: 'reply',
          detail: 'waiting for PromptLog timing evidence',
          tone: 'waiting',
        },
      ]),
    )
  })

  it('does not show ok PromptLogs without structured model response as green runtime evidence', () => {
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [
        makePromptLog({
          id: 'reply_without_response',
          kind: 'reply',
          status: 'ok',
          startedAt: '2026-06-10T09:00:00.000Z',
        }),
      ],
      messages: [],
      presentations: [],
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'reply',
          label: 'reply',
          detail: 'waiting for structured PromptLog response evidence',
          tone: 'waiting',
        },
      ]),
    )
  })

  it('does not show orphan ReplyPresentation records as green runtime evidence', () => {
    const orphanPresentation = makePresentation({
      id: 'presentation_orphan',
      messageId: 'missing_msg',
      voiceStatus: 'ready',
      requestId: 'tts_req_1',
      visemes: 2,
      playbackStatus: 'ended',
    })
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [],
      presentations: [orphanPresentation],
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'presentation',
          label: 'presentation',
          detail: 'missing message-bound ReplyPresentation',
          tone: 'waiting',
        },
        {
          id: 'voice',
          label: 'voice',
          detail: 'missing message-bound voice evidence',
          tone: 'waiting',
        },
      ]),
    )
  })

  it('does not show blank Live2D presentation as green runtime evidence', () => {
    const blankLive2DPresentation = makePresentation({
      id: 'presentation_blank_live2d',
      messageId: 'msg_reply',
      voiceStatus: 'ready',
      live2d: {
        enterMotion: '',
        speakingMotion: '   ',
        exitMotion: '',
      },
    })
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_blank_live2d' }),
      ],
      presentations: [blankLive2DPresentation],
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'presentation',
          label: 'presentation',
          detail: 'waiting for usable Live2D presentation evidence',
          tone: 'waiting',
        },
      ]),
    )
  })

  it('does not show usable Live2D presentation as green runtime evidence while the real renderer is fallback', () => {
    const presentation = makePresentation({
      id: 'presentation_live2d_plan',
      messageId: 'msg_reply',
      voiceStatus: 'ready',
    })
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_live2d_plan' }),
      ],
      presentations: [presentation],
      live2dRendererMode: 'fallback',
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'presentation',
          label: 'presentation',
          detail: 'waiting for real Live2D renderer evidence',
          tone: 'waiting',
        },
      ]),
    )
  })

  it('does not show text-mismatched presentations as product runtime evidence', () => {
    const mismatchedPresentation = makePresentation({
      id: 'presentation_mismatch',
      messageId: 'msg_reply',
      text: '这是另一条表现文本。',
      voiceStatus: 'ready',
      visemes: 2,
      playbackStatus: 'ended',
    })
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_mismatch' }),
      ],
      presentations: [mismatchedPresentation],
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'presentation',
          label: 'presentation',
          detail: 'missing message-bound ReplyPresentation',
          tone: 'waiting',
        },
        {
          id: 'voice',
          label: 'voice',
          detail: 'missing message-bound voice evidence',
          tone: 'waiting',
        },
      ]),
    )
  })

  it('does not show debug heroine presentations as product runtime evidence', () => {
    const debugPresentation = makePresentation({
      id: 'presentation_debug',
      messageId: 'msg_debug',
      voiceStatus: 'ready',
      visemes: 2,
      playbackStatus: 'ended',
    })
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [
        makeMessage({ id: 'msg_debug', role: 'heroine', source: 'debug', presentationId: 'presentation_debug' }),
      ],
      presentations: [debugPresentation],
    })

    expect(selectLatestMessageBoundHeroinePresentation({
      messages: [
        makeMessage({ id: 'msg_debug', role: 'heroine', source: 'debug', presentationId: 'presentation_debug' }),
      ],
      presentations: [debugPresentation],
    })).toBeUndefined()
    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'presentation',
          label: 'presentation',
          detail: 'missing message-bound ReplyPresentation',
          tone: 'waiting',
        },
        {
          id: 'voice',
          label: 'voice',
          detail: 'missing message-bound voice evidence',
          tone: 'waiting',
        },
      ]),
    )
  })

  it('does not show skipped voice as green runtime evidence', () => {
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [
        makeMessage({ id: 'msg_1', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      presentations: [
        makePresentation({ id: 'presentation_1', voiceStatus: 'skipped', provider: 'null' }),
      ],
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'voice',
          label: 'voice',
          detail: 'skipped / 未配置真实 TTS',
          tone: 'waiting',
        },
      ]),
    )
  })

  it('does not show non-real TTS voice as green runtime evidence', () => {
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [
        makeMessage({ id: 'msg_1', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      presentations: [
        makePresentation({ id: 'presentation_1', voiceStatus: 'ready', provider: 'test-tts', playbackStatus: 'ended' }),
      ],
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'voice',
          label: 'voice',
          detail: 'ready / test-tts / playback ended / timing recorded',
          tone: 'waiting',
        },
      ]),
    )
  })

  it('does not show real ready voice as green runtime evidence before lip-sync and playback evidence', () => {
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [
        makeMessage({ id: 'msg_1', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      presentations: [
        makePresentation({ id: 'presentation_1', voiceStatus: 'ready', requestId: 'tts_req_1' }),
      ],
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'voice',
          label: 'voice',
          detail: 'ready / volcengine-http / req tts_req_1',
          tone: 'waiting',
        },
      ]),
    )
  })

  it('does not show real ready voice as green runtime evidence without an audio asset', () => {
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [
        makeMessage({ id: 'msg_1', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      presentations: [
        makePresentation({
          id: 'presentation_1',
          voiceStatus: 'ready',
          requestId: 'tts_req_1',
          visemes: 2,
          playbackStatus: 'ended',
          audioAsset: false,
        }),
      ],
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'voice',
          label: 'voice',
          detail: 'ready / volcengine-http / req tts_req_1 / playback ended / timing recorded',
          tone: 'waiting',
        },
      ]),
    )
  })

  it('does not show real ended playback as green runtime evidence without timing detail', () => {
    const presentation = makePresentation({
      id: 'presentation_1',
      voiceStatus: 'ready',
      requestId: 'tts_req_1',
      visemes: 2,
      playbackStatus: 'ended',
      playbackStartedAt: null,
      playbackEndedAt: null,
      audioAsset: true,
    })

    const evidence = buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [
        makeMessage({ id: 'msg_1', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      presentations: [presentation],
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'voice',
          label: 'voice',
          detail: 'ready / volcengine-http / req tts_req_1 / playback ended / timing missing',
          tone: 'waiting',
        },
      ]),
    )
  })

  it('does not show real ready voice as green runtime evidence from only in-progress playback', () => {
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [
        makeMessage({ id: 'msg_1', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      presentations: [
        makePresentation({
          id: 'presentation_1',
          voiceStatus: 'ready',
          requestId: 'tts_req_1',
          visemes: 2,
          playbackStatus: 'playing',
          audioAsset: true,
        }),
      ],
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'voice',
          label: 'voice',
          detail: 'ready / volcengine-http / req tts_req_1 / playback playing',
          tone: 'waiting',
        },
      ]),
    )
  })

  it('shows blocked voice playback as error runtime evidence', () => {
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [
        makeMessage({ id: 'msg_1', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      presentations: [
        makePresentation({ id: 'presentation_1', voiceStatus: 'ready', playbackStatus: 'blocked' }),
      ],
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'voice',
          label: 'voice',
          detail: 'ready / volcengine-http / playback blocked',
          tone: 'error',
        },
      ]),
    )
  })

  it('selects the latest message-bound heroine presentation for product-visible state', () => {
    const selected = selectLatestMessageBoundHeroinePresentation({
      messages: [
        makeMessage({
          id: 'msg_old',
          role: 'heroine',
          source: 'chat',
          presentationId: 'presentation_old',
          createdAt: '2026-06-10T08:00:00.000Z',
        }),
        makeMessage({
          id: 'msg_user',
          role: 'user',
          source: 'chat',
          presentationId: 'presentation_user',
          createdAt: '2026-06-10T08:30:00.000Z',
        }),
        makeMessage({
          id: 'msg_new',
          role: 'heroine',
          source: 'proactive',
          presentationId: 'presentation_new',
          createdAt: '2026-06-10T09:00:00.000Z',
        }),
      ],
      presentations: [
        makePresentation({ id: 'presentation_new', messageId: 'msg_new', voiceStatus: 'ready' }),
        makePresentation({ id: 'presentation_old', messageId: 'msg_old', voiceStatus: 'ready' }),
        makePresentation({ id: 'presentation_user', messageId: 'msg_user', voiceStatus: 'ready' }),
        makePresentation({
          id: 'presentation_orphan',
          messageId: 'missing_msg',
          voiceStatus: 'failed',
          playbackStatus: 'failed',
        }),
      ],
    })

    expect(selected?.id).toBe('presentation_new')
  })

  it('does not select an older presentation when the latest product heroine message has no presentation', () => {
    const selected = selectLatestMessageBoundHeroinePresentation({
      messages: [
        makeMessage({
          id: 'msg_old',
          role: 'heroine',
          source: 'chat',
          presentationId: 'presentation_old',
          createdAt: '2026-06-10T08:00:00.000Z',
        }),
        makeMessage({
          id: 'msg_new',
          role: 'heroine',
          source: 'chat',
          createdAt: '2026-06-10T09:00:00.000Z',
        }),
      ],
      presentations: [
        makePresentation({
          id: 'presentation_old',
          messageId: 'msg_old',
          voiceStatus: 'ready',
          requestId: 'tts_req_old',
          visemes: 3,
          playbackStatus: 'ended',
          audioAsset: true,
        }),
      ],
    })

    expect(selected).toBeUndefined()
  })

  it('does not show older presentation or voice as current runtime evidence after a newer heroine message', () => {
    const evidence = buildProductRuntimeEvidence({
      promptLogs: [],
      messages: [
        makeMessage({
          id: 'msg_old',
          role: 'heroine',
          source: 'chat',
          presentationId: 'presentation_old',
          createdAt: '2026-06-10T08:00:00.000Z',
        }),
        makeMessage({
          id: 'msg_new',
          role: 'heroine',
          source: 'chat',
          createdAt: '2026-06-10T09:00:00.000Z',
        }),
      ],
      presentations: [
        makePresentation({
          id: 'presentation_old',
          messageId: 'msg_old',
          voiceStatus: 'ready',
          requestId: 'tts_req_old',
          visemes: 3,
          playbackStatus: 'ended',
          audioAsset: true,
        }),
      ],
    })

    expect(evidence).toEqual(
      expect.arrayContaining([
        {
          id: 'presentation',
          label: 'presentation',
          detail: 'missing message-bound ReplyPresentation',
          tone: 'waiting',
        },
        {
          id: 'voice',
          label: 'voice',
          detail: 'missing message-bound voice evidence',
          tone: 'waiting',
        },
      ]),
    )
  })

  it('orders recent PromptLogs by startedAt for product-visible audit history', () => {
    const logs = [
      makePromptLog({ id: 'first', kind: 'reply', status: 'ok', startedAt: '2026-06-10T08:00:00.000Z' }),
      makePromptLog({ id: 'third', kind: 'feed_post', status: 'ok', startedAt: '2026-06-10T10:00:00.000Z' }),
      makePromptLog({ id: 'second', kind: 'memory_extraction', status: 'error', startedAt: '2026-06-10T09:00:00.000Z' }),
    ]

    expect(selectRecentProductPromptLogs(logs, 2).map((log) => log.id)).toEqual(['third', 'second'])
  })

  it('summarizes whether the real product loop has evidence for every user-visible subsystem', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_user', role: 'user', source: 'chat' }),
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
        makeMessage({
          id: 'msg_proactive_user',
          role: 'user',
          source: 'proactive',
          relatedEventId: 'event_1',
          createdAt: '2026-06-10T08:07:00.000Z',
        }),
        makeMessage({
          id: 'msg_proactive_reply',
          role: 'heroine',
          source: 'proactive',
          relatedEventId: 'event_1',
          createdAt: '2026-06-10T08:07:30.000Z',
        }),
        makeMessage({
          id: 'msg_backflow',
          role: 'heroine',
          source: 'feed_backflow',
          presentationId: 'presentation_2',
          relatedEventId: 'event_1',
          createdAt: '2026-06-10T08:12:00.000Z',
        }),
      ],
      events: [makeEvent({ id: 'event_1', status: 'active', publishedFeedPostId: 'feed_1' })],
      candidates: [makeCandidate({ id: 'candidate_1', eventId: 'event_1', status: 'opened' })],
      sessions: [makeSession({ id: 'session_1', candidateId: 'candidate_1', eventId: 'event_1' })],
      decisions: [makeDecision({ id: 'decision_1', bestCandidateId: 'candidate_1', reason: 'candidate_ready' })],
      actionDecisionLogs: [
        makeActionDecision({
          id: 'action_reply',
          phase: 'passive_reply',
          action: 'reply_text',
          toolName: 'reply',
          targetIds: ['msg_user'],
          createdAt: '2026-06-10T08:00:00.000Z',
        }),
        makeActionDecision({
          id: 'action_show_teaser',
          phase: 'proactive_tick',
          action: 'show_proactive_teaser',
          toolName: 'show_proactive_teaser',
          targetIds: ['candidate_1', 'event_1'],
          createdAt: '2026-06-10T08:05:30.000Z',
        }),
        makeActionDecision({
          id: 'action_open',
          phase: 'proactive_open',
          action: 'open_proactive_chat',
          toolName: 'open_proactive_chat',
          targetIds: ['candidate_1', 'event_1'],
          createdAt: '2026-06-10T08:06:00.000Z',
        }),
        makeActionDecision({
          id: 'action_continue',
          phase: 'proactive_continue',
          action: 'continue_proactive_chat',
          toolName: 'continue_proactive_chat',
          targetIds: ['session_1', 'event_1'],
          createdAt: '2026-06-10T08:07:00.000Z',
        }),
      ],
      presentations: [
        makePresentation({
          id: 'presentation_1',
          messageId: 'msg_reply',
          voiceStatus: 'ready',
          requestId: 'tts_req_1',
          visemes: 3,
          playbackStatus: 'ended',
          audioAsset: true,
        }),
        makePresentation({
          id: 'presentation_2',
          messageId: 'msg_backflow',
          voiceStatus: 'ready',
          requestId: 'tts_req_2',
          visemes: 2,
          playbackStatus: 'ended',
          audioAsset: true,
        }),
      ],
      promptLogs: [
        makePromptLog({
          id: 'reply',
          kind: 'reply',
          status: 'ok',
          startedAt: '2026-06-10T08:00:00.000Z',
          request: { source: 'chat', userMessageId: 'msg_user' },
          response: { text: 'msg_reply text' },
        }),
        makePromptLog({
          id: 'memory',
          kind: 'memory_extraction',
          status: 'ok',
          startedAt: '2026-06-10T08:01:00.000Z',
          request: { evidenceMessageIds: ['msg_user'] },
          response: {
            memories: [
              { kind: 'preference', summary: '用户喜欢雨天书店', confidence: 0.8 },
            ],
          },
        }),
        makePromptLog({
          id: 'day',
          kind: 'day_planning',
          status: 'ok',
          startedAt: '2026-06-10T08:02:00.000Z',
          response: { events: [makeEvent({ id: 'event_1', status: 'active', publishedFeedPostId: 'feed_1' })] },
        }),
        makePromptLog({
          id: 'teaser',
          kind: 'proactive_teaser',
          status: 'ok',
          startedAt: '2026-06-10T08:03:00.000Z',
          request: { candidateId: 'candidate_1' },
          response: { teaser: '我刚路过一家书店。' },
        }),
        makePromptLog({
          id: 'session',
          kind: 'proactive_session',
          status: 'ok',
          startedAt: '2026-06-10T08:06:00.000Z',
          request: { candidateId: 'candidate_1', eventId: 'event_1' },
          response: { openingMessages: [{ text: 'session_opening text' }] },
        }),
        makePromptLog({
          id: 'proactive_continue',
          kind: 'reply',
          status: 'ok',
          startedAt: '2026-06-10T08:07:10.000Z',
          request: { source: 'proactive_free_input', sessionId: 'session_1' },
          response: { text: 'msg_proactive_reply text' },
        }),
        makePromptLog({
          id: 'feed',
          kind: 'feed_post',
          status: 'ok',
          startedAt: '2026-06-10T08:10:00.000Z',
          request: { eventId: 'event_1' },
          response: { text: '刚路过一家书店。' },
        }),
        makePromptLog({
          id: 'backflow',
          kind: 'feed_backflow',
          status: 'ok',
          startedAt: '2026-06-10T08:12:00.000Z',
          request: { feedPostId: 'feed_1', eventId: 'event_1' },
          response: { text: 'msg_backflow text' },
        }),
      ],
      feedPosts: [makeFeedPost({ id: 'feed_1', eventId: 'event_1', backflowMessageId: 'msg_backflow' })],
      memories: [makeMemory({ id: 'memory_1' })],
      relationship: makeRelationship(),
    })

    expect(checklist.map((item) => [item.id, item.status])).toEqual([
      ['ai_runtime', 'passed'],
      ['reply_loop', 'passed'],
      ['day_planning', 'passed'],
      ['proactive_loop', 'passed'],
      ['presentation_loop', 'passed'],
      ['voice_loop', 'passed'],
      ['feed_loop', 'passed'],
      ['memory_relationship_loop', 'passed'],
      ['promptlog_audit', 'passed'],
    ])
    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'ai_runtime',
          detail: 'real AI configured with timed product AI PromptLog and structured response evidence',
        }),
        expect.objectContaining({
          id: 'promptlog_audit',
          detail: '8 prompt log(s) with timing and structured responses',
        }),
      ]),
    )
  })

  it('does not mark the product loop as complete when only local fallback evidence exists', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'unconfigured',
      ttsMode: 'skipped',
      messages: [],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'ai_runtime', status: 'waiting' }),
        expect.objectContaining({ id: 'reply_loop', status: 'waiting' }),
        expect.objectContaining({ id: 'voice_loop', status: 'waiting' }),
        expect.objectContaining({ id: 'promptlog_audit', status: 'waiting' }),
      ]),
    )
  })

  it('does not mark AI runtime passed before a timed AI PromptLog exists', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'ai_runtime',
          status: 'waiting',
          detail: 'waiting for timed product AI PromptLog and structured response evidence',
        }),
      ]),
    )
  })

  it('does not mark AI runtime passed with only memory extraction evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({ id: 'memory_only', kind: 'memory_extraction', status: 'ok', startedAt: '2026-06-10T08:01:00.000Z' }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'ai_runtime',
          status: 'waiting',
          detail: 'waiting for timed product AI PromptLog and structured response evidence',
        }),
      ]),
    )
  })

  it('does not mark AI runtime passed when the timed product PromptLog has no structured response', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'reply_without_response',
          kind: 'reply',
          status: 'ok',
          startedAt: '2026-06-10T08:01:00.000Z',
          request: { source: 'chat', userMessageId: 'msg_user' },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'ai_runtime',
          status: 'waiting',
          detail: 'waiting for timed product AI PromptLog and structured response evidence',
        }),
      ]),
    )
  })

  it('does not mark reply loop passed without a passive reply action decision', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_user', role: 'user', source: 'chat' }),
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({ id: 'presentation_1', messageId: 'msg_reply', voiceStatus: 'ready' }),
      ],
      promptLogs: [
        makePromptLog({
          id: 'reply',
          kind: 'reply',
          status: 'ok',
          startedAt: '2026-06-10T08:00:00.000Z',
          request: { source: 'chat', userMessageId: 'msg_user' },
          response: { text: 'msg_reply text' },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'reply_loop',
          status: 'waiting',
          detail: 'waiting for passive reply action decision evidence',
        }),
      ]),
    )
  })

  it('does not mark proactive loop passed without an open proactive chat action decision', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_1', status: 'active' })],
      candidates: [makeCandidate({ id: 'candidate_1', eventId: 'event_1', status: 'opened' })],
      sessions: [makeSession({ id: 'session_1', candidateId: 'candidate_1', eventId: 'event_1' })],
      decisions: [makeDecision({ id: 'decision_1', bestCandidateId: 'candidate_1', reason: 'candidate_ready' })],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'teaser',
          kind: 'proactive_teaser',
          status: 'ok',
          startedAt: '2026-06-10T08:03:00.000Z',
          request: { candidateId: 'candidate_1' },
          response: { teaser: '我刚路过一家书店。' },
        }),
        makePromptLog({
          id: 'session',
          kind: 'proactive_session',
          status: 'ok',
          startedAt: '2026-06-10T08:06:00.000Z',
          request: { candidateId: 'candidate_1', eventId: 'event_1' },
          response: { openingMessages: [{ text: 'session_opening text' }] },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'proactive_loop',
          status: 'waiting',
          detail: 'waiting for open proactive chat action decision evidence',
        }),
      ]),
    )
  })

  it('does not mark proactive loop passed without a proactive teaser display action decision', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_1', status: 'active' })],
      candidates: [makeCandidate({ id: 'candidate_1', eventId: 'event_1', status: 'opened' })],
      sessions: [makeSession({ id: 'session_1', candidateId: 'candidate_1', eventId: 'event_1' })],
      decisions: [makeDecision({ id: 'decision_1', bestCandidateId: 'candidate_1', reason: 'candidate_ready' })],
      actionDecisionLogs: [
        makeActionDecision({
          id: 'action_open',
          phase: 'proactive_open',
          action: 'open_proactive_chat',
          toolName: 'open_proactive_chat',
          targetIds: ['candidate_1', 'event_1'],
          createdAt: '2026-06-10T08:06:00.000Z',
        }),
      ],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'teaser',
          kind: 'proactive_teaser',
          status: 'ok',
          startedAt: '2026-06-10T08:03:00.000Z',
          request: { candidateId: 'candidate_1' },
          response: { teaser: '我刚路过一家书店。' },
        }),
        makePromptLog({
          id: 'session',
          kind: 'proactive_session',
          status: 'ok',
          startedAt: '2026-06-10T08:06:00.000Z',
          request: { candidateId: 'candidate_1', eventId: 'event_1' },
          response: { openingMessages: [{ text: 'session_opening text' }] },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'proactive_loop',
          status: 'waiting',
          detail: 'waiting for proactive teaser action decision evidence',
        }),
      ]),
    )
  })

  it('does not mark proactive loop passed before the opened proactive session continues through user input', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_1', status: 'active' })],
      candidates: [makeCandidate({ id: 'candidate_1', eventId: 'event_1', status: 'opened' })],
      sessions: [makeSession({ id: 'session_1', candidateId: 'candidate_1', eventId: 'event_1' })],
      decisions: [makeDecision({ id: 'decision_1', bestCandidateId: 'candidate_1', reason: 'candidate_ready' })],
      actionDecisionLogs: [
        makeActionDecision({
          id: 'action_show_teaser',
          phase: 'proactive_tick',
          action: 'show_proactive_teaser',
          toolName: 'show_proactive_teaser',
          targetIds: ['candidate_1', 'event_1'],
          createdAt: '2026-06-10T08:05:30.000Z',
        }),
        makeActionDecision({
          id: 'action_open',
          phase: 'proactive_open',
          action: 'open_proactive_chat',
          toolName: 'open_proactive_chat',
          targetIds: ['candidate_1', 'event_1'],
          createdAt: '2026-06-10T08:06:00.000Z',
        }),
      ],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'teaser',
          kind: 'proactive_teaser',
          status: 'ok',
          startedAt: '2026-06-10T08:03:00.000Z',
          request: { candidateId: 'candidate_1' },
          response: { teaser: '我刚路过一家书店。' },
        }),
        makePromptLog({
          id: 'session',
          kind: 'proactive_session',
          status: 'ok',
          startedAt: '2026-06-10T08:06:00.000Z',
          request: { candidateId: 'candidate_1', eventId: 'event_1' },
          response: { openingMessages: [{ text: 'session_opening text' }] },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'proactive_loop',
          status: 'waiting',
          detail: 'waiting for proactive continuation action decision and reply evidence',
        }),
      ]),
    )
  })

  it('does not mark PromptLog audit passed when an ok PromptLog lacks structured response evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'reply_without_response',
          kind: 'reply',
          status: 'ok',
          startedAt: '2026-06-10T08:01:00.000Z',
          request: { source: 'chat', userMessageId: 'msg_user' },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'promptlog_audit',
          status: 'waiting',
          detail: 'waiting for structured PromptLog response evidence',
        }),
      ]),
    )
  })

  it('does not mark proactive loop passed without AI proactive PromptLog evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_1', status: 'active' })],
      candidates: [makeCandidate({ id: 'candidate_1', eventId: 'event_1', status: 'shown' })],
      sessions: [makeSession({ id: 'session_1', candidateId: 'candidate_1', eventId: 'event_1' })],
      decisions: [makeDecision({ id: 'decision_1', bestCandidateId: 'candidate_1', reason: 'candidate_ready' })],
      presentations: [],
      promptLogs: [
        makePromptLog({ id: 'day', kind: 'day_planning', status: 'ok', startedAt: '2026-06-10T08:02:00.000Z' }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'proactive_loop',
          status: 'waiting',
          detail: 'waiting for event-backed proactive session and AI session evidence',
        }),
      ]),
    )
  })

  it('does not mark proactive loop passed before a candidate opens into an AI session', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_1', status: 'active' })],
      candidates: [makeCandidate({ id: 'candidate_1', eventId: 'event_1', status: 'shown' })],
      sessions: [],
      decisions: [makeDecision({ id: 'decision_1', bestCandidateId: 'candidate_1', reason: 'candidate_ready' })],
      presentations: [],
      promptLogs: [
        makePromptLog({ id: 'teaser', kind: 'proactive_teaser', status: 'ok', startedAt: '2026-06-10T08:03:00.000Z' }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'proactive_loop',
          status: 'waiting',
          detail: 'waiting for event-backed proactive session and AI session evidence',
        }),
      ]),
    )
  })

  it('does not mark proactive loop passed with only stale proactive session PromptLog evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_1', status: 'active' })],
      candidates: [makeCandidate({ id: 'candidate_1', eventId: 'event_1', status: 'opened' })],
      sessions: [makeSession({ id: 'session_1', candidateId: 'candidate_1', eventId: 'event_1' })],
      decisions: [makeDecision({ id: 'decision_1', bestCandidateId: 'candidate_1', reason: 'candidate_ready' })],
      presentations: [],
      promptLogs: [
        makePromptLog({ id: 'stale_session', kind: 'proactive_session', status: 'ok', startedAt: '2026-06-10T07:50:00.000Z' }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'proactive_loop',
          status: 'waiting',
          detail: 'waiting for event-backed proactive session and AI session evidence',
        }),
      ]),
    )
  })

  it('does not mark proactive loop passed without candidate-bound teaser PromptLog evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_1', status: 'active' })],
      candidates: [makeCandidate({ id: 'candidate_1', eventId: 'event_1', status: 'opened' })],
      sessions: [makeSession({ id: 'session_1', candidateId: 'candidate_1', eventId: 'event_1' })],
      decisions: [makeDecision({ id: 'decision_1', bestCandidateId: 'candidate_1', reason: 'candidate_ready' })],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'session',
          kind: 'proactive_session',
          status: 'ok',
          startedAt: '2026-06-10T08:06:00.000Z',
          request: { candidateId: 'candidate_1', eventId: 'event_1' },
          response: { openingMessages: [{ text: 'session_opening text' }] },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'proactive_loop',
          status: 'waiting',
          detail: 'waiting for event-backed proactive session and AI session evidence',
        }),
      ]),
    )
  })

  it('does not mark proactive loop passed when teaser PromptLog response does not match the candidate teaser', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_1', status: 'active' })],
      candidates: [makeCandidate({ id: 'candidate_1', eventId: 'event_1', status: 'opened' })],
      sessions: [makeSession({ id: 'session_1', candidateId: 'candidate_1', eventId: 'event_1' })],
      decisions: [makeDecision({ id: 'decision_1', bestCandidateId: 'candidate_1', reason: 'candidate_ready' })],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'wrong_teaser_response',
          kind: 'proactive_teaser',
          status: 'ok',
          startedAt: '2026-06-10T08:03:00.000Z',
          request: { candidateId: 'candidate_1' },
          response: { teaser: '我现在说的是另一件事。' },
        }),
        makePromptLog({
          id: 'session',
          kind: 'proactive_session',
          status: 'ok',
          startedAt: '2026-06-10T08:06:00.000Z',
          request: { candidateId: 'candidate_1', eventId: 'event_1' },
          response: { openingMessages: [{ text: 'session_opening text' }] },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'proactive_loop',
          status: 'waiting',
          detail: 'waiting for event-backed proactive session and AI session evidence',
        }),
      ]),
    )
  })

  it('does not mark proactive loop passed when the opening message predates the proactive session', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_1', status: 'active' })],
      candidates: [makeCandidate({ id: 'candidate_1', eventId: 'event_1', status: 'opened' })],
      sessions: [
        makeSession({
          id: 'session_1',
          candidateId: 'candidate_1',
          eventId: 'event_1',
          openingMessages: [
            makeMessage({
              id: 'stale_session_opening',
              role: 'heroine',
              source: 'proactive',
              relatedEventId: 'event_1',
              createdAt: '2026-06-10T07:55:00.000Z',
            }),
          ],
        }),
      ],
      decisions: [makeDecision({ id: 'decision_1', bestCandidateId: 'candidate_1', reason: 'candidate_ready' })],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'teaser',
          kind: 'proactive_teaser',
          status: 'ok',
          startedAt: '2026-06-10T08:03:00.000Z',
          request: { candidateId: 'candidate_1' },
          response: { teaser: '我刚路过一家书店。' },
        }),
        makePromptLog({
          id: 'session',
          kind: 'proactive_session',
          status: 'ok',
          startedAt: '2026-06-10T08:06:00.000Z',
          request: { candidateId: 'candidate_1', eventId: 'event_1' },
          response: { openingMessages: [{ text: 'session_opening text' }] },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'proactive_loop',
          status: 'waiting',
          detail: 'waiting for event-backed proactive session and AI session evidence',
        }),
      ]),
    )
  })

  it('does not mark proactive loop passed when session PromptLog response does not match the opening message', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_1', status: 'active' })],
      candidates: [makeCandidate({ id: 'candidate_1', eventId: 'event_1', status: 'opened' })],
      sessions: [makeSession({ id: 'session_1', candidateId: 'candidate_1', eventId: 'event_1' })],
      decisions: [makeDecision({ id: 'decision_1', bestCandidateId: 'candidate_1', reason: 'candidate_ready' })],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'teaser',
          kind: 'proactive_teaser',
          status: 'ok',
          startedAt: '2026-06-10T08:03:00.000Z',
          request: { candidateId: 'candidate_1' },
          response: { teaser: '我刚路过一家书店。' },
        }),
        makePromptLog({
          id: 'wrong_session_response',
          kind: 'proactive_session',
          status: 'ok',
          startedAt: '2026-06-10T08:06:00.000Z',
          request: { candidateId: 'candidate_1', eventId: 'event_1' },
          response: { openingMessages: [{ text: '这是另一条主动开场。' }] },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'proactive_loop',
          status: 'waiting',
          detail: 'waiting for event-backed proactive session and AI session evidence',
        }),
      ]),
    )
  })

  it('does not mark proactive loop passed when the proactive decision predates the candidate', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_1', status: 'active' })],
      candidates: [makeCandidate({ id: 'candidate_1', eventId: 'event_1', status: 'opened' })],
      sessions: [makeSession({ id: 'session_1', candidateId: 'candidate_1', eventId: 'event_1' })],
      decisions: [
        makeDecision({
          id: 'old_decision',
          bestCandidateId: 'candidate_1',
          reason: 'candidate_ready',
          createdAt: '2026-06-10T08:04:00.000Z',
        }),
      ],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'teaser',
          kind: 'proactive_teaser',
          status: 'ok',
          startedAt: '2026-06-10T08:03:00.000Z',
          request: { candidateId: 'candidate_1' },
          response: { teaser: '我刚路过一家书店。' },
        }),
        makePromptLog({
          id: 'session',
          kind: 'proactive_session',
          status: 'ok',
          startedAt: '2026-06-10T08:06:00.000Z',
          request: { candidateId: 'candidate_1', eventId: 'event_1' },
          response: { openingMessages: [{ text: 'session_opening text' }] },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'proactive_loop',
          status: 'waiting',
          detail: 'waiting for proactive decision and prompt/session evidence',
        }),
      ]),
    )
  })

  it('does not mark proactive loop passed from a non-candidate-ready decision', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_1', status: 'active' })],
      candidates: [makeCandidate({ id: 'candidate_1', eventId: 'event_1', status: 'opened' })],
      sessions: [makeSession({ id: 'session_1', candidateId: 'candidate_1', eventId: 'event_1' })],
      decisions: [makeDecision({ id: 'decision_1', bestCandidateId: 'candidate_1', reason: 'no_eligible_events' })],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'teaser',
          kind: 'proactive_teaser',
          status: 'ok',
          startedAt: '2026-06-10T08:03:00.000Z',
          request: { candidateId: 'candidate_1' },
          response: { teaser: '我刚路过一家书店。' },
        }),
        makePromptLog({
          id: 'session',
          kind: 'proactive_session',
          status: 'ok',
          startedAt: '2026-06-10T08:06:00.000Z',
          request: { candidateId: 'candidate_1', eventId: 'event_1' },
          response: { openingMessages: [{ text: 'session_opening text' }] },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'proactive_loop',
          status: 'waiting',
          detail: 'waiting for proactive decision and prompt/session evidence',
        }),
      ]),
    )
  })

  it('does not mark proactive loop passed when the backing HerDayEvent is missing', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [],
      candidates: [makeCandidate({ id: 'candidate_1', eventId: 'missing_event', status: 'shown' })],
      sessions: [makeSession({ id: 'session_1', candidateId: 'candidate_1', eventId: 'missing_event' })],
      decisions: [makeDecision({ id: 'decision_1', bestCandidateId: 'candidate_1', reason: 'candidate_ready' })],
      presentations: [],
      promptLogs: [
        makePromptLog({ id: 'teaser', kind: 'proactive_teaser', status: 'ok', startedAt: '2026-06-10T08:03:00.000Z' }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'proactive_loop',
          status: 'waiting',
          detail: 'waiting for event-backed proactive decision/candidate/session evidence',
        }),
      ]),
    )
  })

  it('does not mark day planning passed when every HerDayEvent is dismissed', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_dismissed', status: 'dismissed' })],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({ id: 'day', kind: 'day_planning', status: 'ok', startedAt: '2026-06-10T08:02:00.000Z' }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'day_planning',
          status: 'waiting',
          detail: 'waiting for usable AI day event evidence',
        }),
      ]),
    )
  })

  it('does not mark day planning passed with only stale day-planning PromptLog evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_late', status: 'planned' })],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({ id: 'stale_day', kind: 'day_planning', status: 'ok', startedAt: '2026-06-10T06:00:00.000Z' }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'day_planning',
          status: 'waiting',
          detail: 'waiting for usable AI day event evidence',
        }),
      ]),
    )
  })

  it('does not mark day planning passed when the PromptLog event payload no longer matches the stored event', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [
        makeEvent({
          id: 'event_rescheduled',
          status: 'planned',
          timeWindow: { start: '2026-06-10T11:00:00.000Z', end: '2026-06-10T12:00:00.000Z' },
        }),
      ],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'old_day_payload',
          kind: 'day_planning',
          status: 'ok',
          startedAt: '2026-06-10T08:02:00.000Z',
          response: {
            events: [
              makeEvent({
                id: 'event_rescheduled',
                status: 'planned',
                timeWindow: { start: '2026-06-10T08:00:00.000Z', end: '2026-06-10T09:00:00.000Z' },
              }),
            ],
          },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'day_planning',
          status: 'waiting',
          detail: 'waiting for usable AI day event evidence',
        }),
      ]),
    )
  })

  it('does not mark day planning passed when the PromptLog event content no longer matches the stored event', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [
        makeEvent({
          id: 'event_rewritten',
          status: 'planned',
          title: '图书馆自习',
          summary: '她准备去图书馆复习一会儿。',
        }),
      ],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'old_day_content',
          kind: 'day_planning',
          status: 'ok',
          startedAt: '2026-06-10T08:02:00.000Z',
          response: {
            events: [
              makeEvent({
                id: 'event_rewritten',
                status: 'planned',
                title: '书店路过',
                summary: '她今天路过了一家书店。',
              }),
            ],
          },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'day_planning',
          status: 'waiting',
          detail: 'waiting for usable AI day event evidence',
        }),
      ]),
    )
  })

  it('does not mark voice loop passed without lip-sync viseme evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({ id: 'presentation_1', messageId: 'msg_reply', voiceStatus: 'ready', requestId: 'tts_req_1', audioAsset: true }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'voice_loop',
          status: 'waiting',
          detail: 'waiting for lip-sync viseme evidence',
        }),
      ]),
    )
  })

  it('does not mark voice loop passed without playback evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({ id: 'presentation_1', messageId: 'msg_reply', voiceStatus: 'ready', requestId: 'tts_req_1', visemes: 3, audioAsset: true }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'voice_loop',
          status: 'waiting',
          detail: 'waiting for playback evidence',
        }),
      ]),
    )
  })

  it('does not mark voice loop passed from only in-progress playback evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_1',
          messageId: 'msg_reply',
          voiceStatus: 'ready',
          requestId: 'tts_req_1',
          visemes: 3,
          playbackStatus: 'playing',
          audioAsset: true,
        }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'voice_loop',
          status: 'waiting',
          detail: 'waiting for completed playback evidence',
        }),
      ]),
    )
  })

  it('does not mark voice loop passed without completed playback timing evidence', () => {
    const presentation = makePresentation({
      id: 'presentation_1',
      messageId: 'msg_reply',
      voiceStatus: 'ready',
      requestId: 'tts_req_1',
      visemes: 3,
      playbackStatus: 'ended',
      audioAsset: true,
    })
    presentation.voice.playback = { status: 'ended' }

    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [presentation],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'voice_loop',
          status: 'waiting',
          detail: 'waiting for playback timing evidence',
        }),
      ]),
    )
  })

  it('does not mark voice loop passed without an audio asset', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_1',
          messageId: 'msg_reply',
          voiceStatus: 'ready',
          requestId: 'tts_req_1',
          visemes: 3,
          playbackStatus: 'ended',
          audioAsset: false,
        }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'voice_loop',
          status: 'waiting',
          detail: 'waiting for audio asset evidence',
        }),
      ]),
    )
  })

  it('does not mark presentation or voice loops passed from older evidence when the latest heroine message has no presentation', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({
          id: 'msg_old',
          role: 'heroine',
          source: 'chat',
          presentationId: 'presentation_old',
          createdAt: '2026-06-10T08:00:00.000Z',
        }),
        makeMessage({
          id: 'msg_new',
          role: 'heroine',
          source: 'chat',
          createdAt: '2026-06-10T09:00:00.000Z',
        }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_old',
          messageId: 'msg_old',
          voiceStatus: 'ready',
          requestId: 'tts_req_old',
          visemes: 3,
          playbackStatus: 'ended',
          audioAsset: true,
        }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'presentation_loop',
          status: 'waiting',
          detail: 'waiting for message-bound ReplyPresentation',
        }),
        expect.objectContaining({
          id: 'voice_loop',
          status: 'waiting',
          detail: 'waiting for real TTS output',
        }),
      ]),
    )
  })

  it('lets a later successful real voice presentation recover from an older blocked playback', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({
          id: 'msg_old',
          role: 'heroine',
          source: 'chat',
          presentationId: 'presentation_old',
          createdAt: '2026-06-10T08:00:00.000Z',
        }),
        makeMessage({
          id: 'msg_new',
          role: 'heroine',
          source: 'chat',
          presentationId: 'presentation_new',
          createdAt: '2026-06-10T09:00:00.000Z',
        }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_old',
          messageId: 'msg_old',
          voiceStatus: 'ready',
          requestId: 'tts_req_old',
          visemes: 2,
          playbackStatus: 'blocked',
        }),
        makePresentation({
          id: 'presentation_new',
          messageId: 'msg_new',
          voiceStatus: 'ready',
          requestId: 'tts_req_new',
          visemes: 3,
          playbackStatus: 'ended',
          audioAsset: true,
        }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'voice_loop',
          status: 'passed',
          detail: 'ready voice with lip sync and playback on latest real presentation',
        }),
      ]),
    )
  })

  it('does not let older real voice evidence pass when the latest product message skipped TTS', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({
          id: 'msg_old',
          role: 'heroine',
          source: 'chat',
          presentationId: 'presentation_old',
          createdAt: '2026-06-10T08:00:00.000Z',
        }),
        makeMessage({
          id: 'msg_new',
          role: 'heroine',
          source: 'chat',
          presentationId: 'presentation_new',
          createdAt: '2026-06-10T09:00:00.000Z',
        }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_old',
          messageId: 'msg_old',
          voiceStatus: 'ready',
          requestId: 'tts_req_old',
          visemes: 3,
          playbackStatus: 'ended',
        }),
        makePresentation({
          id: 'presentation_new',
          messageId: 'msg_new',
          voiceStatus: 'skipped',
          provider: 'null',
        }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'voice_loop',
          status: 'waiting',
          detail: 'waiting for real TTS output',
        }),
      ]),
    )
  })

  it('does not mark voice loop passed with a non-real TTS provider', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_1',
          messageId: 'msg_reply',
          voiceStatus: 'ready',
          requestId: 'tts_req_1',
          visemes: 3,
          playbackStatus: 'ended',
          provider: 'test-tts',
        }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'voice_loop',
          status: 'waiting',
          detail: 'waiting for real TTS provider evidence',
        }),
      ]),
    )
  })

  it('does not mark feed loop passed when the backflow message evidence is missing', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [makeEvent({ id: 'event_1', status: 'active', publishedFeedPostId: 'feed_1' })],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({ id: 'feed', kind: 'feed_post', status: 'ok', startedAt: '2026-06-10T08:05:00.000Z' }),
        makePromptLog({ id: 'backflow', kind: 'feed_backflow', status: 'ok', startedAt: '2026-06-10T08:06:00.000Z' }),
      ],
      feedPosts: [makeFeedPost({ id: 'feed_1', eventId: 'event_1', backflowMessageId: 'missing_msg' })],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'feed_loop',
          status: 'waiting',
          detail: 'waiting for event-backed feed post, user like, and backflow message evidence',
        }),
      ]),
    )
  })

  it('does not mark feed loop passed without user like evidence on the feed post', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({
          id: 'msg_backflow',
          role: 'heroine',
          source: 'feed_backflow',
          relatedEventId: 'event_1',
        }),
      ],
      events: [makeEvent({ id: 'event_1', status: 'active', publishedFeedPostId: 'feed_1' })],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({ id: 'feed', kind: 'feed_post', status: 'ok', startedAt: '2026-06-10T08:05:00.000Z' }),
        makePromptLog({ id: 'backflow', kind: 'feed_backflow', status: 'ok', startedAt: '2026-06-10T08:06:00.000Z' }),
      ],
      feedPosts: [
        makeFeedPost({
          id: 'feed_1',
          eventId: 'event_1',
          backflowMessageId: 'msg_backflow',
          liked: false,
          likedAt: undefined,
        }),
      ],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'feed_loop',
          status: 'waiting',
          detail: 'waiting for event-backed feed post, user like, and backflow message evidence',
        }),
      ]),
    )
  })

  it('does not mark feed loop passed with only stale feed PromptLog evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({
          id: 'msg_backflow',
          role: 'heroine',
          source: 'feed_backflow',
          relatedEventId: 'event_1',
          createdAt: '2026-06-10T08:12:00.000Z',
        }),
      ],
      events: [makeEvent({ id: 'event_1', status: 'active', publishedFeedPostId: 'feed_1' })],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({ id: 'stale_feed', kind: 'feed_post', status: 'ok', startedAt: '2026-06-10T07:50:00.000Z' }),
        makePromptLog({ id: 'stale_backflow', kind: 'feed_backflow', status: 'ok', startedAt: '2026-06-10T07:51:00.000Z' }),
      ],
      feedPosts: [
        makeFeedPost({
          id: 'feed_1',
          eventId: 'event_1',
          backflowMessageId: 'msg_backflow',
          likedAt: '2026-06-10T08:11:00.000Z',
        }),
      ],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'feed_loop',
          status: 'waiting',
          detail: 'waiting for event-backed feed post, user like, and backflow message evidence',
        }),
      ]),
    )
  })

  it('does not mark feed loop passed when feed PromptLogs belong to another event or post', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({
          id: 'msg_backflow',
          role: 'heroine',
          source: 'feed_backflow',
          relatedEventId: 'event_1',
          createdAt: '2026-06-10T08:12:00.000Z',
        }),
      ],
      events: [makeEvent({ id: 'event_1', status: 'active', publishedFeedPostId: 'feed_1' })],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'wrong_feed_request',
          kind: 'feed_post',
          status: 'ok',
          startedAt: '2026-06-10T08:05:00.000Z',
          request: { eventId: 'other_event' },
        }),
        makePromptLog({
          id: 'wrong_backflow_request',
          kind: 'feed_backflow',
          status: 'ok',
          startedAt: '2026-06-10T08:12:00.000Z',
          request: { feedPostId: 'other_feed', eventId: 'event_1' },
        }),
      ],
      feedPosts: [
        makeFeedPost({
          id: 'feed_1',
          eventId: 'event_1',
          backflowMessageId: 'msg_backflow',
          likedAt: '2026-06-10T08:11:00.000Z',
        }),
      ],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'feed_loop',
          status: 'waiting',
          detail: 'waiting for event-backed feed post, user like, and backflow message evidence',
        }),
      ]),
    )
  })

  it('does not mark feed loop passed when the feed post PromptLog response does not match the post text', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({
          id: 'msg_backflow',
          role: 'heroine',
          source: 'feed_backflow',
          relatedEventId: 'event_1',
          createdAt: '2026-06-10T08:13:00.000Z',
        }),
      ],
      events: [makeEvent({ id: 'event_1', status: 'active', publishedFeedPostId: 'feed_1' })],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'wrong_feed_response',
          kind: 'feed_post',
          status: 'ok',
          startedAt: '2026-06-10T08:05:00.000Z',
          request: { eventId: 'event_1' },
          response: { text: '这是另一条动态。' },
        }),
        makePromptLog({
          id: 'backflow',
          kind: 'feed_backflow',
          status: 'ok',
          startedAt: '2026-06-10T08:12:30.000Z',
          request: { feedPostId: 'feed_1', eventId: 'event_1' },
          response: { text: 'msg_backflow text' },
        }),
      ],
      feedPosts: [
        makeFeedPost({
          id: 'feed_1',
          eventId: 'event_1',
          backflowMessageId: 'msg_backflow',
          likedAt: '2026-06-10T08:12:00.000Z',
        }),
      ],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'feed_loop',
          status: 'waiting',
          detail: 'waiting for event-backed feed post, user like, and backflow message evidence',
        }),
      ]),
    )
  })

  it('does not mark feed loop passed when the feed backflow PromptLog response does not match the message text', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({
          id: 'msg_backflow',
          role: 'heroine',
          source: 'feed_backflow',
          relatedEventId: 'event_1',
          createdAt: '2026-06-10T08:13:00.000Z',
        }),
      ],
      events: [makeEvent({ id: 'event_1', status: 'active', publishedFeedPostId: 'feed_1' })],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'feed',
          kind: 'feed_post',
          status: 'ok',
          startedAt: '2026-06-10T08:05:00.000Z',
          request: { eventId: 'event_1' },
          response: { text: '刚路过一家书店。' },
        }),
        makePromptLog({
          id: 'wrong_backflow_response',
          kind: 'feed_backflow',
          status: 'ok',
          startedAt: '2026-06-10T08:12:30.000Z',
          request: { feedPostId: 'feed_1', eventId: 'event_1' },
          response: { text: '这是另一条私聊回流。' },
        }),
      ],
      feedPosts: [
        makeFeedPost({
          id: 'feed_1',
          eventId: 'event_1',
          backflowMessageId: 'msg_backflow',
          likedAt: '2026-06-10T08:12:00.000Z',
        }),
      ],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'feed_loop',
          status: 'waiting',
          detail: 'waiting for event-backed feed post, user like, and backflow message evidence',
        }),
      ]),
    )
  })

  it('does not mark reply loop passed when the message presentation is missing', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'missing_presentation' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({ id: 'reply', kind: 'reply', status: 'ok', startedAt: '2026-06-10T08:00:00.000Z' }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'reply_loop',
          status: 'waiting',
          detail: 'waiting for user-to-heroine chat reply evidence',
        }),
      ]),
    )
  })

  it('does not mark reply loop passed without a preceding user chat message', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({
          id: 'msg_reply',
          role: 'heroine',
          source: 'chat',
          presentationId: 'presentation_1',
          createdAt: '2026-06-10T08:01:00.000Z',
        }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_1',
          messageId: 'msg_reply',
          voiceStatus: 'ready',
          requestId: 'tts_req_1',
          visemes: 2,
          playbackStatus: 'ended',
        }),
      ],
      promptLogs: [
        makePromptLog({ id: 'reply', kind: 'reply', status: 'ok', startedAt: '2026-06-10T08:01:00.000Z' }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'reply_loop',
          status: 'waiting',
          detail: 'waiting for user-to-heroine chat reply evidence',
        }),
      ]),
    )
  })

  it('does not mark reply loop passed with only stale reply PromptLog evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_user', role: 'user', source: 'chat', createdAt: '2026-06-10T08:10:00.000Z' }),
        makeMessage({
          id: 'msg_reply',
          role: 'heroine',
          source: 'chat',
          presentationId: 'presentation_1',
          createdAt: '2026-06-10T08:11:00.000Z',
        }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_1',
          messageId: 'msg_reply',
          voiceStatus: 'ready',
          requestId: 'tts_req_1',
          visemes: 2,
          playbackStatus: 'ended',
        }),
      ],
      promptLogs: [
        makePromptLog({ id: 'stale_reply', kind: 'reply', status: 'ok', startedAt: '2026-06-10T07:59:00.000Z' }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'reply_loop',
          status: 'waiting',
          detail: 'waiting for user-to-heroine chat reply evidence',
        }),
      ]),
    )
  })

  it('does not mark reply loop passed when the reply PromptLog belongs to another user message', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_user', role: 'user', source: 'chat', createdAt: '2026-06-10T08:10:00.000Z' }),
        makeMessage({
          id: 'msg_reply',
          role: 'heroine',
          source: 'chat',
          presentationId: 'presentation_1',
          createdAt: '2026-06-10T08:11:00.000Z',
        }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_1',
          messageId: 'msg_reply',
          voiceStatus: 'ready',
          requestId: 'tts_req_1',
          visemes: 2,
          playbackStatus: 'ended',
        }),
      ],
      promptLogs: [
        makePromptLog({
          id: 'wrong_reply_request',
          kind: 'reply',
          status: 'ok',
          startedAt: '2026-06-10T08:10:30.000Z',
          request: { source: 'chat', userMessageId: 'other_user_message' },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'reply_loop',
          status: 'waiting',
          detail: 'waiting for user-to-heroine chat reply evidence',
        }),
      ]),
    )
  })

  it('does not mark reply loop passed when the reply PromptLog response does not match the heroine message', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_user', role: 'user', source: 'chat', createdAt: '2026-06-10T08:10:00.000Z' }),
        makeMessage({
          id: 'msg_reply',
          role: 'heroine',
          source: 'chat',
          presentationId: 'presentation_1',
          createdAt: '2026-06-10T08:11:00.000Z',
        }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_1',
          messageId: 'msg_reply',
          voiceStatus: 'ready',
          requestId: 'tts_req_1',
          visemes: 2,
          playbackStatus: 'ended',
        }),
      ],
      promptLogs: [
        makePromptLog({
          id: 'wrong_reply_response',
          kind: 'reply',
          status: 'ok',
          startedAt: '2026-06-10T08:10:30.000Z',
          request: { source: 'chat', userMessageId: 'msg_user' },
          response: { text: '这是另一条回复。' },
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'reply_loop',
          status: 'waiting',
          detail: 'waiting for user-to-heroine chat reply evidence',
        }),
      ]),
    )
  })

  it('does not mark memory relationship loop passed without conversation-backed memory evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({ id: 'memory', kind: 'memory_extraction', status: 'ok', startedAt: '2026-06-10T08:01:00.000Z' }),
      ],
      feedPosts: [],
      memories: [makeMemory({ id: 'memory_1', evidenceMessageIds: ['missing_msg'] })],
      relationship: makeRelationship(),
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'memory_relationship_loop',
          status: 'waiting',
          detail: 'waiting for conversation-backed memory evidence',
        }),
      ]),
    )
  })

  it('does not mark memory relationship loop passed from debug-only evidence messages', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_debug', role: 'heroine', source: 'debug' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({ id: 'memory', kind: 'memory_extraction', status: 'ok', startedAt: '2026-06-10T08:01:00.000Z' }),
      ],
      feedPosts: [],
      memories: [makeMemory({ id: 'memory_1', evidenceMessageIds: ['msg_debug'] })],
      relationship: makeRelationship(),
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'memory_relationship_loop',
          status: 'waiting',
          detail: 'waiting for conversation-backed memory evidence',
        }),
      ]),
    )
  })

  it('does not mark memory relationship loop passed with only stale memory extraction PromptLog evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_user', role: 'user', source: 'chat', createdAt: '2026-06-10T08:10:00.000Z' }),
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', createdAt: '2026-06-10T08:11:00.000Z' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({ id: 'stale_memory', kind: 'memory_extraction', status: 'ok', startedAt: '2026-06-10T07:50:00.000Z' }),
      ],
      feedPosts: [],
      memories: [makeMemory({ id: 'memory_1', evidenceMessageIds: ['msg_user', 'msg_reply'] })],
      relationship: makeRelationship(),
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'memory_relationship_loop',
          status: 'waiting',
          detail: 'waiting for conversation-backed memory evidence',
        }),
      ]),
    )
  })

  it('does not mark memory relationship loop passed when memory extraction belongs to other evidence messages', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_user', role: 'user', source: 'chat', createdAt: '2026-06-10T08:10:00.000Z' }),
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', createdAt: '2026-06-10T08:11:00.000Z' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'wrong_memory_request',
          kind: 'memory_extraction',
          status: 'ok',
          startedAt: '2026-06-10T08:11:00.000Z',
          request: { evidenceMessageIds: ['other_user_message', 'other_reply_message'] },
        }),
      ],
      feedPosts: [],
      memories: [makeMemory({ id: 'memory_1', evidenceMessageIds: ['msg_user', 'msg_reply'] })],
      relationship: makeRelationship(),
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'memory_relationship_loop',
          status: 'waiting',
          detail: 'waiting for conversation-backed memory evidence',
        }),
      ]),
    )
  })

  it('does not mark memory relationship loop passed when memory extraction response does not include the memory', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_user', role: 'user', source: 'chat', createdAt: '2026-06-10T08:10:00.000Z' }),
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', createdAt: '2026-06-10T08:11:00.000Z' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'wrong_memory_response',
          kind: 'memory_extraction',
          status: 'ok',
          startedAt: '2026-06-10T08:11:00.000Z',
          request: { evidenceMessageIds: ['msg_user', 'msg_reply'] },
          response: {
            memories: [
              { kind: 'fact', summary: '用户今天提到了另一件事。', confidence: 0.7 },
            ],
          },
        }),
      ],
      feedPosts: [],
      memories: [makeMemory({ id: 'memory_1', evidenceMessageIds: ['msg_user', 'msg_reply'] })],
      relationship: makeRelationship(),
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'memory_relationship_loop',
          status: 'waiting',
          detail: 'waiting for conversation-backed memory evidence',
        }),
      ]),
    )
  })

  it('does not mark PromptLog audit passed without completion timing evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [],
      promptLogs: [
        makePromptLog({
          id: 'reply_without_timing',
          kind: 'reply',
          status: 'ok',
          startedAt: '2026-06-10T08:00:00.000Z',
          complete: false,
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'promptlog_audit',
          status: 'waiting',
          detail: 'waiting for PromptLog timing evidence',
        }),
      ]),
    )
  })

  it('does not use incomplete ok PromptLogs as subsystem evidence', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_1' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_1',
          messageId: 'msg_reply',
          voiceStatus: 'ready',
          requestId: 'tts_req_1',
          visemes: 2,
          playbackStatus: 'ended',
        }),
      ],
      promptLogs: [
        makePromptLog({
          id: 'reply_without_timing',
          kind: 'reply',
          status: 'ok',
          startedAt: '2026-06-10T08:00:00.000Z',
          complete: false,
        }),
      ],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'reply_loop',
          status: 'waiting',
        }),
      ]),
    )
  })

  it('does not mark presentation or voice loops passed from debug heroine messages', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_debug', role: 'heroine', source: 'debug', presentationId: 'presentation_debug' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_debug',
          messageId: 'msg_debug',
          voiceStatus: 'ready',
          requestId: 'tts_req_1',
          visemes: 2,
          playbackStatus: 'ended',
        }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'presentation_loop',
          status: 'waiting',
          detail: 'waiting for message-bound ReplyPresentation',
        }),
        expect.objectContaining({
          id: 'voice_loop',
          status: 'waiting',
          detail: 'waiting for real TTS output',
        }),
      ]),
    )
  })

  it('does not mark presentation loop passed for orphan ReplyPresentation records', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_orphan',
          messageId: 'missing_msg',
          voiceStatus: 'ready',
          requestId: 'tts_req_1',
          visemes: 2,
          playbackStatus: 'ended',
        }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'presentation_loop',
          status: 'waiting',
          detail: 'waiting for message-bound ReplyPresentation',
        }),
      ]),
    )
  })

  it('does not mark presentation loop passed when Live2D motion evidence is blank', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_blank_live2d' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_blank_live2d',
          messageId: 'msg_reply',
          voiceStatus: 'ready',
          live2d: {
            enterMotion: '',
            speakingMotion: '   ',
            exitMotion: '',
          },
        }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'presentation_loop',
          status: 'waiting',
          detail: 'waiting for usable Live2D presentation evidence',
        }),
      ]),
    )
  })

  it('does not mark product presentation loop passed from Live2D plan evidence alone when the real renderer is still fallback', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      live2dRendererMode: 'fallback',
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_live2d_plan' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_live2d_plan',
          messageId: 'msg_reply',
          voiceStatus: 'ready',
        }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'presentation_loop',
          status: 'waiting',
          detail: 'waiting for real Live2D renderer evidence',
        }),
      ]),
    )
  })

  it('does not mark product presentation loop passed from stored presentation evidence until the real renderer performs the matching plan', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      live2dRendererMode: 'real',
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_live2d_plan' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_live2d_plan',
          messageId: 'msg_reply',
          voiceStatus: 'ready',
        }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'presentation_loop',
          status: 'waiting',
          detail: 'waiting for current Live2D plan evidence',
        }),
      ]),
    )
  })

  it('marks product presentation loop passed when the real renderer performed the latest presentation plan', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      live2dRendererMode: 'real',
      live2dLastPresentationPlan: {
        messageId: 'msg_reply',
        expression: 'smile',
        enterMotion: 'smile_in',
        speakingMotion: 'soft_talk',
        exitMotion: 'idle',
        mouth: 'audio',
      },
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_live2d_plan' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_live2d_plan',
          messageId: 'msg_reply',
          voiceStatus: 'ready',
        }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'presentation_loop',
          status: 'passed',
          detail: 'recorded 1 usable Live2D presentation(s)',
        }),
      ]),
    )
  })

  it('does not mark product presentation loop passed when the matching Live2D plan belongs to an older message', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      live2dRendererMode: 'real',
      live2dLastPresentationPlan: {
        messageId: 'msg_old',
        expression: 'smile',
        enterMotion: 'smile_in',
        speakingMotion: 'soft_talk',
        exitMotion: 'idle',
        mouth: 'audio',
      },
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_live2d_plan' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_live2d_plan',
          messageId: 'msg_reply',
          voiceStatus: 'ready',
        }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'presentation_loop',
          status: 'waiting',
          detail: 'waiting for current Live2D plan evidence',
        }),
      ]),
    )
  })

  it('does not mark presentation or voice loops passed when presentation text does not match the message', () => {
    const checklist = buildProductCoreLoopChecklist({
      aiMode: 'real',
      ttsMode: 'real',
      messages: [
        makeMessage({ id: 'msg_reply', role: 'heroine', source: 'chat', presentationId: 'presentation_mismatch' }),
      ],
      events: [],
      candidates: [],
      sessions: [],
      decisions: [],
      presentations: [
        makePresentation({
          id: 'presentation_mismatch',
          messageId: 'msg_reply',
          text: '这是另一条表现文本。',
          voiceStatus: 'ready',
          requestId: 'tts_req_1',
          visemes: 2,
          playbackStatus: 'ended',
        }),
      ],
      promptLogs: [],
      feedPosts: [],
      memories: [],
      relationship: undefined,
    })

    expect(checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'presentation_loop',
          status: 'waiting',
          detail: 'waiting for message-bound ReplyPresentation',
        }),
        expect.objectContaining({
          id: 'voice_loop',
          status: 'waiting',
          detail: 'waiting for real TTS output',
        }),
      ]),
    )
  })
})

function makePromptLog(input: {
  id: string
  kind: PromptLog['kind']
  status: PromptLog['status']
  startedAt: string
  requestId?: string
  durationMs?: number
  finishedAt?: string
  complete?: boolean
  request?: unknown
  response?: unknown
}): PromptLog {
  const isComplete = input.complete ?? true
  return {
    id: input.id,
    kind: input.kind,
    request: input.request ?? {},
    response: input.response,
    status: input.status,
    startedAt: input.startedAt,
    requestId: input.requestId,
    durationMs: isComplete ? input.durationMs ?? 37 : input.durationMs,
    finishedAt: isComplete ? input.finishedAt ?? '2026-06-10T08:00:01.000Z' : input.finishedAt,
  }
}

function makePresentation(input: {
  id: string
  messageId?: string
  text?: string
  voiceStatus: ReplyPresentation['voice']['status']
  requestId?: string
  visemes?: number
  playbackStatus?: NonNullable<ReplyPresentation['voice']['playback']>['status']
  playbackStartedAt?: string | null
  playbackEndedAt?: string | null
  provider?: string
  audioAsset?: boolean
  live2d?: Partial<ReplyPresentation['live2d']>
}): ReplyPresentation {
  const hasAudioAsset = input.audioAsset === true
  const playback = input.playbackStatus
    ? {
        status: input.playbackStatus,
        startedAt:
          input.playbackStartedAt === null
            ? undefined
            : input.playbackStartedAt ?? (input.playbackStatus === 'ended' ? '2026-06-10T08:00:01.000Z' : undefined),
        endedAt:
          input.playbackEndedAt === null
            ? undefined
            : input.playbackEndedAt ?? (input.playbackStatus === 'ended' ? '2026-06-10T08:00:02.000Z' : undefined),
      }
    : undefined
  return {
    id: input.id,
    messageId: input.messageId ?? 'msg_1',
    text: input.text ?? `${input.messageId ?? 'msg_1'} text`,
    voice: {
      provider: input.provider ?? 'volcengine-http',
      status: input.voiceStatus,
      requestId: input.requestId,
      audioBlobId: hasAudioAsset ? `audio_${input.id}` : undefined,
      audioUrl: hasAudioAsset ? `blob:galpet/${input.id}` : undefined,
      visemes: input.visemes ? Array.from({ length: input.visemes }, (_, index) => ({ t: index * 60, mouth: 0.4 })) : undefined,
      playback,
    },
    live2d: {
      expression: 'smile',
      enterMotion: 'smile_in',
      speakingMotion: 'soft_talk',
      exitMotion: 'idle',
      ...input.live2d,
    },
  }
}

function makeMessage(input: {
  id: string
  role: Message['role']
  source: Message['source']
  presentationId?: string
  relatedEventId?: string
  createdAt?: string
}): Message {
  return {
    id: input.id,
    role: input.role,
    source: input.source,
    text: `${input.id} text`,
    createdAt: input.createdAt ?? '2026-06-10T08:00:00.000Z',
    presentationId: input.presentationId,
    relatedEventId: input.relatedEventId,
  }
}

function makeEvent(input: {
  id: string
  status: HerDayEvent['status']
  title?: string
  summary?: string
  publishedFeedPostId?: string
  timeWindow?: HerDayEvent['timeWindow']
}): HerDayEvent {
  return {
    id: input.id,
    title: input.title ?? '书店路过',
    summary: input.summary ?? '她今天有一件真实日程。',
    timeWindow: input.timeWindow ?? { start: '2026-06-10T08:00:00.000Z', end: '2026-06-10T09:00:00.000Z' },
    mood: 'calm',
    tags: [],
    contactDesire: 0.8,
    interruptionRisk: 0.2,
    memoryAnchors: [],
    mediaIntents: [],
    status: input.status,
    publishedFeedPostId: input.publishedFeedPostId,
  }
}

function makeCandidate(input: {
  id: string
  eventId: string
  status: ProactiveCandidate['status']
}): ProactiveCandidate {
  return {
    id: input.id,
    eventId: input.eventId,
    score: 0.7,
    reason: '想说一句',
    risk: 0.2,
    teaser: '我刚路过一家书店。',
    status: input.status,
    createdAt: '2026-06-10T08:05:00.000Z',
  }
}

function makeSession(input: {
  id: string
  candidateId: string
  eventId: string
  status?: ProactiveSession['status']
  openingMessages?: Message[]
}): ProactiveSession {
  return {
    id: input.id,
    candidateId: input.candidateId,
    eventId: input.eventId,
    status: input.status ?? 'active',
    openingMessages: input.openingMessages ?? [
      makeMessage({
        id: 'session_opening',
        role: 'heroine',
        source: 'proactive',
        presentationId: 'presentation_1',
        relatedEventId: input.eventId,
        createdAt: '2026-06-10T08:06:00.000Z',
      }),
    ],
    choices: [{ id: 'choice_1', label: '然后呢', intent: 'warm_reply' }],
    media: [],
    expressionHints: ['smile'],
    voiceStyleHints: ['soft'],
    createdAt: '2026-06-10T08:06:00.000Z',
  }
}

function makeDecision(input: {
  id: string
  reason: ProactiveDecisionLog['reason']
  bestCandidateId?: string
  createdAt?: string
}): ProactiveDecisionLog {
  return {
    id: input.id,
    reason: input.reason,
    candidateIds: input.bestCandidateId ? [input.bestCandidateId] : [],
    bestCandidateId: input.bestCandidateId,
    createdAt: input.createdAt ?? '2026-06-10T08:05:30.000Z',
  }
}

function makeActionDecision(input: {
  id: string
  phase: ActionDecisionLog['phase']
  action: ActionDecisionLog['action']
  toolName: string
  targetIds: string[]
  createdAt?: string
}): ActionDecisionLog {
  return {
    id: input.id,
    phase: input.phase,
    action: input.action,
    toolName: input.toolName,
    reason: '测试行动决策',
    targetIds: input.targetIds,
    arguments: {},
    factors: [],
    createdAt: input.createdAt ?? '2026-06-10T08:00:00.000Z',
  }
}

function makeFeedPost(input: {
  id: string
  eventId: string
  text?: string
  backflowMessageId?: string
  liked?: boolean
  likedAt?: string
}): FeedPost {
  const liked = input.liked ?? Boolean(input.backflowMessageId)
  return {
    id: input.id,
    eventId: input.eventId,
    text: input.text ?? '刚路过一家书店。',
    media: [],
    liked,
    backflowMessageId: input.backflowMessageId,
    likedAt: input.likedAt ?? (liked ? '2026-06-10T08:12:00.000Z' : undefined),
    createdAt: '2026-06-10T08:10:00.000Z',
  }
}

function makeMemory(input: { id: string; evidenceMessageIds?: string[] }): Memory {
  return {
    id: input.id,
    kind: 'preference',
    summary: '用户喜欢雨天书店',
    evidenceMessageIds: input.evidenceMessageIds ?? ['msg_user'],
    confidence: 0.8,
    createdAt: '2026-06-10T08:11:00.000Z',
  }
}

function makeRelationship(): RelationshipState {
  return {
    affection: 36,
    trust: 28,
    familiarity: 14,
    mood: 'bright',
    stage: 'friend',
    updatedAt: '2026-06-10T08:12:00.000Z',
  }
}
