import type { MemoryLabActionResult } from './labRuntime'

export const defaultMemoryLabSessionId = 'memory-lab-default'

const sharedRunStoragePrefix = 'galpet.memoryLab.sharedRuns.v1'
const maxStoredRuns = 80

export type MemoryLabRunSource = 'memory-lab' | 'companion-lab'

export type SharedMemoryLabRunRecord = {
  id: string
  sessionId: string
  source: MemoryLabRunSource
  action: MemoryLabActionResult['action']
  status: MemoryLabActionResult['status']
  createdAt: string
  durationMs: number
  summary: string
  result: MemoryLabActionResult
}

export function recordSharedMemoryLabRun(input: {
  sessionId?: string
  source: MemoryLabRunSource
  result: MemoryLabActionResult
}): SharedMemoryLabRunRecord | undefined {
  if (typeof localStorage === 'undefined') {
    return undefined
  }
  const sessionId = input.sessionId ?? defaultMemoryLabSessionId
  const record: SharedMemoryLabRunRecord = {
    id: buildRunRecordId(input.result),
    sessionId,
    source: input.source,
    action: input.result.action,
    status: input.result.status,
    createdAt: new Date().toISOString(),
    durationMs: input.result.trace.steps.reduce((total, step) => total + step.durationMs, 0),
    summary: summarizeResult(input.result),
    result: input.result,
  }
  const records = [record, ...loadSharedMemoryLabRuns(sessionId).filter((item) => item.id !== record.id)]
    .slice(0, maxStoredRuns)
  localStorage.setItem(getSharedRunStorageKey(sessionId), JSON.stringify(records))
  return record
}

export function loadSharedMemoryLabRuns(sessionId: string = defaultMemoryLabSessionId): SharedMemoryLabRunRecord[] {
  if (typeof localStorage === 'undefined') {
    return []
  }
  try {
    const raw = localStorage.getItem(getSharedRunStorageKey(sessionId))
    if (!raw) {
      return []
    }
    const parsed = JSON.parse(raw) as SharedMemoryLabRunRecord[]
    return Array.isArray(parsed) ? parsed.filter(isSharedRunRecord) : []
  } catch {
    return []
  }
}

function getSharedRunStorageKey(sessionId: string): string {
  return `${sharedRunStoragePrefix}.${sessionId}`
}

function buildRunRecordId(result: MemoryLabActionResult): string {
  return result.trace.steps[0]?.id ?? `${result.action}_${Date.now()}_${Math.random().toString(36).slice(2)}`
}

function summarizeResult(result: MemoryLabActionResult): string {
  if (result.error) {
    return result.error
  }
  if (result.reply?.text) {
    return result.reply.text
  }
  if (result.session?.openingMessages[0]?.text) {
    return result.session.openingMessages[0].text
  }
  if (result.proactiveResult?.reason) {
    return result.proactiveResult.reason
  }
  if (result.touchLog) {
    return `触摸${formatTouchHotspot(result.touchLog.hotspotId)}：${result.touchLog.outcome}`
  }
  if (result.touchDeck) {
    return `已预制 ${result.touchDeck.hotspots.length} 个触摸点`
  }
  return result.trace.steps[0]?.detail ?? result.action
}

function formatTouchHotspot(hotspotId: string): string {
  const labels: Record<string, string> = {
    head: '头部',
    face: '脸颊',
    hand: '手边',
    cup: '杯子',
    body: '身体',
  }
  return labels[hotspotId] ?? hotspotId
}

function isSharedRunRecord(value: SharedMemoryLabRunRecord): value is SharedMemoryLabRunRecord {
  return Boolean(
    value &&
    typeof value.id === 'string' &&
    typeof value.sessionId === 'string' &&
    typeof value.source === 'string' &&
    typeof value.action === 'string' &&
    typeof value.status === 'string' &&
    value.result,
  )
}
