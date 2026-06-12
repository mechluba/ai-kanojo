import { getDefaultAIModel, type AIProvider, type LocalRuntimeConfigInput, type RuntimeConfig } from '../runtime/localRuntimeConfig'

export type ProductSettingsDraft = {
  aiProvider: AIProvider
  aiApiKey: string
  aiModel: string
  aiBaseUrl: string
  ttsAppId: string
  ttsToken: string
  ttsVoiceType: string
  ttsCluster: string
  ttsEndpoint: string
  quietHoursEnabled: boolean
  quietHoursStart: string
  quietHoursEnd: string
  heroineName: string
  heroineProfile: string
  heroineSpeakingStyle: string
  live2dModelUrl: string
  live2dCubismCoreUrl: string
}

export function createProductSettingsDraft(config: RuntimeConfig): ProductSettingsDraft {
  return {
    aiProvider: config.ai.provider,
    aiApiKey: config.ai.apiKey,
    aiModel: config.ai.model,
    aiBaseUrl: config.ai.baseUrl,
    ttsAppId: config.tts.appId,
    ttsToken: config.tts.token,
    ttsVoiceType: config.tts.voiceType,
    ttsCluster: config.tts.cluster,
    ttsEndpoint: config.tts.endpoint,
    quietHoursEnabled: config.proactive.quietHours.enabled,
    quietHoursStart: String(config.proactive.quietHours.startHour),
    quietHoursEnd: String(config.proactive.quietHours.endHour),
    heroineName: config.persona.name,
    heroineProfile: config.persona.profile,
    heroineSpeakingStyle: config.persona.speakingStyle,
    live2dModelUrl: config.live2d.modelUrl,
    live2dCubismCoreUrl: config.live2d.cubismCoreUrl,
  }
}

export function updateProductSettingsDraft<K extends keyof ProductSettingsDraft>(
  draft: ProductSettingsDraft,
  key: K,
  value: ProductSettingsDraft[K],
): ProductSettingsDraft {
  if (key !== 'aiProvider') {
    return { ...draft, [key]: value }
  }

  const provider = value as AIProvider
  const currentModel = draft.aiModel
  const inheritedDefaultModel = currentModel === getDefaultAIModel(draft.aiProvider)
  return {
    ...draft,
    aiProvider: provider,
    aiModel: !currentModel || inheritedDefaultModel ? getDefaultAIModel(provider) : currentModel,
  }
}

export function toLocalRuntimeConfigInput(draft: ProductSettingsDraft): LocalRuntimeConfigInput {
  return {
    ai: {
      provider: draft.aiProvider,
      apiKey: draft.aiApiKey.trim(),
      model: draft.aiModel.trim(),
      baseUrl: draft.aiBaseUrl.trim(),
    },
    tts: {
      appId: draft.ttsAppId.trim(),
      token: draft.ttsToken.trim(),
      voiceType: draft.ttsVoiceType.trim(),
      cluster: draft.ttsCluster.trim(),
      endpoint: draft.ttsEndpoint.trim(),
    },
    proactive: {
      quietHours: {
        enabled: draft.quietHoursEnabled,
        startHour: parseHourDraft(draft.quietHoursStart, 22),
        endHour: parseHourDraft(draft.quietHoursEnd, 7),
      },
    },
    persona: {
      name: draft.heroineName.trim(),
      profile: draft.heroineProfile.trim(),
      speakingStyle: draft.heroineSpeakingStyle.trim(),
    },
    live2d: {
      modelUrl: draft.live2dModelUrl.trim(),
      cubismCoreUrl: draft.live2dCubismCoreUrl.trim(),
    },
  }
}

function parseHourDraft(value: string, fallback: number): number {
  const parsed = Number.parseInt(value.trim(), 10)
  if (!Number.isInteger(parsed)) {
    return fallback
  }
  return Math.min(23, Math.max(0, parsed))
}
