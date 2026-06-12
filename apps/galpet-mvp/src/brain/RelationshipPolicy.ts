import type { AIReplyOutput } from '../ai/schemas'
import type { RelationshipSignal, RelationshipState } from '../domain/types'

export class RelationshipPolicy {
  applySuggestedDelta(state: RelationshipState, suggestion: AIReplyOutput['relationshipDeltaSuggestion']): RelationshipState {
    const affection = clampMetric(state.affection + clampDelta(suggestion.affection ?? 0, 4))
    const trust = clampMetric(state.trust + clampDelta(suggestion.trust ?? 0, 3))
    const familiarity = clampMetric(state.familiarity + clampDelta(suggestion.familiarity ?? 0, 3))

    return {
      ...state,
      affection,
      trust,
      familiarity,
      mood: suggestion.mood ?? state.mood,
      stage: deriveStage({ affection, trust, familiarity }),
    }
  }

  applySignals(state: RelationshipState, signals: RelationshipSignal[]): RelationshipState {
    if (signals.length === 0) {
      return state
    }

    const affectionDelta = sumSignalDelta(signals, 'affection')
    const trustDelta = sumSignalDelta(signals, 'trust')
    const familiarityDelta = sumSignalDelta(signals, 'familiarity')
    const mood = [...signals].reverse().find((signal) => signal.kind === 'mood' && signal.mood)?.mood
    const affection = clampMetric(state.affection + affectionDelta)
    const trust = clampMetric(state.trust + trustDelta)
    const familiarity = clampMetric(state.familiarity + familiarityDelta)
    return {
      ...state,
      affection,
      trust,
      familiarity,
      mood: mood ?? state.mood,
      stage: deriveStage({ affection, trust, familiarity }),
    }
  }
}

function sumSignalDelta(signals: RelationshipSignal[], kind: RelationshipSignal['kind']): number {
  return signals
    .filter((signal) => signal.kind === kind)
    .reduce((total, signal) => total + clampDelta((signal.delta ?? 0) * signal.confidence, 4), 0)
}

function clampDelta(value: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, value))
}

function clampMetric(value: number): number {
  return Math.max(0, Math.min(100, value))
}

function deriveStage(input: Pick<RelationshipState, 'affection' | 'trust' | 'familiarity'>): RelationshipState['stage'] {
  if (input.affection >= 80 && input.trust >= 75 && input.familiarity >= 65) {
    return 'close'
  }

  if (input.affection >= 60 && input.trust >= 55 && input.familiarity >= 40) {
    return 'friend'
  }

  if (input.affection >= 35 || input.trust >= 35 || input.familiarity >= 15) {
    return 'acquaintance'
  }

  return 'stranger'
}
