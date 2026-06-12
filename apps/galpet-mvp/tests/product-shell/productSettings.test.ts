import { describe, expect, it } from 'vitest'

import { loadRuntimeConfig } from '../../src/runtime/localRuntimeConfig'
import { createProductSettingsDraft, updateProductSettingsDraft, toLocalRuntimeConfigInput } from '../../src/product-shell/productSettings'

describe('Product Shell settings', () => {
  it('creates an editable draft from the current runtime config', () => {
    const config = loadRuntimeConfig({
      VITE_AI_PROVIDER: 'ark',
      VITE_ARK_API_KEY: 'unit-test-ai-key-abcdefghijklmnopqrstuvwxyz',
      VITE_ARK_MODEL: 'doubao-unit-model',
      VITE_ARK_BASE_URL: 'https://ark.example.test/api/v3',
      VITE_VOLCENGINE_TTS_APP_ID: 'unit-app-id',
      VITE_VOLCENGINE_TTS_TOKEN: 'unit-test-tts-token',
      VITE_VOLCENGINE_TTS_VOICE_TYPE: 'unit-voice-id',
      VITE_VOLCENGINE_TTS_CLUSTER: 'unit-cluster',
      VITE_VOLCENGINE_TTS_ENDPOINT: 'https://tts.example.test/api/v1/tts',
      VITE_GALPET_QUIET_HOURS_ENABLED: 'true',
      VITE_GALPET_QUIET_HOURS_START: '23',
      VITE_GALPET_QUIET_HOURS_END: '8',
      VITE_GALPET_HEROINE_NAME: '测试女主',
      VITE_GALPET_HEROINE_PROFILE: '会过自己的一天。',
      VITE_GALPET_HEROINE_SPEAKING_STYLE: '自然。',
      VITE_GALPET_LIVE2D_MODEL_URL: '/live2d/env/haizi.model3.json',
      VITE_GALPET_LIVE2D_CUBISM_CORE_URL: '/live2d/env/live2dcubismcore.min.js',
    })

    expect(createProductSettingsDraft(config)).toEqual({
      aiProvider: 'ark',
      aiApiKey: 'unit-test-ai-key-abcdefghijklmnopqrstuvwxyz',
      aiModel: 'doubao-unit-model',
      aiBaseUrl: 'https://ark.example.test/api/v3',
      ttsAppId: 'unit-app-id',
      ttsToken: 'unit-test-tts-token',
      ttsVoiceType: 'unit-voice-id',
      ttsCluster: 'unit-cluster',
      ttsEndpoint: 'https://tts.example.test/api/v1/tts',
      quietHoursEnabled: true,
      quietHoursStart: '23',
      quietHoursEnd: '8',
      heroineName: '测试女主',
      heroineProfile: '会过自己的一天。',
      heroineSpeakingStyle: '自然。',
      live2dModelUrl: '/live2d/env/haizi.model3.json',
      live2dCubismCoreUrl: '/live2d/env/live2dcubismcore.min.js',
    })
  })

  it('normalizes draft values before saving browser-local runtime config', () => {
    const input = toLocalRuntimeConfigInput({
      aiProvider: 'custom',
      aiApiKey: '  unit-test-ai-key  ',
      aiModel: '  custom-model  ',
      aiBaseUrl: '  https://custom.example.test/v1/  ',
      ttsAppId: '  app-id  ',
      ttsToken: '  tts-token  ',
      ttsVoiceType: '  voice-id  ',
      ttsCluster: '  unit-cluster  ',
      ttsEndpoint: '  https://tts.example.test/api/v1/tts  ',
      quietHoursEnabled: true,
      quietHoursStart: '22',
      quietHoursEnd: '7',
      heroineName: '  海子姐  ',
      heroineProfile: '  住在手机里。  ',
      heroineSpeakingStyle: '  亲近、克制。  ',
      live2dModelUrl: '  /live2d/local/haizi.model3.json  ',
      live2dCubismCoreUrl: '  /live2d/local/live2dcubismcore.min.js  ',
    })

    expect(input).toEqual({
      ai: {
        provider: 'custom',
        apiKey: 'unit-test-ai-key',
        model: 'custom-model',
        baseUrl: 'https://custom.example.test/v1/',
      },
      tts: {
        appId: 'app-id',
        token: 'tts-token',
        voiceType: 'voice-id',
        cluster: 'unit-cluster',
        endpoint: 'https://tts.example.test/api/v1/tts',
      },
      proactive: {
        quietHours: {
          enabled: true,
          startHour: 22,
          endHour: 7,
        },
      },
      persona: {
        name: '海子姐',
        profile: '住在手机里。',
        speakingStyle: '亲近、克制。',
      },
      live2d: {
        modelUrl: '/live2d/local/haizi.model3.json',
        cubismCoreUrl: '/live2d/local/live2dcubismcore.min.js',
      },
    })
  })

  it('clears inherited DeepSeek default model when switching the product shell draft to Ark', () => {
    const draft = createProductSettingsDraft(loadRuntimeConfig({}))

    const updated = updateProductSettingsDraft(draft, 'aiProvider', 'ark')

    expect(updated.aiProvider).toBe('ark')
    expect(updated.aiModel).toBe('')
  })

  it('restores the DeepSeek default model when switching back from an empty Ark draft', () => {
    const updated = updateProductSettingsDraft(
      {
        ...createProductSettingsDraft(loadRuntimeConfig({})),
        aiProvider: 'ark',
        aiModel: '',
      },
      'aiProvider',
      'deepseek',
    )

    expect(updated.aiProvider).toBe('deepseek')
    expect(updated.aiModel).toBe('deepseek-v4-flash')
  })

  it('keeps a user-entered model when switching AI provider', () => {
    const updated = updateProductSettingsDraft(
      {
        ...createProductSettingsDraft(loadRuntimeConfig({})),
        aiModel: 'user-selected-model',
      },
      'aiProvider',
      'ark',
    )

    expect(updated.aiProvider).toBe('ark')
    expect(updated.aiModel).toBe('user-selected-model')
  })
})
