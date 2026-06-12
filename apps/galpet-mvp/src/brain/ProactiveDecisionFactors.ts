import type { DecisionFactor, DecisionFactorInput, DecisionFactorResult } from '../domain/types'

export const defaultProactiveDecisionFactors: DecisionFactor[] = [
  {
    id: 'heroine_life_state',
    label: '角色生活状态',
    evaluate(input) {
      const state = input.heroineLifeState
      if (!state) {
        return makeFactor({
          factorId: 'heroine_life_state',
          label: '角色生活状态',
          scoreDelta: 0,
          blocked: false,
          reason: 'no heroine life state available',
          contextIds: input.event.memoryAnchors,
        })
      }
      const practicalSource = hasAnyTag(input.event, ['source:user_schedule', 'source:promise', 'source:weather'])
      const suppressionActive = state.suppressedUntil
        ? Date.parse(input.now) < Date.parse(state.suppressedUntil)
        : false
      if (suppressionActive) {
        const strongContactDesire = input.event.contactDesire >= 0.82
        return makeFactor({
          factorId: 'heroine_life_state',
          label: '角色生活状态',
          scoreDelta: practicalSource || strongContactDesire ? -0.18 : -0.72,
          blocked: !practicalSource && !strongContactDesire,
          reason: practicalSource
            ? 'heroine is still in a post-ignore quiet window, but practical reminder may continue'
            : strongContactDesire
              ? 'heroine is still in a post-ignore quiet window, so this candidate is heavily penalized but still auditable'
            : 'heroine is still in a post-ignore quiet window, so proactive contact should wait',
          contextIds: [state.id, ...state.contextIds, ...input.event.memoryAnchors],
        })
      }
      const quietOrLow = state.availability === 'quiet' || state.energy === 'low' || state.bodyState === 'fragile' || state.bodyState === 'tired'
      const candidateIsAvailableLifeMoment = input.event.availability === 'available'
      const desireDelta = typeof state.proactiveDesire === 'number'
        ? Math.max(-0.12, Math.min(0, state.proactiveDesire - 0.45))
        : 0
      return makeFactor({
        factorId: 'heroine_life_state',
        label: '角色生活状态',
        scoreDelta: quietOrLow
          ? candidateIsAvailableLifeMoment ? -0.08 : -0.5
          : state.availability === 'available' ? 0.06 + desireDelta : -0.18,
        blocked: quietOrLow && !practicalSource && !candidateIsAvailableLifeMoment,
        reason: quietOrLow
          ? practicalSource
            ? 'heroine is quiet or physically low, but practical reminder may still be useful'
            : candidateIsAvailableLifeMoment
              ? 'heroine is quiet now, but the candidate event itself is an available life moment'
              : 'heroine is quiet or physically low, so non-urgent proactive contact should wait'
          : state.availability === 'available'
            ? 'heroine life state says she is available'
            : 'heroine life state says she is busy',
        contextIds: [state.id, ...state.contextIds, ...input.event.memoryAnchors],
      })
    },
  },
  {
    id: 'user_active_hours',
    label: '用户活跃时段',
    evaluate(input) {
      const activeHours = input.userProfile?.activeHours
      if (!activeHours) {
        return makeFactor({
          factorId: 'user_active_hours',
          label: '用户活跃时段',
          scoreDelta: 0,
          blocked: false,
          reason: 'no active hours profile available',
          contextIds: input.userProfile ? [input.userProfile.id] : [],
        })
      }
      const active = isHourInWindow(new Date(input.now).getHours(), activeHours.startHour, activeHours.endHour)
      const urgent = hasAnyTag(input.event, ['source:user_schedule', 'source:promise', 'source:weather']) ||
        input.event.contactDesire >= 0.82
      return makeFactor({
        factorId: 'user_active_hours',
        label: '用户活跃时段',
        scoreDelta: active ? 0.04 : -0.22,
        blocked: !active && !urgent,
        reason: active
          ? 'current time is within the user active hours profile'
          : urgent
            ? 'outside active hours, but source is urgent enough to keep evaluating'
            : 'outside user active hours and candidate is not urgent',
        contextIds: input.userProfile ? [input.userProfile.id, ...input.event.memoryAnchors] : input.event.memoryAnchors,
      })
    },
  },
  {
    id: 'relationship_proactive_frequency',
    label: '关系主动频率',
    evaluate(input) {
      const scoreDeltaByStage = {
        stranger: -0.18,
        acquaintance: -0.04,
        friend: 0.04,
        close: 0.08,
      } as const
      const privateSource = hasAnyTag(input.event, ['source:story_arc', 'source:recent_chat'])
      const practicalSource = hasAnyTag(input.event, ['source:user_schedule', 'source:promise', 'source:weather'])
      const blocked = input.relationship.stage === 'stranger' && privateSource && !practicalSource
      return makeFactor({
        factorId: 'relationship_proactive_frequency',
        label: '关系主动频率',
        scoreDelta: scoreDeltaByStage[input.relationship.stage],
        blocked,
        reason: blocked
          ? 'relationship stage is stranger, so private proactive contact is too intrusive'
          : `relationship stage ${input.relationship.stage} adjusts proactive frequency`,
        contextIds: input.event.memoryAnchors,
      })
    },
  },
  {
    id: 'story_repeat_policy',
    label: '剧情重复',
    evaluate(input) {
      const storySource = hasAnyTag(input.event, ['source:story_arc'])
      const repeated = storySource && hasAnyTag(input.event, ['story:discussed', 'repeat:blocked', 'repeat:once-discussed'])
      return makeFactor({
        factorId: 'story_repeat_policy',
        label: '剧情重复',
        scoreDelta: repeated ? -1 : 0,
        blocked: repeated,
        reason: repeated
          ? 'story candidate is marked as already discussed'
          : storySource
            ? 'story candidate is not marked as repeated'
            : 'candidate is not a story arc',
        contextIds: input.event.memoryAnchors,
      })
    },
  },
]

function makeFactor(input: DecisionFactorResult): DecisionFactorResult {
  return input
}

function hasAnyTag(input: DecisionFactorInput['event'], tags: string[]): boolean {
  const eventTags = new Set(input.tags.map((tag) => tag.toLowerCase()))
  return tags.some((tag) => eventTags.has(tag.toLowerCase()))
}

function isHourInWindow(hour: number, startHour: number, endHour: number): boolean {
  if (startHour === endHour) {
    return true
  }
  if (startHour < endHour) {
    return hour >= startHour && hour < endHour
  }
  return hour >= startHour || hour < endHour
}
