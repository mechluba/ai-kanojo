import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  buildRealSmokeChildEnv,
  buildRealSmokeReport,
  buildRealSmokePlan,
  describeRealSmokePlan,
  hasSecretInCommand,
  writeRealSmokeReport,
} from '../../scripts/realSmokeEnv.mjs'

describe('real smoke env helper', () => {
  it('keeps real credentials in child process env instead of npm command args', () => {
    const plan = buildRealSmokePlan({
      deepseekApiKey: 'unit-test-deepseek-secret',
      deepseekModel: 'deepseek-v4-flash',
      deepseekBaseUrl: 'https://gateway.example.test',
      volcengineAppId: 'unit-test-app-id',
      volcengineToken: 'unit-test-tts-token',
      volcengineVoiceType: 'unit-test-voice',
      volcengineCluster: 'volcano_icl',
      volcengineEndpoint: 'https://tts-smoke.example.test/api/v1/tts',
    })

    expect(toRunCommands(plan.runs)).toEqual([
      { label: 'DeepSeek', command: 'npm', args: ['run', 'test:smoke:deepseek'] },
      { label: 'Volcengine TTS', command: 'npm', args: ['run', 'test:smoke:tts'] },
    ])
    expect(plan.env).toMatchObject({
      DEEPSEEK_API_KEY: 'unit-test-deepseek-secret',
      DEEPSEEK_MODEL: 'deepseek-v4-flash',
      DEEPSEEK_BASE_URL: 'https://gateway.example.test',
      VOLCENGINE_TTS_APP_ID: 'unit-test-app-id',
      VOLCENGINE_TTS_TOKEN: 'unit-test-tts-token',
      VOLCENGINE_TTS_VOICE_TYPE: 'unit-test-voice',
      VOLCENGINE_TTS_CLUSTER: 'volcano_icl',
      VOLCENGINE_TTS_ENDPOINT: 'https://tts-smoke.example.test/api/v1/tts',
    })
    expect(hasSecretInCommand(plan)).toBe(false)
  })

  it('keeps AI and TTS credentials isolated to their own smoke runs', () => {
    const plan = buildRealSmokePlan({
      deepseekApiKey: 'unit-test-deepseek-secret',
      deepseekModel: 'deepseek-v4-flash',
      volcengineAppId: 'unit-test-app-id',
      volcengineToken: 'unit-test-tts-token',
      volcengineVoiceType: 'unit-test-voice',
    })

    expect(plan.runs[0]).toMatchObject({
      label: 'DeepSeek',
      env: {
        DEEPSEEK_API_KEY: 'unit-test-deepseek-secret',
        DEEPSEEK_MODEL: 'deepseek-v4-flash',
      },
    })
    expect(plan.runs[0].env).not.toHaveProperty('VOLCENGINE_TTS_TOKEN')
    expect(plan.runs[1]).toMatchObject({
      label: 'Volcengine TTS',
      env: {
        VOLCENGINE_TTS_APP_ID: 'unit-test-app-id',
        VOLCENGINE_TTS_TOKEN: 'unit-test-tts-token',
        VOLCENGINE_TTS_VOICE_TYPE: 'unit-test-voice',
      },
    })
    expect(plan.runs[1].env).not.toHaveProperty('DEEPSEEK_API_KEY')
  })

  it('plans Live2D browser smoke when model and Cubism Core URLs are provided', () => {
    const plan = buildRealSmokePlan({
      arkApiKey: 'ark-unit-test-secret',
      arkModel: 'doubao-unit-test-model',
      volcengineAppId: 'unit-test-app-id',
      volcengineToken: 'unit-test-tts-token',
      volcengineVoiceType: 'unit-test-voice',
      live2dModelUrl: 'https://assets.example.test/nagisa.model3.json',
      live2dCubismCoreUrl: 'https://assets.example.test/live2dcubismcore.min.js',
    })

    expect(toRunCommands(plan.runs)).toEqual([
      { label: 'Ark AI', command: 'npm', args: ['run', 'test:smoke:deepseek'] },
      { label: 'Volcengine TTS', command: 'npm', args: ['run', 'test:smoke:tts'] },
      { label: 'Live2D Browser', command: 'npm', args: ['run', 'test:smoke:live2d'] },
    ])
    expect(plan.runs[2].env).toEqual({
      GALPET_LIVE2D_MODEL_URL: 'https://assets.example.test/nagisa.model3.json',
      GALPET_LIVE2D_CUBISM_CORE_URL: 'https://assets.example.test/live2dcubismcore.min.js',
    })
    expect(hasSecretInCommand(plan)).toBe(false)
  })

  it('describes the real smoke coverage without exposing credentials', () => {
    const plan = buildRealSmokePlan({
      arkApiKey: 'ark-unit-test-secret',
      arkModel: 'doubao-unit-test-model',
      volcengineAppId: 'unit-test-app-id',
      volcengineToken: 'unit-test-tts-token',
      volcengineVoiceType: 'unit-test-voice',
    })

    const summary = describeRealSmokePlan(plan)

    expect(summary).toEqual([
      'Ark AI: structured reply, action-decision-backed LocalBrain chat reply, day planning, event-backed proactive teaser, session opening, and session continuation',
      'Volcengine TTS: synthesis, audio cache, visemes, playback interface, Live2D idle fallback',
    ])
    expect(summary.join('\n')).not.toContain('ark-unit-test-secret')
    expect(summary.join('\n')).not.toContain('unit-test-tts-token')
    expect(summary.join('\n')).not.toContain('unit-test-app-id')
    expect(summary.join('\n')).not.toContain('unit-test-voice')
  })

  it('strips inherited provider secrets before building a smoke child environment', () => {
    const childEnv = buildRealSmokeChildEnv(
      {
        PATH: '/usr/bin',
        DEEPSEEK_API_KEY: 'stale-deepseek-secret',
        VITE_DEEPSEEK_API_KEY: 'stale-vite-deepseek-secret',
        VOLCENGINE_TTS_TOKEN: 'stale-tts-secret',
        VITE_VOLCENGINE_TTS_TOKEN: 'stale-vite-tts-secret',
      },
      { DEEPSEEK_API_KEY: 'unit-test-deepseek-secret' },
    )

    expect(childEnv).toMatchObject({
      PATH: '/usr/bin',
      DEEPSEEK_API_KEY: 'unit-test-deepseek-secret',
    })
    expect(childEnv).not.toHaveProperty('VITE_DEEPSEEK_API_KEY')
    expect(childEnv).not.toHaveProperty('VOLCENGINE_TTS_TOKEN')
    expect(childEnv).not.toHaveProperty('VITE_VOLCENGINE_TTS_TOKEN')
  })

  it('strips stale inherited provider config before injecting a run environment', () => {
    const childEnv = buildRealSmokeChildEnv(
      {
        PATH: '/usr/bin',
        AI_PROVIDER: 'deepseek',
        VITE_AI_PROVIDER: 'custom',
        AI_MODEL: 'stale-generic-model',
        VITE_AI_BASE_URL: 'https://stale-ai.example.test',
        DEEPSEEK_MODEL: 'stale-deepseek-model',
        ARK_MODEL: 'stale-ark-model',
        VOLCENGINE_TTS_CLUSTER: 'stale-tts-cluster',
        VOLCENGINE_TTS_ENDPOINT: 'https://stale-tts.example.test',
      },
      {
        AI_PROVIDER: 'ark',
        ARK_MODEL: 'doubao-current-model',
        ARK_BASE_URL: 'https://ark-current.example.test/api/v3',
      },
    )

    expect(childEnv).toMatchObject({
      PATH: '/usr/bin',
      AI_PROVIDER: 'ark',
      ARK_MODEL: 'doubao-current-model',
      ARK_BASE_URL: 'https://ark-current.example.test/api/v3',
    })
    expect(childEnv).not.toHaveProperty('VITE_AI_PROVIDER')
    expect(childEnv).not.toHaveProperty('AI_MODEL')
    expect(childEnv).not.toHaveProperty('VITE_AI_BASE_URL')
    expect(childEnv).not.toHaveProperty('DEEPSEEK_MODEL')
    expect(childEnv).not.toHaveProperty('VOLCENGINE_TTS_CLUSTER')
    expect(childEnv).not.toHaveProperty('VOLCENGINE_TTS_ENDPOINT')
  })

  it('runs only configured providers and reports missing credentials without exposing values', () => {
    const plan = buildRealSmokePlan({
      deepseekApiKey: 'unit-test-deepseek-secret',
      volcengineToken: 'unit-test-incomplete-token',
    })

    expect(toRunCommands(plan.runs)).toEqual([
      { label: 'DeepSeek', command: 'npm', args: ['run', 'test:smoke:deepseek'] },
    ])
    expect(plan.missing).toEqual(['Volcengine TTS app id', 'Volcengine TTS voice type'])
    expect(JSON.stringify(plan.missing)).not.toContain('unit-test-incomplete-token')
  })

  it('plans Ark AI smoke with provider-specific env and keeps secrets out of command args', () => {
    const plan = buildRealSmokePlan({
      aiProvider: 'ark',
      arkApiKey: 'ark-unit-test-secret',
      arkModel: 'doubao-unit-test-model',
    })

    expect(toRunCommands(plan.runs)).toEqual([{ label: 'Ark AI', command: 'npm', args: ['run', 'test:smoke:deepseek'] }])
    expect(plan.runs[0].env).toMatchObject({
      AI_PROVIDER: 'ark',
      ARK_API_KEY: 'ark-unit-test-secret',
      ARK_MODEL: 'doubao-unit-test-model',
    })
    expect(plan.env).toMatchObject({
      AI_PROVIDER: 'ark',
      ARK_API_KEY: 'ark-unit-test-secret',
      ARK_MODEL: 'doubao-unit-test-model',
    })
    expect(hasSecretInCommand(plan)).toBe(false)
  })

  it('plans DeepSeek smoke when AI_PROVIDER is deepseek and generic AI env is provided', () => {
    const plan = buildRealSmokePlan({
      aiProvider: 'deepseek',
      aiApiKey: 'unit-test-generic-ai-secret',
      aiModel: 'deepseek-v4-flash',
      aiBaseUrl: 'https://deepseek-compatible.example.test',
    })

    expect(toRunCommands(plan.runs)).toEqual([{ label: 'DeepSeek', command: 'npm', args: ['run', 'test:smoke:deepseek'] }])
    expect(plan.runs[0].env).toMatchObject({
      AI_PROVIDER: 'deepseek',
      AI_API_KEY: 'unit-test-generic-ai-secret',
      AI_MODEL: 'deepseek-v4-flash',
      AI_BASE_URL: 'https://deepseek-compatible.example.test',
    })
    expect(plan.env).toMatchObject({
      AI_PROVIDER: 'deepseek',
      AI_API_KEY: 'unit-test-generic-ai-secret',
      AI_MODEL: 'deepseek-v4-flash',
      AI_BASE_URL: 'https://deepseek-compatible.example.test',
    })
    expect(hasSecretInCommand(plan)).toBe(false)
  })

  it('reports an invalid explicit AI provider without inferring another AI smoke target', () => {
    const plan = buildRealSmokePlan({
      aiProvider: 'deepsek',
      aiApiKey: 'unit-test-generic-ai-secret',
      aiModel: 'unit-test-model',
      arkApiKey: 'ark-unit-test-secret',
      arkModel: 'doubao-unit-test-model',
      deepseekApiKey: 'unit-test-deepseek-secret',
    })

    expect(plan.runs).toEqual([])
    expect(plan.env).toEqual({})
    expect(plan.missing).toEqual(['AI provider must be deepseek, ark, or custom'])
    expect(JSON.stringify(plan.missing)).not.toContain('unit-test')
  })

  it('builds a no-secret real smoke report from run results', () => {
    const plan = buildRealSmokePlan({
      arkApiKey: 'ark-unit-test-secret',
      arkModel: 'doubao-unit-test-model',
      volcengineAppId: 'unit-test-app-id',
      volcengineToken: 'unit-test-tts-token',
      volcengineVoiceType: 'unit-test-voice',
    })

    const report = buildRealSmokeReport(plan, [
      {
        label: 'Ark AI',
        command: 'npm',
        args: ['run', 'test:smoke:deepseek'],
        env: { ARK_API_KEY: 'ark-unit-test-secret' },
        status: 'passed',
        startedAt: '2026-06-10T03:00:00.000Z',
        endedAt: '2026-06-10T03:00:01.000Z',
        exitCode: 0,
      },
      {
        label: 'Volcengine TTS',
        command: 'npm',
        args: ['run', 'test:smoke:tts'],
        env: { VOLCENGINE_TTS_TOKEN: 'unit-test-tts-token' },
        status: 'failed',
        startedAt: '2026-06-10T03:00:02.000Z',
        endedAt: '2026-06-10T03:00:03.000Z',
        exitCode: 1,
        error: 'provider echoed unit-test-tts-token',
      },
    ], {
      startedAt: '2026-06-10T03:00:00.000Z',
      endedAt: '2026-06-10T03:00:03.000Z',
    })

    expect(report).toEqual({
      schemaVersion: 1,
      status: 'failed',
      startedAt: '2026-06-10T03:00:00.000Z',
      endedAt: '2026-06-10T03:00:03.000Z',
      plannedRunCount: 2,
      completedRunCount: 2,
      coverage: [
        'Ark AI: structured reply, action-decision-backed LocalBrain chat reply, day planning, event-backed proactive teaser, session opening, and session continuation',
        'Volcengine TTS: synthesis, audio cache, visemes, playback interface, Live2D idle fallback',
      ],
      completion: {
        status: 'failed',
        reason: 'run_failed',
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
      coverageItems: expectedCoverageItems({ aiRunLabel: 'Ark AI', aiStatus: 'passed', ttsStatus: 'failed', ttsReason: 'exit_code' }),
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
          status: 'failed',
          startedAt: '2026-06-10T03:00:02.000Z',
          endedAt: '2026-06-10T03:00:03.000Z',
          exitCode: 1,
          error: 'exit code 1',
          reason: 'exit_code',
        },
      ],
    })
    expect(JSON.stringify(report)).not.toContain('ark-unit-test-secret')
    expect(JSON.stringify(report)).not.toContain('unit-test-app-id')
    expect(JSON.stringify(report)).not.toContain('unit-test-tts-token')
    expect(JSON.stringify(report)).not.toContain('unit-test-voice')
    expect(JSON.stringify(report)).not.toContain('provider echoed')
    expect(JSON.stringify(report)).not.toContain('"env"')
    expect(JSON.stringify(report)).not.toMatch(/apiKey|token|appId|voiceType/)
  })

  it('marks a smoke report incomplete when later planned runs never start', () => {
    const plan = buildRealSmokePlan({
      arkApiKey: 'ark-unit-test-secret',
      arkModel: 'doubao-unit-test-model',
      volcengineAppId: 'unit-test-app-id',
      volcengineToken: 'unit-test-tts-token',
      volcengineVoiceType: 'unit-test-voice',
    })

    const report = buildRealSmokeReport(plan, [
      {
        label: 'Ark AI',
        command: 'npm',
        args: ['run', 'test:smoke:deepseek'],
        env: { ARK_API_KEY: 'ark-unit-test-secret' },
        status: 'failed',
        startedAt: '2026-06-10T03:00:00.000Z',
        endedAt: '2026-06-10T03:00:01.000Z',
        exitCode: 1,
      },
    ], {
      startedAt: '2026-06-10T03:00:00.000Z',
      endedAt: '2026-06-10T03:00:01.000Z',
    })

    expect(report).toMatchObject({
      schemaVersion: 1,
      status: 'incomplete',
      plannedRunCount: 2,
      completedRunCount: 1,
      completion: {
        status: 'incomplete',
        reason: 'run_failed',
        missing: [],
      },
      runs: [
        {
          label: 'Ark AI',
          status: 'failed',
          exitCode: 1,
          error: 'exit code 1',
          reason: 'exit_code',
        },
        {
          label: 'Volcengine TTS',
          command: 'npm',
          args: ['run', 'test:smoke:tts'],
          status: 'not_started',
          reason: 'previous_run_failed',
        },
      ],
    })
    expect(JSON.stringify(report)).not.toContain('ark-unit-test-secret')
    expect(JSON.stringify(report)).not.toContain('unit-test-app-id')
    expect(JSON.stringify(report)).not.toContain('unit-test-tts-token')
    expect(JSON.stringify(report)).not.toContain('unit-test-voice')
    expect(JSON.stringify(report)).not.toContain('"env"')
  })

  it('marks an empty smoke plan incomplete instead of treating zero runs as passed', () => {
    const plan = buildRealSmokePlan({})

    const report = buildRealSmokeReport(plan, [], {
      startedAt: '2026-06-10T03:00:00.000Z',
      endedAt: '2026-06-10T03:00:01.000Z',
    })

    expect(report).toMatchObject({
      schemaVersion: 1,
      status: 'incomplete',
      plannedRunCount: 0,
      completedRunCount: 0,
      completion: {
        status: 'incomplete',
        reason: 'no_real_smoke_provider_configured',
        missing: [],
      },
      runs: [],
      coverageItems: [],
    })
  })

  it('prioritizes incomplete config as the completion reason when an invalid provider leaves no runnable plan', () => {
    const plan = buildRealSmokePlan({
      aiProvider: 'deepsek',
      aiApiKey: 'unit-test-generic-ai-secret',
      aiModel: 'unit-test-model',
    })

    const report = buildRealSmokeReport(plan, [], {
      startedAt: '2026-06-10T03:00:00.000Z',
      endedAt: '2026-06-10T03:00:01.000Z',
    })

    expect(report).toMatchObject({
      status: 'incomplete',
      plannedRunCount: 0,
      completion: {
        status: 'incomplete',
        reason: 'incomplete_smoke_config',
        missing: ['AI provider must be deepseek, ark, or custom'],
      },
    })
    expect(JSON.stringify(report)).not.toContain('unit-test-generic-ai-secret')
  })

  it('records incomplete smoke config reasons without storing provided secret values', () => {
    const plan = buildRealSmokePlan({
      deepseekApiKey: 'unit-test-deepseek-secret',
      volcengineToken: 'unit-test-incomplete-token',
    })

    const report = buildRealSmokeReport(plan, [], {
      startedAt: '2026-06-10T03:00:00.000Z',
      endedAt: '2026-06-10T03:00:01.000Z',
    })

    expect(report).toMatchObject({
      status: 'incomplete',
      plannedRunCount: 1,
      completedRunCount: 0,
      completion: {
        status: 'incomplete',
        reason: 'incomplete_smoke_config',
        missing: ['Volcengine TTS app id', 'Volcengine TTS voice type'],
      },
      runs: [
        {
          label: 'DeepSeek',
          status: 'not_started',
          reason: 'configuration_incomplete',
        },
      ],
    })
    expect(report.coverageItems).toEqual(expectedCoverageItems({
      aiRunLabel: 'DeepSeek',
      aiStatus: 'not_started',
      aiReason: 'configuration_incomplete',
      ttsStatus: 'not_started',
      ttsReason: 'required_smoke_run_not_configured',
      live2dStatus: 'not_started',
      live2dReason: 'required_smoke_run_not_configured',
    }))
    expect(JSON.stringify(report)).not.toContain('unit-test-deepseek-secret')
    expect(JSON.stringify(report)).not.toContain('unit-test-incomplete-token')
    expect(JSON.stringify(report)).not.toContain('"env"')
  })

  it('adds machine-readable coverage items without storing provider secrets', () => {
    const plan = buildRealSmokePlan({
      arkApiKey: 'ark-unit-test-secret',
      arkModel: 'doubao-unit-test-model',
      volcengineAppId: 'unit-test-app-id',
      volcengineToken: 'unit-test-tts-token',
      volcengineVoiceType: 'unit-test-voice',
    })

    const report = buildRealSmokeReport(plan, [
      {
        label: 'Ark AI',
        command: 'npm',
        args: ['run', 'test:smoke:deepseek'],
        env: { ARK_API_KEY: 'ark-unit-test-secret' },
        status: 'passed',
        startedAt: '2026-06-10T03:00:00.000Z',
        endedAt: '2026-06-10T03:00:01.000Z',
        exitCode: 0,
      },
    ], {
      startedAt: '2026-06-10T03:00:00.000Z',
      endedAt: '2026-06-10T03:00:01.000Z',
    })

    expect(report.coverageItems).toEqual(expectedCoverageItems({
      aiRunLabel: 'Ark AI',
      aiStatus: 'passed',
      ttsStatus: 'not_started',
      ttsReason: 'planned_run_not_started',
    }))
    expect(JSON.stringify(report)).not.toContain('ark-unit-test-secret')
    expect(JSON.stringify(report)).not.toContain('unit-test-app-id')
    expect(JSON.stringify(report)).not.toContain('unit-test-tts-token')
    expect(JSON.stringify(report)).not.toContain('unit-test-voice')
    expect(JSON.stringify(report)).not.toContain('"env"')
  })

  it('keeps AI and TTS passed reports incomplete until a real Live2D renderer smoke exists', () => {
    const plan = buildRealSmokePlan({
      arkApiKey: 'ark-unit-test-secret',
      arkModel: 'doubao-unit-test-model',
      volcengineAppId: 'unit-test-app-id',
      volcengineToken: 'unit-test-tts-token',
      volcengineVoiceType: 'unit-test-voice',
    })

    const report = buildRealSmokeReport(plan, [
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
    ], {
      startedAt: '2026-06-10T03:00:00.000Z',
      endedAt: '2026-06-10T03:00:03.000Z',
    })

    expect(report).toMatchObject({
      status: 'incomplete',
      completion: {
        status: 'incomplete',
        reason: 'coverage_not_completed',
        missing: ['live2d_real_renderer'],
      },
    })
    expect(report.coverageItems.at(-1)).toEqual({
      id: 'live2d_real_renderer',
      runLabel: 'Live2D Browser',
      status: 'not_started',
      reason: 'required_smoke_run_not_configured',
      evidence: {
        testFile: 'tests/integration/live2dSmoke.test.ts',
        testName: 'renders visible pixels and executes a message-bound presentation plan through the real Pixi Live2D renderer',
      },
    })
  })

  it('keeps AI-only smoke reports incomplete until TTS and real Live2D coverage exist', () => {
    const plan = buildRealSmokePlan({
      arkApiKey: 'ark-unit-test-secret',
      arkModel: 'doubao-unit-test-model',
    })

    const report = buildRealSmokeReport(plan, [
      {
        label: 'Ark AI',
        command: 'npm',
        args: ['run', 'test:smoke:deepseek'],
        status: 'passed',
        startedAt: '2026-06-10T03:00:00.000Z',
        endedAt: '2026-06-10T03:00:01.000Z',
        exitCode: 0,
      },
    ], {
      startedAt: '2026-06-10T03:00:00.000Z',
      endedAt: '2026-06-10T03:00:01.000Z',
    })

    expect(report).toMatchObject({
      status: 'incomplete',
      completion: {
        status: 'incomplete',
        reason: 'coverage_not_completed',
        missing: [
          'tts_synthesis',
          'audio_cache',
          'visemes',
          'playback_interface',
          'live2d_idle_fallback',
          'live2d_real_renderer',
        ],
      },
    })
    expect(report.coverageItems).toEqual(expectedCoverageItems({
      aiRunLabel: 'Ark AI',
      aiStatus: 'passed',
      ttsStatus: 'not_started',
      ttsReason: 'required_smoke_run_not_configured',
      live2dStatus: 'not_started',
      live2dReason: 'required_smoke_run_not_configured',
    }))
    expect(JSON.stringify(report)).not.toContain('ark-unit-test-secret')
  })

  it('marks full AI, TTS, and Live2D browser smoke coverage as passed', () => {
    const plan = buildRealSmokePlan({
      arkApiKey: 'ark-unit-test-secret',
      arkModel: 'doubao-unit-test-model',
      volcengineAppId: 'unit-test-app-id',
      volcengineToken: 'unit-test-tts-token',
      volcengineVoiceType: 'unit-test-voice',
      live2dModelUrl: 'https://assets.example.test/nagisa.model3.json',
      live2dCubismCoreUrl: 'https://assets.example.test/live2dcubismcore.min.js',
    })

    const report = buildRealSmokeReport(plan, [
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
    ], {
      startedAt: '2026-06-10T03:00:00.000Z',
      endedAt: '2026-06-10T03:00:04.000Z',
    })

    expect(report).toMatchObject({
      status: 'passed',
      plannedRunCount: 3,
      completedRunCount: 3,
      completion: {
        status: 'passed',
        reason: 'all_real_smoke_coverage_passed',
        missing: [],
      },
      runtimeSummary: {
        live2d: {
          configured: true,
          runLabel: 'Live2D Browser',
          renderer: 'pixi-live2d-display/cubism4',
        },
      },
    })
    expect(report.coverageItems.at(-1)).toMatchObject({
      id: 'live2d_real_renderer',
      runLabel: 'Live2D Browser',
      status: 'passed',
    })
    expect(JSON.stringify(report)).not.toContain('assets.example.test')
  })

  it('adds a secret-free runtime summary to real smoke reports', () => {
    const plan = buildRealSmokePlan({
      aiProvider: 'custom',
      aiApiKey: 'unit-test-custom-ai-secret',
      aiModel: 'custom-real-model',
      aiBaseUrl: 'https://custom-ai.example.test/v1',
      volcengineAppId: 'unit-test-app-id',
      volcengineToken: 'unit-test-tts-token',
      volcengineVoiceType: 'unit-test-voice',
      volcengineCluster: 'unit-test-cluster',
      volcengineEndpoint: 'https://tts-smoke.example.test/api/v1/tts',
    })

    const report = buildRealSmokeReport(plan, [], {
      startedAt: '2026-06-10T03:00:00.000Z',
      endedAt: '2026-06-10T03:00:01.000Z',
    })

    expect(report.runtimeSummary).toEqual({
      ai: {
        configured: true,
        provider: 'custom',
        runLabel: 'Custom AI',
        model: 'custom-real-model',
        baseUrl: 'https://custom-ai.example.test/v1',
      },
      tts: {
        configured: true,
        provider: 'volcengine-http',
        runLabel: 'Volcengine TTS',
        cluster: 'unit-test-cluster',
        endpoint: 'https://tts-smoke.example.test/api/v1/tts',
      },
    })
    const serialized = JSON.stringify(report)
    expect(serialized).not.toContain('unit-test-custom-ai-secret')
    expect(serialized).not.toContain('unit-test-app-id')
    expect(serialized).not.toContain('unit-test-tts-token')
    expect(serialized).not.toContain('unit-test-voice')
    expect(serialized).not.toContain('"env"')
    expect(serialized).not.toMatch(/apiKey|token|appId|voiceType/)
  })

  it('writes a smoke report JSON artifact to nested directories without adding secrets', async () => {
    const root = await mkdtemp(join(tmpdir(), 'galpet-real-smoke-'))
    try {
      const reportPath = join(root, 'nested', 'latest.json')
      await writeRealSmokeReport(reportPath, {
        schemaVersion: 1,
        status: 'passed',
        startedAt: '2026-06-10T03:00:00.000Z',
        endedAt: '2026-06-10T03:00:01.000Z',
        coverage: ['DeepSeek: structured reply, action-decision-backed LocalBrain chat reply, day planning, event-backed proactive teaser, session opening, and session continuation'],
        runs: [
          {
            label: 'DeepSeek',
            command: 'npm',
            args: ['run', 'test:smoke:deepseek'],
            status: 'passed',
            startedAt: '2026-06-10T03:00:00.000Z',
            endedAt: '2026-06-10T03:00:01.000Z',
            exitCode: 0,
          },
        ],
      })

      const text = await readFile(reportPath, 'utf8')
      expect(JSON.parse(text)).toMatchObject({
        schemaVersion: 1,
        status: 'passed',
        runs: [{ label: 'DeepSeek', status: 'passed' }],
      })
      expect(text).not.toContain('unit-test-secret')
      expect(text).not.toContain('"env"')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})

function toRunCommands(runs) {
  return runs.map(({ label, command, args }) => ({ label, command, args }))
}

function expectedCoverageItems({ aiRunLabel, aiStatus, aiReason, ttsStatus, ttsReason, live2dStatus, live2dReason }) {
  const expectedLive2DStatus = live2dStatus ?? (aiStatus && ttsStatus ? 'not_started' : undefined)
  const expectedLive2DReason = live2dReason ?? (expectedLive2DStatus ? 'required_smoke_run_not_configured' : undefined)
  return [
    aiStatus ? {
      id: 'ai_structured_reply',
      runLabel: aiRunLabel,
      status: aiStatus,
      ...(aiReason ? { reason: aiReason } : {}),
      evidence: {
        testFile: 'tests/integration/deepseekSmoke.test.ts',
        testName: 'runs one real structured reply call',
      },
    } : undefined,
    aiStatus ? {
      id: 'localbrain_chat_reply',
      runLabel: aiRunLabel,
      status: aiStatus,
      ...(aiReason ? { reason: aiReason } : {}),
      evidence: {
        testFile: 'tests/integration/deepseekSmoke.test.ts',
        testName: 'runs a real action-decision-backed LocalBrain user-message reply flow',
      },
    } : undefined,
    aiStatus ? {
      id: 'ai_day_planning',
      runLabel: aiRunLabel,
      status: aiStatus,
      ...(aiReason ? { reason: aiReason } : {}),
      evidence: {
        testFile: 'tests/integration/deepseekSmoke.test.ts',
        testName: 'runs a real LocalBrain day-planning and proactive-candidate flow',
      },
    } : undefined,
    aiStatus ? {
      id: 'event_backed_proactive_teaser',
      runLabel: aiRunLabel,
      status: aiStatus,
      ...(aiReason ? { reason: aiReason } : {}),
      evidence: {
        testFile: 'tests/integration/deepseekSmoke.test.ts',
        testName: 'runs a real event-backed proactive tick, session opening, and continuation flow',
      },
    } : undefined,
    aiStatus ? {
      id: 'proactive_session_open',
      runLabel: aiRunLabel,
      status: aiStatus,
      ...(aiReason ? { reason: aiReason } : {}),
      evidence: {
        testFile: 'tests/integration/deepseekSmoke.test.ts',
        testName: 'runs a real event-backed proactive tick, session opening, and continuation flow',
      },
    } : undefined,
    aiStatus ? {
      id: 'proactive_session_continue',
      runLabel: aiRunLabel,
      status: aiStatus,
      ...(aiReason ? { reason: aiReason } : {}),
      evidence: {
        testFile: 'tests/integration/deepseekSmoke.test.ts',
        testName: 'runs a real event-backed proactive tick, session opening, and continuation flow',
      },
    } : undefined,
    ttsStatus ? {
      id: 'tts_synthesis',
      runLabel: 'Volcengine TTS',
      status: ttsStatus,
      ...(ttsReason ? { reason: ttsReason } : {}),
      evidence: {
        testFile: 'tests/integration/ttsSmoke.test.ts',
        testName: 'runs one real text-to-speech synthesis call',
      },
    } : undefined,
    ttsStatus ? {
      id: 'audio_cache',
      runLabel: 'Volcengine TTS',
      status: ttsStatus,
      ...(ttsReason ? { reason: ttsReason } : {}),
      evidence: {
        testFile: 'tests/integration/ttsSmoke.test.ts',
        testName: 'runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback',
      },
    } : undefined,
    ttsStatus ? {
      id: 'visemes',
      runLabel: 'Volcengine TTS',
      status: ttsStatus,
      ...(ttsReason ? { reason: ttsReason } : {}),
      evidence: {
        testFile: 'tests/integration/ttsSmoke.test.ts',
        testName: 'runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback',
      },
    } : undefined,
    ttsStatus ? {
      id: 'playback_interface',
      runLabel: 'Volcengine TTS',
      status: ttsStatus,
      ...(ttsReason ? { reason: ttsReason } : {}),
      evidence: {
        testFile: 'tests/integration/ttsSmoke.test.ts',
        testName: 'runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback',
      },
    } : undefined,
    ttsStatus ? {
      id: 'live2d_idle_fallback',
      runLabel: 'Volcengine TTS',
      status: ttsStatus,
      ...(ttsReason ? { reason: ttsReason } : {}),
      evidence: {
        testFile: 'tests/integration/ttsSmoke.test.ts',
        testName: 'runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback',
      },
    } : undefined,
    expectedLive2DStatus ? {
      id: 'live2d_real_renderer',
      runLabel: 'Live2D Browser',
      status: expectedLive2DStatus,
      ...(expectedLive2DReason ? { reason: expectedLive2DReason } : {}),
      evidence: {
        testFile: 'tests/integration/live2dSmoke.test.ts',
        testName: 'renders visible pixels and executes a message-bound presentation plan through the real Pixi Live2D renderer',
      },
    } : undefined,
  ].filter(Boolean)
}
