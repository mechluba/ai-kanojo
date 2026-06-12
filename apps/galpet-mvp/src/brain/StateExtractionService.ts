import type { MemoryExtractionOutput } from '../ai/schemas'
import { createId } from '../domain/ids'
import type {
  Memory,
  Message,
  RelationshipSignal,
  StoryTriggerSignal,
  UserProfile,
  UserProfilePatch,
  UserScheduleItem,
} from '../domain/types'
import { MemoryExtractor } from './MemoryExtractor'

export type StateExtractionResult = {
  memories: Memory[]
  userProfilePatch?: UserProfilePatch
  userScheduleItems: UserScheduleItem[]
  relationshipSignals: RelationshipSignal[]
  storyTriggerSignals: StoryTriggerSignal[]
}

export class StateExtractionService {
  private readonly memoryExtractor = new MemoryExtractor()

  fromExtraction(output: MemoryExtractionOutput, evidenceMessages: Message[], now: string): StateExtractionResult {
    const evidenceMessageIds = evidenceMessages.map((message) => message.id)
    const evidenceText = evidenceMessages.map((message) => message.text).join('\n')
    return {
      memories: this.memoryExtractor.fromExtraction(output, evidenceMessages, now)
        .map((memory) => withExtractionOrigin(memory, evidenceMessageIds)),
      userProfilePatch: this.toUserProfilePatch(output, evidenceMessageIds, evidenceText),
      userScheduleItems: this.toUserScheduleItems(output, evidenceMessageIds, evidenceText, now),
      relationshipSignals: this.toRelationshipSignals(output, evidenceMessageIds, evidenceText, now),
      storyTriggerSignals: this.toStoryTriggerSignals(output, evidenceMessageIds, evidenceText, now),
    }
  }

  fromReplyHints(memories: Memory[], evidenceMessages: Message[]): StateExtractionResult {
    const evidenceMessageIds = evidenceMessages.map((message) => message.id)
    return {
      memories: memories.map((memory) => withExtractionOrigin(memory, evidenceMessageIds)),
      userScheduleItems: [],
      relationshipSignals: [],
      storyTriggerSignals: [],
    }
  }

  mergeUserProfile(existing: UserProfile | undefined, patch: UserProfilePatch | undefined, now: string): UserProfile | undefined {
    if (!patch) {
      return existing
    }

    return {
      id: existing?.id ?? createId('profile'),
      displayName: existing?.displayName,
      summary: patch.summary?.trim() || existing?.summary || '用户画像待完善。',
      interests: uniqueStrings([...(existing?.interests ?? []), ...(patch.interests ?? [])]),
      sensitivities: uniqueStrings([...(existing?.sensitivities ?? []), ...(patch.sensitivities ?? [])]),
      activeHours: patch.activeHours ?? existing?.activeHours,
      sleepHours: patch.sleepHours ?? existing?.sleepHours,
      preferredAddress: patch.preferredAddress || existing?.preferredAddress,
      informationPreferences: uniqueStrings([
        ...(existing?.informationPreferences ?? []),
        ...(patch.informationPreferences ?? []),
      ]),
      updatedAt: now,
      origin: patch.origin ?? existing?.origin ?? 'memory_extraction',
      originDetail: patch.originDetail ?? 'StateExtractionService userProfilePatch',
      sourceRunId: patch.sourceRunId ?? existing?.sourceRunId ?? patch.evidenceMessageIds[0],
      createdBy: existing?.createdBy ?? 'StateExtractionService.mergeUserProfile',
      updatedBy: 'StateExtractionService.mergeUserProfile',
    }
  }

  private toUserProfilePatch(
    output: MemoryExtractionOutput,
    evidenceMessageIds: string[],
    evidenceText: string,
  ): UserProfilePatch | undefined {
    const patch = output.userProfilePatch
    if (!patch || Object.keys(patch).length === 0) {
      return undefined
    }
    const summary = patch.summary?.trim()
    const interests = filterGroundedTerms(patch.interests ?? [], evidenceText)
    const sensitivities = filterGroundedTerms(patch.sensitivities ?? [], evidenceText)
    const informationPreferences = filterGroundedTerms(patch.informationPreferences ?? [], evidenceText)
    const preferredAddress = patch.preferredAddress && isTextGrounded(patch.preferredAddress, evidenceText)
      ? patch.preferredAddress
      : undefined
    const hasPatch = Boolean(
      summary ||
      interests.length ||
      sensitivities.length ||
      informationPreferences.length ||
      preferredAddress ||
      patch.activeHours ||
      patch.sleepHours
    )
    if (!hasPatch) {
      return undefined
    }

    return {
      ...(summary ? { summary } : {}),
      ...(interests.length ? { interests } : {}),
      ...(sensitivities.length ? { sensitivities } : {}),
      ...(patch.activeHours ? { activeHours: patch.activeHours } : {}),
      ...(patch.sleepHours ? { sleepHours: patch.sleepHours } : {}),
      ...(preferredAddress ? { preferredAddress } : {}),
      ...(informationPreferences.length ? { informationPreferences } : {}),
      evidenceMessageIds,
      confidence: patch.confidence ?? 0.7,
      origin: 'memory_extraction',
      originDetail: 'StateExtractionService userProfilePatch',
      sourceRunId: evidenceMessageIds[0],
      createdBy: 'StateExtractionService',
    }
  }

  private toUserScheduleItems(
    output: MemoryExtractionOutput,
    evidenceMessageIds: string[],
    evidenceText: string,
    now: string,
  ): UserScheduleItem[] {
    return (output.userScheduleItems ?? [])
      .filter((item) => item.confidence >= 0.55)
      .filter((item) => isScheduleGrounded(item.title, item.summary, evidenceText))
      .map((item) => ({
        id: createId('schedule'),
        title: item.title.trim(),
        summary: item.summary.trim(),
        timeWindow: item.timeWindow,
        kind: item.kind,
        importance: clamp01(item.importance),
        interruptionRisk: clamp01(item.interruptionRisk),
        status: Date.parse(item.timeWindow.end) <= Date.parse(now) ? 'done' : 'planned',
        memoryAnchors: uniqueStrings([...item.memoryAnchors, ...evidenceMessageIds]),
        origin: 'memory_extraction' as const,
        originDetail: 'StateExtractionService userScheduleItems',
        sourceRunId: evidenceMessageIds[0],
        createdBy: 'StateExtractionService',
      }))
  }

  private toRelationshipSignals(
    output: MemoryExtractionOutput,
    evidenceMessageIds: string[],
    evidenceText: string,
    now: string,
  ): RelationshipSignal[] {
    return (output.relationshipSignals ?? [])
      .filter((signal) => signal.confidence >= 0.45)
      .filter((signal) => isTextGrounded(signal.summary, evidenceText))
      .map((signal) => ({
        id: createId('rel_signal'),
        kind: signal.kind,
        summary: signal.summary,
        ...(signal.delta !== undefined ? { delta: signal.delta } : {}),
        ...(signal.mood ? { mood: signal.mood } : {}),
        evidenceMessageIds,
        confidence: signal.confidence,
        createdAt: now,
        origin: 'memory_extraction' as const,
        originDetail: 'StateExtractionService relationshipSignals',
        sourceRunId: evidenceMessageIds[0],
        createdBy: 'StateExtractionService',
      }))
  }

  private toStoryTriggerSignals(
    output: MemoryExtractionOutput,
    evidenceMessageIds: string[],
    evidenceText: string,
    now: string,
  ): StoryTriggerSignal[] {
    return (output.storyTriggerSignals ?? [])
      .filter((signal) => signal.confidence >= 0.45)
      .filter((signal) => isTextGrounded(signal.summary, evidenceText) || signal.triggerTags.some((tag) => isTextGrounded(tag, evidenceText)))
      .map((signal) => ({
        id: createId('story_signal'),
        ...(signal.storyArcId ? { storyArcId: signal.storyArcId } : {}),
        triggerTags: uniqueStrings(signal.triggerTags),
        summary: signal.summary,
        evidenceMessageIds,
        confidence: signal.confidence,
        createdAt: now,
        origin: 'memory_extraction' as const,
        originDetail: 'StateExtractionService storyTriggerSignals',
        sourceRunId: evidenceMessageIds[0],
        createdBy: 'StateExtractionService',
      }))
  }
}

function withExtractionOrigin(memory: Memory, evidenceMessageIds: string[]): Memory {
  return {
    ...memory,
    origin: memory.origin ?? 'memory_extraction',
    originDetail: memory.originDetail ?? 'StateExtractionService memories',
    sourceRunId: memory.sourceRunId ?? evidenceMessageIds[0],
    createdBy: memory.createdBy ?? 'StateExtractionService',
  }
}

function isScheduleGrounded(title: string, summary: string, evidenceText: string): boolean {
  const haystack = normalizeSearchText(evidenceText)
  const combined = normalizeSearchText(`${title}${summary}`)
  const protectedTerms = ['明天', '今天', '面试', '考试', '航班', '飞机', '会议', '工作', '约定', '承诺', '生日']
  return protectedTerms.some((term) => combined.includes(term) && haystack.includes(term))
}

function filterGroundedTerms(values: string[], evidenceText: string): string[] {
  return uniqueStrings(values.filter((value) => isTextGrounded(value, evidenceText)))
}

function isTextGrounded(value: string, evidenceText: string): boolean {
  const normalizedValue = normalizeSearchText(value)
  const normalizedEvidence = normalizeSearchText(evidenceText)
  if (!normalizedValue || !normalizedEvidence) {
    return false
  }
  return normalizedEvidence.includes(normalizedValue) ||
    normalizedValue.split(/[，。,.、\s]+/).filter((part) => part.length >= 2).some((part) => normalizedEvidence.includes(part)) ||
    hasGroundedPhraseOverlap(normalizedValue, normalizedEvidence) ||
    hasGroundedKeywordOverlap(normalizedValue, normalizedEvidence)
}

function normalizeSearchText(value: string): string {
  return value.replace(/\s+/g, '').toLowerCase()
}

function hasGroundedKeywordOverlap(normalizedValue: string, normalizedEvidence: string): boolean {
  if (normalizedValue.length > 4) {
    return false
  }
  const stopChars = new Set(['我', '你', '他', '她', '它', '的', '了', '是', '被', '别', '不', '很', '有'])
  return [...normalizedValue].some((char) => !stopChars.has(char) && normalizedEvidence.includes(char))
}

function hasGroundedPhraseOverlap(normalizedValue: string, normalizedEvidence: string): boolean {
  const stopPhrases = new Set(['用户', '愿意', '告诉', '安排', '感觉', '觉得', '事情'])
  for (let index = 0; index < normalizedValue.length - 1; index += 1) {
    const phrase = normalizedValue.slice(index, index + 2)
    if (!stopPhrases.has(phrase) && normalizedEvidence.includes(phrase)) {
      return true
    }
  }
  return false
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))]
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number(value.toFixed(3))))
}
