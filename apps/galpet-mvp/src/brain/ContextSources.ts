import type { ContextLayerTrace, ReplyLayerTrace } from './ContextBuilder'
import type { ContextSource, ContextSourceResult } from '../domain/types'

export const defaultReplyContextSources: ContextSource[] = [
  { id: 'character_core', label: '角色核心卡' },
  { id: 'character_preferences', label: '角色兴趣/喜欢/雷点' },
  { id: 'relationship_attitude', label: '关系阶段态度' },
  { id: 'story_state', label: '剧情状态' },
  { id: 'user_profile', label: '用户画像' },
  { id: 'environment', label: '环境事件' },
  { id: 'user_schedule', label: '用户日程' },
  { id: 'user_memory', label: '用户记忆' },
  { id: 'character_biography', label: '角色传记' },
  { id: 'character_lore', label: '角色补充经历' },
  { id: 'her_day', label: '她的日程' },
  { id: 'recent_messages', label: '最近对话' },
]

export function toContextSourceResults(trace: ReplyLayerTrace): ContextSourceResult[] {
  return trace.contextLayers.map(toContextSourceResult)
}

function toContextSourceResult(layer: ContextLayerTrace): ContextSourceResult {
  return {
    sourceId: layer.sourceId,
    label: layer.label,
    reason: layer.reason,
    priority: layer.priority,
    tokenBudget: layer.tokenBudget,
    includedInPrompt: layer.includedInPrompt,
    dataOrigin: layer.dataOrigin as ContextSourceResult['dataOrigin'],
    items: layer.items,
  }
}
