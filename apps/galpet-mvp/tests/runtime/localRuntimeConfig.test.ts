import { afterEach, describe, expect, it } from 'vitest'

import {
  clearLocalRuntimeConfig,
  loadRuntimeConfig,
  maskSecret,
  saveLocalRuntimeConfig,
  summarizeRuntimeConfig,
} from '../../src/runtime/localRuntimeConfig'

afterEach(() => {
  localStorage.clear()
})

describe('local runtime config', () => {
  it('loads env config first and masks secrets for display', () => {
    const config = loadRuntimeConfig({
      VITE_DEEPSEEK_API_KEY: 'unit-test-api-key-abcdefghijklmnopqrstuvwxyz',
      VITE_DEEPSEEK_MODEL: 'deepseek-v4-flash',
      VITE_DEEPSEEK_BASE_URL: 'https://ai-gateway.example.test/api',
      VITE_VOLCENGINE_TTS_APP_ID: 'app-id',
      VITE_VOLCENGINE_TTS_TOKEN: 'token-1234567890',
      VITE_VOLCENGINE_TTS_VOICE_TYPE: 'voice-id',
      VITE_VOLCENGINE_TTS_CLUSTER: 'volcano_icl',
      VITE_VOLCENGINE_TTS_ENDPOINT: 'https://tts-env.example.test/api/v1/tts',
      VITE_GALPET_QUIET_HOURS_ENABLED: 'true',
      VITE_GALPET_QUIET_HOURS_START: '22',
      VITE_GALPET_QUIET_HOURS_END: '7',
      VITE_GALPET_LIVE2D_MODEL_URL: '/live2d/haizi/haizi.model3.json',
      VITE_GALPET_LIVE2D_CUBISM_CORE_URL: '/live2d/runtime/live2dcubismcore.min.js',
    })

    expect(config.source).toBe('env')
    expect(config.ai.apiKey).toBe('unit-test-api-key-abcdefghijklmnopqrstuvwxyz')
    expect(config.ai.baseUrl).toBe('https://ai-gateway.example.test/api')
    expect(config.tts.voiceType).toBe('voice-id')
    expect(config.tts.endpoint).toBe('https://tts-env.example.test/api/v1/tts')
    expect(config.proactive.quietHours).toEqual({ enabled: true, startHour: 22, endHour: 7 })
    expect(config.live2d.modelUrl).toBe('/live2d/haizi/haizi.model3.json')
    expect(config.live2d.cubismCoreUrl).toBe('/live2d/runtime/live2dcubismcore.min.js')
    expect(maskSecret(config.ai.apiKey)).toBe('unit...wxyz')
  })

  it('loads Ark AI env config without falling back to the DeepSeek model or endpoint', () => {
    const config = loadRuntimeConfig({
      VITE_AI_PROVIDER: 'ark',
      VITE_ARK_API_KEY: 'unit-test-arkey-abcdefghijklmnopqrstuvwxyz',
      VITE_ARK_MODEL: 'doubao-unit-test-model',
    })

    expect(config.source).toBe('env')
    expect(config.sources.ai).toBe('env')
    expect(config.ai.provider).toBe('ark')
    expect(config.ai.apiKey).toBe('unit-test-arkey-abcdefghijklmnopqrstuvwxyz')
    expect(config.ai.model).toBe('doubao-unit-test-model')
    expect(config.ai.baseUrl).toBe('')
  })

  it('does not mark custom AI as configured without an explicit base URL', () => {
    const config = loadRuntimeConfig({
      VITE_AI_PROVIDER: 'custom',
      VITE_AI_API_KEY: 'unit-test-custom-key-abcdefghijklmnopqrstuvwxyz',
      VITE_AI_MODEL: 'custom-unit-test-model',
    })

    expect(config.source).toBe('none')
    expect(config.sources.ai).toBe('none')
    expect(config.ai).toMatchObject({
      provider: 'custom',
      apiKey: 'unit-test-custom-key-abcdefghijklmnopqrstuvwxyz',
      model: 'custom-unit-test-model',
      baseUrl: '',
    })
  })

  it('warns and ignores AI env config when VITE_AI_PROVIDER is invalid', () => {
    const config = loadRuntimeConfig({
      VITE_AI_PROVIDER: 'deepsek',
      VITE_AI_API_KEY: 'unit-test-env-key-abcdefghijklmnopqrstuvwxyz',
      VITE_AI_MODEL: 'unit-test-model',
      VITE_AI_BASE_URL: 'https://wrong-provider.example.test/api',
    })

    expect(config.source).toBe('none')
    expect(config.sources.ai).toBe('none')
    expect(config.ai).toEqual({
      provider: 'deepseek',
      apiKey: '',
      model: 'deepseek-v4-flash',
      baseUrl: '',
    })
    expect(config.warnings).toEqual([
      {
        code: 'env_ai_provider_invalid',
        detail: 'AI Provider 环境变量无效，已忽略这组 AI 环境配置',
      },
    ])
  })

  it('warns and ignores browser-local AI credentials when the saved provider is invalid', () => {
    localStorage.setItem(
      'galpet.runtimeConfig.v1',
      JSON.stringify({
        ai: {
          provider: 'deepsek',
          apiKey: 'unit-test-local-key-abcdefghijklmnopqrstuvwxyz',
          model: 'unit-test-local-model',
          baseUrl: 'https://wrong-local-provider.example.test/api',
        },
        tts: {
          appId: 'local-app-id',
          token: 'local-tts-token',
          voiceType: 'local-voice-id',
          cluster: 'local-cluster',
          endpoint: 'https://tts-local.example.test/api/v1/tts',
        },
        proactive: {
          quietHours: { enabled: true, startHour: 21, endHour: 6 },
        },
      }),
    )

    const config = loadRuntimeConfig({})

    expect(config.source).toBe('local')
    expect(config.sources.ai).toBe('none')
    expect(config.sources.tts).toBe('local')
    expect(config.sources.proactive).toBe('local')
    expect(config.ai).toEqual({
      provider: 'deepseek',
      apiKey: '',
      model: 'deepseek-v4-flash',
      baseUrl: '',
    })
    expect(config.tts.token).toBe('local-tts-token')
    expect(config.proactive.quietHours).toEqual({ enabled: true, startHour: 21, endHour: 6 })
    expect(config.warnings).toEqual([
      {
        code: 'local_ai_provider_invalid',
        detail: '本地 AI Provider 配置无效，已忽略这组本地 AI 凭据',
      },
    ])
  })

  it('saves and reloads browser-local config without requiring env variables', () => {
    saveLocalRuntimeConfig({
      ai: {
        provider: 'ark',
        apiKey: 'ark-local-key',
        model: 'doubao-local-model',
        baseUrl: 'https://local-ai.example.test/api',
      },
      tts: {
        appId: 'app-id',
        token: 'tts-token',
        voiceType: 'voice-id',
        cluster: 'volcano_icl',
        endpoint: 'https://tts-local.example.test/api/v1/tts',
      },
      proactive: {
        quietHours: { enabled: true, startHour: 23, endHour: 8 },
      },
      persona: {
        name: '海子姐',
        profile: '住在手机里的 AI galgame 女主。',
        speakingStyle: '自然、亲近、偶尔调侃。',
      },
      live2d: {
        modelUrl: '/live2d/local/haizi.model3.json',
        cubismCoreUrl: '/live2d/local/live2dcubismcore.min.js',
      },
    })

    const config = loadRuntimeConfig({})

    expect(config.source).toBe('local')
    expect(config.ai.provider).toBe('ark')
    expect(config.ai.apiKey).toBe('ark-local-key')
    expect(config.ai.model).toBe('doubao-local-model')
    expect(config.ai.baseUrl).toBe('https://local-ai.example.test/api')
    expect(config.tts.token).toBe('tts-token')
    expect(config.tts.endpoint).toBe('https://tts-local.example.test/api/v1/tts')
    expect(config.proactive.quietHours).toEqual({ enabled: true, startHour: 23, endHour: 8 })
    expect(config.persona).toEqual({
      name: '海子姐',
      profile: '住在手机里的 AI galgame 女主。',
      speakingStyle: '自然、亲近、偶尔调侃。',
    })
    expect(config.live2d.modelUrl).toBe('/live2d/local/haizi.model3.json')
    expect(config.live2d.cubismCoreUrl).toBe('/live2d/local/live2dcubismcore.min.js')
  })

  it('loads persona from env without requiring AI or TTS credentials', () => {
    const config = loadRuntimeConfig({
      VITE_GALPET_HEROINE_NAME: '海子姐',
      VITE_GALPET_HEROINE_PROFILE: '会过自己一天的女主。',
      VITE_GALPET_HEROINE_SPEAKING_STYLE: '短句、自然、少解释。',
    })

    expect(config.source).toBe('env')
    expect(config.sources.persona).toBe('env')
    expect(config.persona).toEqual({
      name: '海子姐',
      profile: '会过自己一天的女主。',
      speakingStyle: '短句、自然、少解释。',
    })
  })

  it('merges partial env settings with browser-local API secrets by subsystem', () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'sk-local-key', model: 'local-model', baseUrl: 'https://local-ai.example.test/api' },
      tts: {
        appId: 'local-app-id',
        token: 'local-tts-token',
        voiceType: 'local-voice-id',
        cluster: 'local-cluster',
      },
      proactive: {
        quietHours: { enabled: false, startHour: 22, endHour: 7 },
      },
    })

    const config = loadRuntimeConfig({
      VITE_GALPET_QUIET_HOURS_ENABLED: 'true',
      VITE_GALPET_QUIET_HOURS_START: '1',
      VITE_GALPET_QUIET_HOURS_END: '5',
    })

    expect(config.source).toBe('mixed')
    expect(config.sources).toEqual({ ai: 'local', tts: 'local', proactive: 'env', persona: 'local', live2d: 'none' })
    expect(config.ai.apiKey).toBe('sk-local-key')
    expect(config.ai.model).toBe('local-model')
    expect(config.ai.baseUrl).toBe('https://local-ai.example.test/api')
    expect(config.tts.token).toBe('local-tts-token')
    expect(config.tts.cluster).toBe('local-cluster')
    expect(config.proactive.quietHours).toEqual({ enabled: true, startHour: 1, endHour: 5 })
  })

  it('marks TTS config as mixed when env overrides the local cluster', () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: '', model: 'deepseek-v4-flash' },
      tts: {
        appId: 'local-app-id',
        token: 'local-tts-token',
        voiceType: 'local-voice-id',
        cluster: 'local-cluster',
      },
      proactive: {
        quietHours: { enabled: false, startHour: 22, endHour: 7 },
      },
    })

    const config = loadRuntimeConfig({
      VITE_VOLCENGINE_TTS_CLUSTER: 'env-cluster',
    })

    expect(config.sources.tts).toBe('mixed')
    expect(config.tts.cluster).toBe('env-cluster')
  })

  it('keeps local proactive settings even when API keys are not configured', () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: '', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: {
        quietHours: { enabled: true, startHour: 21, endHour: 6 },
      },
    })

    const config = loadRuntimeConfig({})

    expect(config.source).toBe('local')
    expect(config.proactive.quietHours).toEqual({ enabled: true, startHour: 21, endHour: 6 })
  })

  it('clears browser-local config', () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'sk-local-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: {
        quietHours: { enabled: false, startHour: 22, endHour: 7 },
      },
    })

    clearLocalRuntimeConfig()

    expect(loadRuntimeConfig({}).source).toBe('none')
  })

  it('reports a corrupted browser-local config instead of silently treating it as absent', () => {
    localStorage.setItem('galpet.runtimeConfig.v1', '{not-json')

    const config = loadRuntimeConfig({})

    expect(config.source).toBe('none')
    expect(config.warnings).toEqual([
      {
        code: 'local_config_invalid',
        detail: '本地运行配置已损坏，已回退到安全默认配置',
      },
    ])
  })

  it('creates a safe runtime summary without secret fields or values for smoke verification', () => {
    saveLocalRuntimeConfig({
      ai: {
        provider: 'ark',
        apiKey: 'unit-test-ai-secret-value-abcdefghijklmnopqrstuvwxyz',
        model: 'doubao-real-smoke-model',
        baseUrl: 'https://ark-local.example.test/api/v3',
      },
      tts: {
        appId: 'unit-test-app-id-secret',
        token: 'unit-test-tts-token-secret-abcdefghijklmnopqrstuvwxyz',
        voiceType: 'unit-test-voice-secret',
        cluster: 'local-cluster',
        endpoint: 'https://tts-local.example.test/api/v1/tts',
      },
      proactive: {
        quietHours: { enabled: true, startHour: 21, endHour: 7 },
      },
      persona: {
        name: '海子姐',
        profile: '住在手机里的 AI galgame 女主。',
        speakingStyle: '自然、亲近、克制地调侃。',
      },
      live2d: {
        modelUrl: '/live2d/haizi/runtime.model3.json',
        cubismCoreUrl: '/live2d/haizi/live2dcubismcore.min.js',
      },
    })

    const config = loadRuntimeConfig({
      VITE_VOLCENGINE_TTS_CLUSTER: 'env-cluster',
    })
    const summary = summarizeRuntimeConfig(config)

    expect(summary).toEqual({
      ai: {
        configured: true,
        provider: 'ark',
        providerLabel: 'Ark',
        source: 'local',
        model: 'doubao-real-smoke-model',
        baseUrl: 'https://ark-local.example.test/api/v3',
      },
      tts: {
        configured: true,
        source: 'mixed',
        cluster: 'env-cluster',
        endpoint: 'https://tts-local.example.test/api/v1/tts',
      },
      proactive: {
        source: 'local',
        quietHours: { enabled: true, startHour: 21, endHour: 7 },
      },
      persona: {
        source: 'local',
        name: '海子姐',
      },
      live2d: {
        configured: true,
        source: 'local',
        modelUrl: '/live2d/haizi/runtime.model3.json',
        cubismCoreUrl: '/live2d/haizi/live2dcubismcore.min.js',
      },
      warningCodes: [],
    })

    const serialized = JSON.stringify(summary)
    expect(serialized).not.toMatch(/apiKey|token|appId|voiceType/)
    expect(serialized).not.toContain('unit-test-ai-secret-value-abcdefghijklmnopqrstuvwxyz')
    expect(serialized).not.toContain('unit-test-tts-token-secret-abcdefghijklmnopqrstuvwxyz')
    expect(serialized).not.toContain('unit-test-app-id-secret')
    expect(serialized).not.toContain('unit-test-voice-secret')
  })
})
