export const ttsChatDemoApiPrefix = '/__tts_chat_demo'
export const ttsChatDemoUpstreamApiPrefix = '/__tts_chat_demo_upstream'
export const memoryLabTTSApiPrefix = '/__memory_lab_tts'

export type ChatRole = 'user' | 'assistant'

export type ChatMessage = {
  role: ChatRole
  content: string
}

export type VoiceOption = {
  id: string
  label: string
  description?: string
}

export type TTSStyleId =
  | 'neutral'
  | 'soft'
  | 'tired'
  | 'teasing'
  | 'annoyed'
  | 'surprised'
  | 'shy'
  | 'bedside'

export type TTSStyle = {
  id: TTSStyleId
  label: string
  description: string
  minimaxEmotion: 'neutral' | 'happy' | 'sad' | 'angry' | 'fearful' | 'disgusted' | 'surprised'
  speed: number
  recommendedTags: string[]
  rewriteInstruction: string
}

export type TTSChatDemoConfig = {
  voices: VoiceOption[]
  styles: TTSStyle[]
  defaults: {
    voiceId: string
    styleId: TTSStyleId
  }
  configured: {
    deepseek: boolean
    minimax: boolean
  }
  model: {
    deepseek: string
    minimax: string
  }
}

export type TTSChatDemoRequest = {
  messages: ChatMessage[]
  voiceId: string
  styleId: TTSStyleId
}

export type MemoryLabTTSConfig = {
  minimaxApiKey: string
  voiceId: string
  voiceLabel?: string
  baseUrl?: string
  model?: string
}

export type MemoryLabTTSRequest = TTSChatDemoRequest & {
  voiceConfig: MemoryLabTTSConfig
}

export type MemoryLabVoiceListRequest = {
  voiceConfig: Pick<MemoryLabTTSConfig, 'minimaxApiKey' | 'baseUrl'>
  voiceType?: 'system' | 'voice_cloning' | 'voice_generation' | 'all'
}

export type MemoryLabVoiceListItem = VoiceOption & {
  category: 'system_voice' | 'voice_cloning' | 'voice_generation' | 'music_generation'
  createdTime?: string
}

export type MemoryLabVoiceListResponse = {
  voices: MemoryLabVoiceListItem[]
  counts: {
    systemVoice: number
    voiceCloning: number
    voiceGeneration: number
    musicGeneration: number
  }
}

export type TTSChatDemoResponse = {
  assistantText: string
  spokenText: string
  style: TTSStyle
  voice: VoiceOption
  audio: {
    mimeType: string
    base64: string
    durationMs?: number
  }
  timings: {
    aiMs: number
    ttsMs: number
    totalMs: number
  }
}

export const allowedInterjectionTags = [
  '(laughs)',
  '(chuckle)',
  '(coughs)',
  '(clear-throat)',
  '(groans)',
  '(breath)',
  '(pant)',
  '(inhale)',
  '(exhale)',
  '(gasps)',
  '(sniffs)',
  '(sighs)',
  '(snorts)',
  '(burps)',
  '(lip-smacking)',
  '(humming)',
  '(hissing)',
  '(emm)',
  '(sneezes)',
] as const

export const ttsChatDemoStyles: TTSStyle[] = [
  {
    id: 'neutral',
    label: '普通说明',
    description: '清楚、自然，不额外表演。',
    minimaxEmotion: 'neutral',
    speed: 0.9,
    recommendedTags: [],
    rewriteInstruction: '保持自然口语，不要用夸张语气，不强行加入声学标签。',
  },
  {
    id: 'soft',
    label: '温柔安抚',
    description: '轻、近、慢半拍，适合陪伴回复。',
    minimaxEmotion: 'neutral',
    speed: 0.84,
    recommendedTags: ['(breath)', '(emm)', '(sighs)'],
    rewriteInstruction: '把回复改成温柔陪伴语气，句子短一点，允许少量停顿和轻声语气词。',
  },
  {
    id: 'tired',
    label: '疲惫摆烂',
    description: '有点累、有点放下执念，但不是拖沓朗读。',
    minimaxEmotion: 'sad',
    speed: 0.92,
    recommendedTags: ['(sighs)', '(emm)'],
    rewriteInstruction: '把回复改成疲惫但仍然清楚的吐槽，保留核心观点，句式像“算了/说到底/其实也就这样”。',
  },
  {
    id: 'teasing',
    label: '轻笑嘲讽',
    description: '带笑的吐槽，适合观点锐一点的回复。',
    minimaxEmotion: 'happy',
    speed: 0.93,
    recommendedTags: ['(chuckle)', '(laughs)'],
    rewriteInstruction: '把回复改成轻笑、嘲讽但不失控的吐槽，重点放在反差和讽刺感。',
  },
  {
    id: 'annoyed',
    label: '不耐烦吐槽',
    description: '短促、直接，带一点上头。',
    minimaxEmotion: 'angry',
    speed: 1,
    recommendedTags: ['(sighs)'],
    rewriteInstruction: '把回复改成更短、更直接的不耐烦吐槽，少解释，多下判断。',
  },
  {
    id: 'surprised',
    label: '惊讶吐槽',
    description: '先惊讶，再把槽点说出来。',
    minimaxEmotion: 'surprised',
    speed: 0.96,
    recommendedTags: ['(gasps)'],
    rewriteInstruction: '把回复改成先惊讶再吐槽的语气，可以用反问，但不要太长。',
  },
  {
    id: 'shy',
    label: '犹豫害羞',
    description: '不太确定、稍微含糊，适合软一点的角色感。',
    minimaxEmotion: 'fearful',
    speed: 0.86,
    recommendedTags: ['(breath)', '(emm)'],
    rewriteInstruction: '把回复改成有点犹豫、害羞、软一点的说法，避免强攻击性。',
  },
  {
    id: 'bedside',
    label: '近耳低声',
    description: '短句、低声、贴近，但仍然是普通可播回复。',
    minimaxEmotion: 'neutral',
    speed: 0.78,
    recommendedTags: ['(breath)', '(emm)', '(sighs)', '(inhale)', '(exhale)'],
    rewriteInstruction: '把回复改成很近、很轻的短句，减少长解释，允许轻微气口和停顿。',
  },
]

export function getTTSStyle(styleId: string): TTSStyle {
  return ttsChatDemoStyles.find((style) => style.id === styleId) ?? ttsChatDemoStyles[0]
}

export function buildTTSRewriteSystemPrompt(style: TTSStyle): string {
  return [
    '你是 GalPet 的中文角色聊天与 TTS 表演改写器。',
    '你需要先正常回复用户，再把这句回复改写成适合 MiniMax TTS 朗读的 spokenText。',
    '',
    '输出必须是 JSON 对象，不要 Markdown，不要代码块：',
    '{"assistantText":"给用户看的自然回复","spokenText":"给 TTS 读的版本"}',
    '',
    '规则：',
    '- assistantText 要像真实聊天回复，不要客服腔。',
    '- spokenText 必须保留 assistantText 的核心意思，但可以为了情绪重写句式、语气词、停顿。',
    '- spokenText 可以使用 MiniMax interjection tags，但最多 2 个，且只能从允许列表选择。',
    '- 不要解释标签，不要把标签翻译成中文。',
    '- 避免长段朗读，把 spokenText 写成更适合口播的短句。',
    '- 不要输出色情露骨内容；亲密或低声风格也保持非露骨。',
    '',
    `当前情绪：${style.label}`,
    `改写要求：${style.rewriteInstruction}`,
    `推荐 tags：${style.recommendedTags.length > 0 ? style.recommendedTags.join(' ') : '无'}`,
    `允许 tags：${allowedInterjectionTags.join(' ')}`,
  ].join('\n')
}

export function normalizeSpokenText(text: string): string {
  const allowed = new Set<string>(allowedInterjectionTags)
  return text.replace(/\([a-z-]+\)/gi, (tag) => (allowed.has(tag) ? tag : ''))
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
