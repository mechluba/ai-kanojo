import { describe, expect, it } from 'vitest'

import { verifyRealSmokeReport } from '../../scripts/verifyRealSmokeReport.mjs'

describe('verifyRealSmokeReport', () => {
  it('accepts a no-secret report with full AI, TTS, and real Live2D renderer coverage passed', () => {
    const result = verifyRealSmokeReport(makeReport())

    expect(result).toEqual({ ok: true, errors: [] })
  })

  it('rejects passed reports without real Live2D renderer coverage', () => {
    const report = makeReport({
      coverageItems: fullCoverageItems().filter((item) => item.id !== 'live2d_real_renderer'),
    })

    const result = verifyRealSmokeReport(report)

    expect(result.ok).toBe(false)
    expect(result.errors).toContain('Missing required coverage item: live2d_real_renderer')
  })

  it('rejects passed reports without a matching completion marker', () => {
    const missingCompletion = verifyRealSmokeReport(makeReport({ completion: undefined }))
    const wrongCompletion = verifyRealSmokeReport(makeReport({
      completion: {
        status: 'incomplete',
        reason: 'planned_run_not_started',
        missing: [],
      },
    }))

    expect(missingCompletion.ok).toBe(false)
    expect(missingCompletion.errors).toContain('Completion marker is missing')
    expect(wrongCompletion.ok).toBe(false)
    expect(wrongCompletion.errors).toEqual(expect.arrayContaining([
      'Completion status is incomplete; expected passed',
      'Completion reason is planned_run_not_started; expected all_real_smoke_coverage_passed',
    ]))
  })

  it('rejects reports that skipped required TTS coverage', () => {
    const report = makeReport({
      coverageItems: fullCoverageItems().filter((item) => !item.id.startsWith('tts_') && item.id !== 'audio_cache' && item.id !== 'visemes' && item.id !== 'playback_interface' && item.id !== 'live2d_idle_fallback'),
    })

    const result = verifyRealSmokeReport(report)

    expect(result.ok).toBe(false)
    expect(result.errors).toContain('Missing required coverage item: tts_synthesis')
    expect(result.errors).toContain('Missing required coverage item: live2d_idle_fallback')
  })

  it('rejects reports with incomplete or failed coverage items', () => {
    const result = verifyRealSmokeReport(makeReport({
      status: 'incomplete',
      runs: [
        { label: 'Ark AI', status: 'passed' },
        { label: 'Volcengine TTS', status: 'not_started' },
      ],
      coverageItems: fullCoverageItems().map((item) =>
        item.runLabel === 'Volcengine TTS' ? { ...item, status: 'not_started' } : item,
      ),
    }))

    expect(result.ok).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      'Report status is incomplete; expected passed',
      'Run Volcengine TTS status is not_started; expected passed',
      'Coverage item tts_synthesis status is not_started; expected passed',
    ]))
  })

  it('rejects passed reports when the required provider runs are missing', () => {
    const result = verifyRealSmokeReport(makeReport({ runs: [] }))

    expect(result.ok).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      'Missing passed smoke run: Ark AI',
      'Missing passed smoke run: Volcengine TTS',
      'Missing passed smoke run: Live2D Browser',
    ]))
  })

  it('rejects passed reports without concrete execution timing and zero exit codes', () => {
    const result = verifyRealSmokeReport(makeReport({
      startedAt: '',
      endedAt: '',
      runs: [
        { label: 'Ark AI', status: 'passed' },
        { label: 'Volcengine TTS', status: 'passed' },
        { label: 'Live2D Browser', status: 'passed' },
      ],
    }))

    expect(result.ok).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      'Report startedAt is missing or invalid',
      'Report endedAt is missing or invalid',
      'Run Ark AI startedAt is missing or invalid',
      'Run Ark AI endedAt is missing or invalid',
      'Run Ark AI exitCode is undefined; expected 0',
      'Run Volcengine TTS startedAt is missing or invalid',
      'Run Volcengine TTS endedAt is missing or invalid',
      'Run Volcengine TTS exitCode is undefined; expected 0',
      'Run Live2D Browser startedAt is missing or invalid',
      'Run Live2D Browser endedAt is missing or invalid',
      'Run Live2D Browser exitCode is undefined; expected 0',
    ]))
  })

  it('rejects passed reports with inconsistent run and coverage counts', () => {
    const result = verifyRealSmokeReport(makeReport({
      plannedRunCount: 99,
      completedRunCount: 1,
      coverageItems: [
        ...fullCoverageItems(),
        {
          id: 'scripted_demo_route',
          runLabel: 'Ark AI',
          status: 'passed',
          evidence: {
            testFile: 'tests/integration/deepseekSmoke.test.ts',
            testName: 'runs one real structured reply call',
          },
        },
      ],
    }))

    expect(result.ok).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      'plannedRunCount is 99; expected 3',
      'completedRunCount is 1; expected 3',
      'coverageItems has 13 item(s); expected 12',
      'Unexpected coverage item: scripted_demo_route',
    ]))
  })

  it('rejects passed reports when provider runs do not use the required smoke commands', () => {
    const result = verifyRealSmokeReport(makeReport({
      runs: [
        {
          label: 'Ark AI',
          command: 'npm',
          args: ['run', 'test:fake-ai-demo'],
          status: 'passed',
          startedAt: '2026-06-10T03:00:00.000Z',
          endedAt: '2026-06-10T03:00:01.000Z',
          exitCode: 0,
        },
        {
          label: 'Volcengine TTS',
          command: 'node',
          args: ['scripts/fakeTtsDemo.mjs'],
          status: 'passed',
          startedAt: '2026-06-10T03:00:02.000Z',
          endedAt: '2026-06-10T03:00:03.000Z',
          exitCode: 0,
        },
        {
          label: 'Live2D Browser',
          command: 'node',
          args: ['scripts/fakeLive2DDemo.mjs'],
          status: 'passed',
          startedAt: '2026-06-10T03:00:03.000Z',
          endedAt: '2026-06-10T03:00:04.000Z',
          exitCode: 0,
        },
      ],
    }))

    expect(result.ok).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      'Run Ark AI command is npm run test:fake-ai-demo; expected npm run test:smoke:deepseek',
      'Run Volcengine TTS command is node scripts/fakeTtsDemo.mjs; expected npm run test:smoke:tts',
      'Run Live2D Browser command is node scripts/fakeLive2DDemo.mjs; expected npm run test:smoke:live2d',
    ]))
  })

  it('rejects passed provider runs that still contain failure fields', () => {
    const result = verifyRealSmokeReport(makeReport({
      runs: [
        {
          label: 'Ark AI',
          command: 'npm',
          args: ['run', 'test:smoke:deepseek'],
          status: 'passed',
          startedAt: '2026-06-10T03:00:00.000Z',
          endedAt: '2026-06-10T03:00:01.000Z',
          exitCode: 0,
          reason: 'exit_code',
        },
        {
          label: 'Volcengine TTS',
          command: 'npm',
          args: ['run', 'test:smoke:tts'],
          status: 'passed',
          startedAt: '2026-06-10T03:00:02.000Z',
          endedAt: '2026-06-10T03:00:03.000Z',
          exitCode: 0,
          error: 'exit code 1',
        },
      ],
    }))

    expect(result.ok).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      'Run Ark AI is passed but still contains reason',
      'Run Volcengine TTS is passed but still contains error',
    ]))
  })

  it('rejects provider runs outside the report execution window', () => {
    const result = verifyRealSmokeReport(makeReport({
      startedAt: '2026-06-10T03:00:00.000Z',
      endedAt: '2026-06-10T03:00:03.000Z',
      runs: [
        {
          label: 'Ark AI',
          command: 'npm',
          args: ['run', 'test:smoke:deepseek'],
          status: 'passed',
          startedAt: '2026-06-10T02:59:59.000Z',
          endedAt: '2026-06-10T03:00:01.000Z',
          exitCode: 0,
        },
        {
          label: 'Volcengine TTS',
          command: 'npm',
          args: ['run', 'test:smoke:tts'],
          status: 'passed',
          startedAt: '2026-06-10T03:00:02.000Z',
          endedAt: '2026-06-10T03:00:04.000Z',
          exitCode: 0,
        },
      ],
    }))

    expect(result.ok).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      'Run Ark AI startedAt is before report startedAt',
      'Run Volcengine TTS endedAt is after report endedAt',
    ]))
  })

  it('rejects coverage items assigned to the wrong smoke run label', () => {
    const result = verifyRealSmokeReport(makeReport({
      coverageItems: fullCoverageItems().map((item) => {
        if (item.id === 'tts_synthesis') {
          return { ...item, runLabel: 'Ark AI' }
        }
        if (item.id === 'ai_day_planning') {
          return { ...item, runLabel: 'Volcengine TTS' }
        }
        return item
      }),
    }))

    expect(result.ok).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      'Coverage item ai_day_planning runLabel is Volcengine TTS; expected Ark AI',
      'Coverage item tts_synthesis runLabel is Ark AI; expected Volcengine TTS',
    ]))
  })

  it('rejects coverage items without the expected smoke test evidence', () => {
    const missingEvidence = verifyRealSmokeReport(makeReport({
      coverageItems: fullCoverageItems().map((item) => (
        item.id === 'ai_structured_reply' ? { id: item.id, runLabel: item.runLabel, status: item.status } : item
      )),
    }))

    expect(missingEvidence.ok).toBe(false)
    expect(missingEvidence.errors).toEqual(expect.arrayContaining([
      'Coverage item ai_structured_reply evidence is missing',
    ]))

    const wrongEvidence = verifyRealSmokeReport(makeReport({
      coverageItems: fullCoverageItems().map((item) => {
        if (item.id === 'tts_synthesis') {
          return {
            ...item,
            evidence: {
              testFile: 'tests/integration/deepseekSmoke.test.ts',
              testName: 'runs one real structured reply call',
            },
          }
        }
        return item
      }),
    }))

    expect(wrongEvidence.ok).toBe(false)
    expect(wrongEvidence.errors).toEqual(expect.arrayContaining([
      'Coverage item tts_synthesis evidence testFile is tests/integration/deepseekSmoke.test.ts; expected tests/integration/ttsSmoke.test.ts',
      'Coverage item tts_synthesis evidence testName is runs one real structured reply call; expected runs one real text-to-speech synthesis call',
    ]))

    const oldPassiveReplyEvidence = verifyRealSmokeReport(makeReport({
      coverageItems: fullCoverageItems().map((item) =>
        item.id === 'localbrain_chat_reply'
          ? {
              ...item,
              evidence: {
                testFile: 'tests/integration/deepseekSmoke.test.ts',
                testName: 'runs a real LocalBrain user-message reply flow',
              },
            }
          : item,
      ),
    }))

    expect(oldPassiveReplyEvidence.ok).toBe(false)
    expect(oldPassiveReplyEvidence.errors).toContain(
      'Coverage item localbrain_chat_reply evidence testName is runs a real LocalBrain user-message reply flow; expected runs a real action-decision-backed LocalBrain user-message reply flow',
    )

    const oldTTSPlaybackEvidence = verifyRealSmokeReport(makeReport({
      coverageItems: fullCoverageItems().map((item) =>
        item.id === 'playback_interface'
          ? {
              ...item,
              evidence: {
                testFile: 'tests/integration/ttsSmoke.test.ts',
                testName: 'runs real TTS through presentation, cache, lip-sync, and Live2D fallback',
              },
            }
          : item,
      ),
    }))

    expect(oldTTSPlaybackEvidence.ok).toBe(false)
    expect(oldTTSPlaybackEvidence.errors).toContain(
      'Coverage item playback_interface evidence testName is runs real TTS through presentation, cache, lip-sync, and Live2D fallback; expected runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback',
    )

    const oldLive2DEvidence = verifyRealSmokeReport(makeReport({
      coverageItems: fullCoverageItems().map((item) =>
        item.id === 'live2d_real_renderer'
          ? {
              ...item,
              evidence: {
                testFile: 'tests/integration/live2dSmoke.test.ts',
                testName: 'renders visible pixels from a configured Cubism model through the real Pixi Live2D renderer',
              },
            }
          : item,
      ),
    }))

    expect(oldLive2DEvidence.ok).toBe(false)
    expect(oldLive2DEvidence.errors).toContain(
      'Coverage item live2d_real_renderer evidence testName is renders visible pixels from a configured Cubism model through the real Pixi Live2D renderer; expected renders visible pixels and executes a message-bound presentation plan through the real Pixi Live2D renderer',
    )
  })

  it('rejects reports that contain env fields or secret-shaped values', () => {
    const leakedKey = ['sk', 'a'.repeat(32)].join('-')
    const result = verifyRealSmokeReport(makeReport({
      runs: [
        {
          label: 'Ark AI',
          status: 'passed',
          env: { DEEPSEEK_API_KEY: leakedKey },
        },
      ],
    }))

    expect(result.ok).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      'Report must not contain env fields',
      'Report contains a secret-shaped value',
    ]))
  })

  it('rejects reports that contain provider credential or config key names even with test-shaped values', () => {
    const result = verifyRealSmokeReport(makeReport({
      diagnostics: {
        ARK_API_KEY: 'unit-test-api-key',
        VOLCENGINE_TTS_TOKEN: 'unit-test-tts-token',
        volcengine_tts_app_id: 'unit-test-app-id',
        voice_type: 'unit-test-voice',
      },
    }))

    expect(result.ok).toBe(false)
    expect(result.errors).toContain('Report must not contain provider credential or config keys')
  })

  it('rejects reports that contain Live2D asset URL config key names', () => {
    const result = verifyRealSmokeReport(makeReport({
      diagnostics: {
        live2dModelUrl: 'https://assets.example.test/heroine/model.model3.json',
        VITE_GALPET_LIVE2D_CUBISM_CORE_URL: 'https://assets.example.test/live2dcubismcore.min.js',
      },
    }))

    expect(result.ok).toBe(false)
    expect(result.errors).toContain('Report must not contain provider credential or config keys')
  })

  it('rejects reports that contain Live2D asset URLs under generic fields', () => {
    const result = verifyRealSmokeReport(makeReport({
      diagnostics: {
        assetA: 'https://assets.example.test/heroine/runtime/model.model3.json',
        assetB: 'https://assets.example.test/cubism/live2dcubismcore.min.js',
      },
    }))

    expect(result.ok).toBe(false)
    expect(result.errors).toContain('Report contains a Live2D asset URL')
  })

  it('rejects reports that contain raw process or provider payload fields', () => {
    const result = verifyRealSmokeReport(makeReport({
      runs: [
        {
          label: 'Ark AI',
          command: 'npm',
          args: ['run', 'test:smoke:deepseek'],
          status: 'passed',
          startedAt: '2026-06-10T03:00:00.000Z',
          endedAt: '2026-06-10T03:00:01.000Z',
          exitCode: 0,
          stdout: 'unit-test provider transcript',
        },
        {
          label: 'Volcengine TTS',
          command: 'npm',
          args: ['run', 'test:smoke:tts'],
          status: 'passed',
          startedAt: '2026-06-10T03:00:02.000Z',
          endedAt: '2026-06-10T03:00:03.000Z',
          exitCode: 0,
          rawResponse: { message: 'unit-test provider payload' },
        },
      ],
      diagnostics: {
        requestBody: 'unit-test request body',
      },
    }))

    expect(result.ok).toBe(false)
    expect(result.errors).toContain('Report must not contain raw process or provider payload fields')
  })

  it('rejects reports without a complete runtime summary for the real providers that ran', () => {
    const missingSummary = verifyRealSmokeReport(makeReport({
      runtimeSummary: undefined,
    }))

    expect(missingSummary.ok).toBe(false)
    expect(missingSummary.errors).toEqual(expect.arrayContaining([
      'Missing runtime summary for AI smoke target',
      'Missing runtime summary for TTS smoke target',
      'Missing runtime summary for Live2D smoke target',
    ]))

    const incompleteSummary = verifyRealSmokeReport(makeReport({
      runtimeSummary: {
        ai: {
          configured: true,
          provider: 'ark',
          runLabel: 'Ark AI',
          model: '',
          baseUrl: '',
        },
        tts: {
          configured: false,
          provider: 'volcengine',
          runLabel: 'Volcengine TTS',
          cluster: '',
          endpoint: '',
        },
        live2d: {
          configured: false,
          runLabel: 'Live2D Browser',
          renderer: '',
        },
      },
    }))

    expect(incompleteSummary.ok).toBe(false)
    expect(incompleteSummary.errors).toEqual(expect.arrayContaining([
      'Runtime summary AI model is missing',
      'Runtime summary AI baseUrl is missing',
      'Runtime summary TTS target is not configured',
      'Runtime summary TTS cluster is missing',
      'Runtime summary TTS endpoint is missing',
      'Runtime summary Live2D target is not configured',
      'Runtime summary Live2D renderer is missing',
    ]))
  })

  it('rejects passed reports that summarize Live2D as a fallback renderer', () => {
    const result = verifyRealSmokeReport(makeReport({
      runtimeSummary: {
        ...makeReport().runtimeSummary,
        live2d: {
          configured: true,
          runLabel: 'Live2D Browser',
          renderer: 'fallback',
        },
      },
    }))

    expect(result.ok).toBe(false)
    expect(result.errors).toContain('Runtime summary Live2D renderer is fallback; expected pixi-live2d-display/cubism4')
  })

  it('rejects passed reports that summarize TTS with a non-adapter provider name', () => {
    const result = verifyRealSmokeReport(makeReport({
      runtimeSummary: {
        ...makeReport().runtimeSummary,
        tts: {
          configured: true,
          provider: 'volcengine',
          runLabel: 'Volcengine TTS',
          cluster: 'volcano_icl',
          endpoint: 'https://openspeech.bytedance.com/api/v1/tts',
        },
      },
    }))

    expect(result.ok).toBe(false)
    expect(result.errors).toContain('Runtime summary TTS provider is volcengine; expected volcengine-http')
  })

  it('rejects passed reports that summarize AI with a mock provider or mismatched run label', () => {
    const mockProvider = verifyRealSmokeReport(makeReport({
      runtimeSummary: {
        ...makeReport().runtimeSummary,
        ai: {
          configured: true,
          provider: 'mock',
          runLabel: 'Ark AI',
          model: 'doubao-unit-test-model',
          baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
        },
      },
    }))
    const mismatchedRunLabel = verifyRealSmokeReport(makeReport({
      runtimeSummary: {
        ...makeReport().runtimeSummary,
        ai: {
          configured: true,
          provider: 'deepseek',
          runLabel: 'Ark AI',
          model: 'deepseek-unit-test-model',
          baseUrl: 'https://api.deepseek.com',
        },
      },
    }))

    expect(mockProvider.ok).toBe(false)
    expect(mockProvider.errors).toContain('Runtime summary AI provider is mock; expected one of deepseek, ark, custom')
    expect(mismatchedRunLabel.ok).toBe(false)
    expect(mismatchedRunLabel.errors).toContain('Runtime summary AI provider deepseek does not match runLabel Ark AI')
  })
})

function makeReport(overrides = {}) {
  return {
    schemaVersion: 1,
    status: 'passed',
    startedAt: '2026-06-10T03:00:00.000Z',
    endedAt: '2026-06-10T03:00:04.000Z',
    plannedRunCount: 3,
    completedRunCount: 3,
    completion: {
      status: 'passed',
      reason: 'all_real_smoke_coverage_passed',
      missing: [],
    },
    runtimeSummary: {
      ai: {
        configured: true,
        provider: 'ark',
        runLabel: 'Ark AI',
        model: 'doubao-unit-test-model',
        baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
      },
      tts: {
        configured: true,
        provider: 'volcengine-http',
        runLabel: 'Volcengine TTS',
        cluster: 'volcano_icl',
        endpoint: 'https://openspeech.bytedance.com/api/v1/tts',
      },
      live2d: {
        configured: true,
        runLabel: 'Live2D Browser',
        renderer: 'pixi-live2d-display/cubism4',
      },
    },
    coverageItems: fullCoverageItems(),
    runs: [
      {
        label: 'Ark AI',
        command: 'npm',
        args: ['run', 'test:smoke:deepseek'],
        status: 'passed',
        startedAt: '2026-06-10T03:00:00.000Z',
        endedAt: '2026-06-10T03:00:01.000Z',
        exitCode: 0,
      },
      {
        label: 'Volcengine TTS',
        command: 'npm',
        args: ['run', 'test:smoke:tts'],
        status: 'passed',
        startedAt: '2026-06-10T03:00:02.000Z',
        endedAt: '2026-06-10T03:00:03.000Z',
        exitCode: 0,
      },
      {
        label: 'Live2D Browser',
        command: 'npm',
        args: ['run', 'test:smoke:live2d'],
        status: 'passed',
        startedAt: '2026-06-10T03:00:03.000Z',
        endedAt: '2026-06-10T03:00:04.000Z',
        exitCode: 0,
      },
    ],
    ...overrides,
  }
}

function fullCoverageItems() {
  return [
    {
      id: 'ai_structured_reply',
      runLabel: 'Ark AI',
      status: 'passed',
      evidence: {
        testFile: 'tests/integration/deepseekSmoke.test.ts',
        testName: 'runs one real structured reply call',
      },
    },
    {
      id: 'localbrain_chat_reply',
      runLabel: 'Ark AI',
      status: 'passed',
      evidence: {
        testFile: 'tests/integration/deepseekSmoke.test.ts',
        testName: 'runs a real action-decision-backed LocalBrain user-message reply flow',
      },
    },
    {
      id: 'ai_day_planning',
      runLabel: 'Ark AI',
      status: 'passed',
      evidence: {
        testFile: 'tests/integration/deepseekSmoke.test.ts',
        testName: 'runs a real LocalBrain day-planning and proactive-candidate flow',
      },
    },
    {
      id: 'event_backed_proactive_teaser',
      runLabel: 'Ark AI',
      status: 'passed',
      evidence: {
        testFile: 'tests/integration/deepseekSmoke.test.ts',
        testName: 'runs a real event-backed proactive tick, session opening, and continuation flow',
      },
    },
    {
      id: 'proactive_session_open',
      runLabel: 'Ark AI',
      status: 'passed',
      evidence: {
        testFile: 'tests/integration/deepseekSmoke.test.ts',
        testName: 'runs a real event-backed proactive tick, session opening, and continuation flow',
      },
    },
    {
      id: 'proactive_session_continue',
      runLabel: 'Ark AI',
      status: 'passed',
      evidence: {
        testFile: 'tests/integration/deepseekSmoke.test.ts',
        testName: 'runs a real event-backed proactive tick, session opening, and continuation flow',
      },
    },
    {
      id: 'tts_synthesis',
      runLabel: 'Volcengine TTS',
      status: 'passed',
      evidence: {
        testFile: 'tests/integration/ttsSmoke.test.ts',
        testName: 'runs one real text-to-speech synthesis call',
      },
    },
    {
      id: 'audio_cache',
      runLabel: 'Volcengine TTS',
      status: 'passed',
      evidence: {
        testFile: 'tests/integration/ttsSmoke.test.ts',
        testName: 'runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback',
      },
    },
    {
      id: 'visemes',
      runLabel: 'Volcengine TTS',
      status: 'passed',
      evidence: {
        testFile: 'tests/integration/ttsSmoke.test.ts',
        testName: 'runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback',
      },
    },
    {
      id: 'playback_interface',
      runLabel: 'Volcengine TTS',
      status: 'passed',
      evidence: {
        testFile: 'tests/integration/ttsSmoke.test.ts',
        testName: 'runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback',
      },
    },
    {
      id: 'live2d_idle_fallback',
      runLabel: 'Volcengine TTS',
      status: 'passed',
      evidence: {
        testFile: 'tests/integration/ttsSmoke.test.ts',
        testName: 'runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback',
      },
    },
    {
      id: 'live2d_real_renderer',
      runLabel: 'Live2D Browser',
      status: 'passed',
      evidence: {
        testFile: 'tests/integration/live2dSmoke.test.ts',
        testName: 'renders visible pixels and executes a message-bound presentation plan through the real Pixi Live2D renderer',
      },
    },
  ]
}
