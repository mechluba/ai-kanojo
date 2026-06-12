import type { AIReplyOutput, MemoryExtractionOutput } from '../ai/schemas'
import { createId } from '../domain/ids'
import type { Memory, Message } from '../domain/types'

export class MemoryExtractor {
  fromReplyHints(reply: AIReplyOutput, sourceMessage: Message, now: string): Memory[] {
    return uniqueNonEmptySummaries(reply.memoryCandidateHints).map((summary) => ({
      id: createId('mem'),
      kind: 'fact',
      summary,
      evidenceMessageIds: [sourceMessage.id],
      confidence: 0.7,
      createdAt: now,
    }))
  }

  fromExtraction(output: MemoryExtractionOutput, evidenceMessages: Message[], now: string): Memory[] {
    const evidenceMessageIds = evidenceMessages.map((message) => message.id)
    const evidenceText = evidenceMessages.map((message) => message.text).join('\n')
    const seen = new Set<string>()
    const memories: Memory[] = []
    for (const candidate of output.memories) {
      const summary = candidate.summary.trim()
      if (!summary || seen.has(summary) || !isGroundedInUserEvidence(summary, evidenceText)) {
        continue
      }

      seen.add(summary)
      memories.push({
        id: createId('mem'),
        kind: candidate.kind,
        summary,
        evidenceMessageIds,
        confidence: candidate.confidence,
        createdAt: now,
      })
    }

    return memories
  }
}

function isGroundedInUserEvidence(summary: string, evidenceText: string): boolean {
  const normalizedEvidence = normalizeSearchText(evidenceText)
  const normalizedSummary = normalizeSearchText(summary)
  if (!normalizedEvidence || !normalizedSummary) {
    return false
  }

  const protectedTerms = ['明天', '今天', '面试', '考试', '航班', '飞机', '会议', '工作', '材料', '约定', '承诺', '生日', '下雨', '带伞']
  return protectedTerms.every((term) => !normalizedSummary.includes(term) || normalizedEvidence.includes(term))
}

function normalizeSearchText(value: string): string {
  return value.replace(/\s+/g, '').toLowerCase()
}

function uniqueNonEmptySummaries(hints: string[]): string[] {
  const seen = new Set<string>()
  const summaries: string[] = []
  for (const hint of hints) {
    const summary = hint.trim()
    if (!summary || seen.has(summary)) {
      continue
    }

    seen.add(summary)
    summaries.push(summary)
  }

  return summaries
}
