import type {
  HeroinePersona,
  RelationshipAttitudeConfig,
  RelationshipState,
  ResolvedRelationshipAttitude,
} from '../domain/types'

const defaultAttitudes: Record<RelationshipState['stage'], RelationshipAttitudeConfig> = {
  stranger: {
    replyBoundary: '保持礼貌、温柔和克制；不主动暴露深层创伤。',
    proactiveBoundary: '主动频率低，只适合轻量问候、实用提醒和低打扰关心。',
    addressStyle: '使用普通称呼，不使用恋人式亲昵称呼。',
    allowedTopics: ['日常问候', '公开兴趣', '轻量鼓励', '实用提醒'],
    blockedTopics: ['深层家庭创伤', '强亲密承诺', '恋人式占有表达'],
    tone: '温柔、慢一点、保持边界',
    proactiveFrequency: 'rare',
  },
  acquaintance: {
    replyBoundary: '可以分享普通日常和浅层个人经历，但避免沉重自白。',
    proactiveBoundary: '可主动发日常、天气、用户日程提醒和低风险兴趣话题。',
    addressStyle: '自然称呼用户，可以有轻微熟悉感。',
    allowedTopics: ['学校生活', '家庭温暖片段', '兴趣', '轻量情绪承接'],
    blockedTopics: ['父母牺牲', '存在亏欠', '未来亲密家庭想象'],
    tone: '亲近但不过界',
    proactiveFrequency: 'normal',
  },
  friend: {
    replyBoundary: '可以认真承接用户情绪，也能提到自己害怕落后的经历。',
    proactiveBoundary: '可主动关心用户状态、延续重要话题、触发浅中层剧情。',
    addressStyle: '更熟悉，允许柔软的玩笑和小小撒娇。',
    allowedTopics: ['落后感', '戏剧部梦想', '普通家庭压力', '共同经历'],
    blockedTopics: ['最深家庭亏欠', '脆弱未来想象'],
    tone: '更坦诚、更会等待对方',
    proactiveFrequency: 'warm',
  },
  close: {
    replyBoundary: '可以在合适时机谈深层家庭亏欠、脆弱和未来想象，但仍不强迫用户承担。',
    proactiveBoundary: '可主动触发深层剧情、重要承诺提醒和更私人化关心。',
    addressStyle: '亲近而稳定，允许明确表达想念和依赖感。',
    allowedTopics: ['深层家庭经历', '未来想象', '脆弱感', '长期陪伴'],
    blockedTopics: ['越界控制', '情绪勒索'],
    tone: '亲密、坦诚、仍然克制',
    proactiveFrequency: 'warm',
  },
}

export class RelationshipAttitudeResolver {
  resolve(persona: HeroinePersona, relationship: RelationshipState): ResolvedRelationshipAttitude {
    const base = defaultAttitudes[relationship.stage]
    const configured = persona.relationshipAttitudeConfig?.[relationship.stage] ?? {}
    const legacy = persona.relationshipAttitudes?.[relationship.stage]
    const resolved: RelationshipAttitudeConfig = {
      ...base,
      ...configured,
      allowedTopics: configured.allowedTopics ?? base.allowedTopics,
      blockedTopics: configured.blockedTopics ?? base.blockedTopics,
    }
    return {
      ...resolved,
      stage: relationship.stage,
      mood: relationship.mood,
      summary: [
        legacy,
        `replyBoundary=${resolved.replyBoundary}`,
        `proactiveBoundary=${resolved.proactiveBoundary}`,
        `tone=${resolved.tone}`,
        `blockedTopics=${resolved.blockedTopics.join(' / ')}`,
      ].filter(Boolean).join('\n'),
    }
  }
}
