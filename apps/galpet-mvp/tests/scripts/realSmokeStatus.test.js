import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { buildRealSmokeStatus, formatRealSmokeStatus, readRealSmokeStatusFile } from '../../scripts/realSmokeStatus.mjs'

describe('real smoke status summary', () => {
  it('summarizes a passed real smoke report without exposing provider secrets', () => {
    const status = buildRealSmokeStatus(makePassedReport())

    expect(status).toEqual({
      status: 'passed',
      reason: 'all_real_smoke_coverage_passed',
      runSummary: '3/3 runs completed',
      coverageSummary: '12/12 coverage items passed',
      missing: [],
      runs: [
        { label: 'Ark AI', status: 'passed', reason: '' },
        { label: 'Volcengine TTS', status: 'passed', reason: '' },
        { label: 'Live2D Browser', status: 'passed', reason: '' },
      ],
      nextAction: 'Real AI, TTS, and Live2D smoke coverage is complete.',
    })
    expect(formatRealSmokeStatus(status)).toContain('Real smoke status: passed')
  })

  it('summarizes incomplete reports with safe next action', () => {
    const status = buildRealSmokeStatus({
      status: 'incomplete',
      plannedRunCount: 1,
      completedRunCount: 0,
      completion: {
        status: 'incomplete',
        reason: 'incomplete_smoke_config',
        missing: ['Ark model'],
      },
      runs: [
        { label: 'Ark AI pending', status: 'not_started', reason: 'configuration_incomplete' },
      ],
      coverageItems: [
        { id: 'ai_structured_reply', status: 'not_started', reason: 'configuration_incomplete' },
        { id: 'localbrain_chat_reply', status: 'not_started', reason: 'configuration_incomplete' },
      ],
    })

    expect(status).toMatchObject({
      status: 'incomplete',
      reason: 'incomplete_smoke_config',
      runSummary: '0/1 runs completed',
      coverageSummary: '0/2 coverage items passed',
      missing: ['Ark model'],
      runs: [{ label: 'Ark AI pending', status: 'not_started', reason: 'configuration_incomplete' }],
      nextAction: 'Run npm run test:smoke:local with hidden AI/TTS credentials and Live2D model/Core URLs, then npm run test:smoke:report.',
    })
  })

  it('does not treat a malformed passed report as completed real smoke evidence', () => {
    const status = buildRealSmokeStatus({
      schemaVersion: 1,
      status: 'passed',
      plannedRunCount: 2,
      completedRunCount: 2,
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
      },
      runs: [],
      coverageItems: [],
    })

    expect(status.status).toBe('invalid_passed_report')
    expect(status.reason).toBe('passed_report_failed_verification')
    expect(status.missing).toEqual(expect.arrayContaining([
      'Missing passed smoke run: Ark AI',
      'Missing required coverage item: ai_structured_reply',
    ]))
    expect(status.nextAction).toBe('Run npm run test:smoke:local with hidden AI/TTS credentials and Live2D model/Core URLs, then npm run test:smoke:report.')
    expect(formatRealSmokeStatus(status)).not.toContain('Real AI and TTS smoke coverage is complete.')
  })

  it('marks incomplete reports with persisted secrets or provider config keys as invalid', () => {
    const leakedKey = ['ark', 'a'.repeat(36)].join('-')
    const status = buildRealSmokeStatus({
      status: 'incomplete',
      plannedRunCount: 1,
      completedRunCount: 0,
      completion: {
        status: 'incomplete',
        reason: 'incomplete_smoke_config',
        missing: [],
      },
      runs: [
        {
          label: 'Ark AI',
          status: 'not_started',
          env: {
            ARK_API_KEY: leakedKey,
          },
        },
      ],
      coverageItems: [],
    })

    expect(status).toMatchObject({
      status: 'invalid_report',
      reason: 'report_contains_forbidden_fields',
      runSummary: '0/1 runs completed',
      coverageSummary: '0/0 coverage items passed',
    })
    expect(status.missing).toEqual(expect.arrayContaining([
      'Report must not contain env fields',
      'Report must not contain provider credential or config keys',
      'Report contains a secret-shaped value',
    ]))
    expect(formatRealSmokeStatus(status)).not.toContain(leakedKey)
  })

  it('distinguishes missing reports from invalid report files without echoing file contents', async () => {
    const root = await mkdtemp(join(tmpdir(), 'galpet-real-smoke-status-'))
    try {
      const missingStatus = await readRealSmokeStatusFile(join(root, 'missing.json'))
      expect(missingStatus).toMatchObject({
        status: 'missing_report',
        reason: 'report_file_not_found',
        runSummary: '0/0 runs completed',
        coverageSummary: '0/0 coverage items passed',
      })

      const invalidJsonPath = join(root, 'invalid-json.json')
      const leakedSecret = `sk-${'a'.repeat(32)}`
      await writeFile(invalidJsonPath, `{"status":"passed","leak":"${leakedSecret}"`, 'utf8')
      const invalidJsonStatus = await readRealSmokeStatusFile(invalidJsonPath)
      expect(invalidJsonStatus).toMatchObject({
        status: 'invalid_report',
        reason: 'report_json_parse_failed',
        runSummary: '0/0 runs completed',
        coverageSummary: '0/0 coverage items passed',
      })
      expect(formatRealSmokeStatus(invalidJsonStatus)).not.toContain(leakedSecret)

      const invalidShapePath = join(root, 'invalid-shape.json')
      await writeFile(invalidShapePath, '[]', 'utf8')
      const invalidShapeStatus = await readRealSmokeStatusFile(invalidShapePath)
      expect(invalidShapeStatus).toMatchObject({
        status: 'invalid_report',
        reason: 'report_must_be_json_object',
      })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})

function makePassedReport() {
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
    coverageItems: [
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
    ],
  }
}
