import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const requiredCoverageIds = [
  'ai_structured_reply',
  'localbrain_chat_reply',
  'ai_day_planning',
  'event_backed_proactive_teaser',
  'proactive_session_open',
  'proactive_session_continue',
  'tts_synthesis',
  'audio_cache',
  'visemes',
  'playback_interface',
  'live2d_idle_fallback',
  'live2d_real_renderer',
]
const requiredCoverageIdSet = new Set(requiredCoverageIds)
const aiCoverageIds = new Set([
  'ai_structured_reply',
  'localbrain_chat_reply',
  'ai_day_planning',
  'event_backed_proactive_teaser',
  'proactive_session_open',
  'proactive_session_continue',
])
const ttsCoverageIds = new Set([
  'tts_synthesis',
  'audio_cache',
  'visemes',
  'playback_interface',
  'live2d_idle_fallback',
])
const live2dCoverageIds = new Set([
  'live2d_real_renderer',
])
const expectedAIProviders = new Set(['deepseek', 'ark', 'custom'])
const expectedAIRunLabelByProvider = {
  deepseek: 'DeepSeek',
  ark: 'Ark AI',
  custom: 'Custom AI',
}
const expectedTTSProvider = 'volcengine-http'
const expectedLive2DRenderer = 'pixi-live2d-display/cubism4'
const expectedCoverageEvidenceById = {
  ai_structured_reply: {
    testFile: 'tests/integration/deepseekSmoke.test.ts',
    testName: 'runs one real structured reply call',
  },
  localbrain_chat_reply: {
    testFile: 'tests/integration/deepseekSmoke.test.ts',
    testName: 'runs a real action-decision-backed LocalBrain user-message reply flow',
  },
  ai_day_planning: {
    testFile: 'tests/integration/deepseekSmoke.test.ts',
    testName: 'runs a real LocalBrain day-planning and proactive-candidate flow',
  },
  event_backed_proactive_teaser: {
    testFile: 'tests/integration/deepseekSmoke.test.ts',
    testName: 'runs a real event-backed proactive tick, session opening, and continuation flow',
  },
  proactive_session_open: {
    testFile: 'tests/integration/deepseekSmoke.test.ts',
    testName: 'runs a real event-backed proactive tick, session opening, and continuation flow',
  },
  proactive_session_continue: {
    testFile: 'tests/integration/deepseekSmoke.test.ts',
    testName: 'runs a real event-backed proactive tick, session opening, and continuation flow',
  },
  tts_synthesis: {
    testFile: 'tests/integration/ttsSmoke.test.ts',
    testName: 'runs one real text-to-speech synthesis call',
  },
  audio_cache: {
    testFile: 'tests/integration/ttsSmoke.test.ts',
    testName: 'runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback',
  },
  visemes: {
    testFile: 'tests/integration/ttsSmoke.test.ts',
    testName: 'runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback',
  },
  playback_interface: {
    testFile: 'tests/integration/ttsSmoke.test.ts',
    testName: 'runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback',
  },
  live2d_idle_fallback: {
    testFile: 'tests/integration/ttsSmoke.test.ts',
    testName: 'runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback',
  },
  live2d_real_renderer: {
    testFile: 'tests/integration/live2dSmoke.test.ts',
    testName: 'renders visible pixels and executes a message-bound presentation plan through the real Pixi Live2D renderer',
  },
}

const forbiddenReportKeys = new Set([
  'env',
  'apiKey',
  'token',
  'appId',
  'voiceType',
])
const forbiddenNormalizedReportKeys = new Set([
  'env',
  'apikey',
  'token',
  'appid',
  'voicetype',
  'aiprovider',
  'aimodel',
  'aibaseurl',
  'deepseekapikey',
  'deepseekmodel',
  'deepseekbaseurl',
  'arkapikey',
  'arkmodel',
  'arkbaseurl',
  'volcenginettsappid',
  'volcenginettstoken',
  'volcenginettsvoicetype',
  'volcenginettscluster',
  'volcenginettsendpoint',
  'live2dmodelurl',
  'live2dcubismcoreurl',
  'live2dasseturl',
  'galpetlive2dmodelurl',
  'galpetlive2dcubismcoreurl',
  'vitegalpetlive2dmodelurl',
  'vitegalpetlive2dcubismcoreurl',
  'cubismcoreurl',
  'model3url',
])
const forbiddenRawPayloadKeys = new Set([
  'stdout',
  'stderr',
  'output',
  'rawoutput',
  'log',
  'logs',
  'request',
  'response',
  'rawrequest',
  'rawresponse',
  'requestbody',
  'responsebody',
  'requestheaders',
  'responseheaders',
  'headers',
])

const secretShapePatterns = [
  /\bsk-[A-Za-z0-9]{20,}\b/,
  /\bark-[A-Za-z0-9-]{20,}\b/,
  /\b(?:VITE_)?VOLCENGINE_TTS_[A-Z_]+=[^ \t\n\r]{12,}\b/,
]
const live2dAssetUrlPatterns = [
  /\bhttps?:\/\/[^\s"'<>]*model3\.json(?:[?#][^\s"'<>]*)?/i,
  /\bhttps?:\/\/[^\s"'<>]*(?:live2dcubismcore|cubismcore)[^\s"'<>]*\.js(?:[?#][^\s"'<>]*)?/i,
]

export function verifyRealSmokeReport(report) {
  const errors = []
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    return { ok: false, errors: ['Report must be a JSON object'] }
  }

  if (report.schemaVersion !== 1) {
    errors.push(`Report schemaVersion is ${String(report.schemaVersion)}; expected 1`)
  }
  if (report.status !== 'passed') {
    errors.push(`Report status is ${String(report.status)}; expected passed`)
  }
  validateTimeline('Report', report, errors)

  for (const run of Array.isArray(report.runs) ? report.runs : []) {
    if (run?.status !== 'passed') {
      errors.push(`Run ${String(run?.label ?? 'unknown')} status is ${String(run?.status)}; expected passed`)
    }
    validateRunExecutionEvidence(run, errors)
  }
  validateCompletion(report.completion, errors)

  const coverageItems = Array.isArray(report.coverageItems) ? report.coverageItems : []
  validateReportInventory(report, Array.isArray(report.runs) ? report.runs : [], coverageItems, errors)
  const coverageById = new Map(coverageItems.map((item) => [item?.id, item]))
  for (const id of requiredCoverageIds) {
    const item = coverageById.get(id)
    if (!item) {
      errors.push(`Missing required coverage item: ${id}`)
      continue
    }
    if (item.status !== 'passed') {
      errors.push(`Coverage item ${id} status is ${String(item.status)}; expected passed`)
    }
    const expectedRunLabel = getExpectedCoverageRunLabel(id, report.runtimeSummary)
    if (expectedRunLabel && item.runLabel !== expectedRunLabel) {
      errors.push(`Coverage item ${id} runLabel is ${String(item.runLabel)}; expected ${expectedRunLabel}`)
    }
    validateCoverageEvidence(id, item, errors)
  }

  validateRuntimeSummary(report.runtimeSummary, errors)
  validateRequiredRuns(report.runs, report.runtimeSummary, errors)
  validateRequiredRunCommands(report.runs, report.runtimeSummary, errors)
  validateRunWindows(report, report.runs, errors)

  errors.push(...findSmokeReportSafetyErrors(report))

  return { ok: errors.length === 0, errors }
}

export function findSmokeReportSafetyErrors(report) {
  const errors = []
  if (containsForbiddenKey(report, forbiddenReportKeys)) {
    errors.push('Report must not contain env fields')
  }
  if (containsForbiddenNormalizedKey(report, forbiddenNormalizedReportKeys)) {
    errors.push('Report must not contain provider credential or config keys')
  }
  if (containsForbiddenNormalizedKey(report, forbiddenRawPayloadKeys)) {
    errors.push('Report must not contain raw process or provider payload fields')
  }
  if (containsSecretShapedValue(report)) {
    errors.push('Report contains a secret-shaped value')
  }
  if (containsLive2DAssetUrl(report)) {
    errors.push('Report contains a Live2D asset URL')
  }
  return errors
}

export async function verifyRealSmokeReportFile(reportPath = getDefaultReportPath()) {
  const text = await readFile(reportPath, 'utf8')
  return verifyRealSmokeReport(JSON.parse(text))
}

function containsForbiddenKey(value, forbiddenKeys) {
  if (!value || typeof value !== 'object') {
    return false
  }
  if (Array.isArray(value)) {
    return value.some((item) => containsForbiddenKey(item, forbiddenKeys))
  }
  return Object.entries(value).some(([key, nestedValue]) => (
    forbiddenKeys.has(key) || containsForbiddenKey(nestedValue, forbiddenKeys)
  ))
}

function containsForbiddenNormalizedKey(value, forbiddenKeys) {
  if (!value || typeof value !== 'object') {
    return false
  }
  if (Array.isArray(value)) {
    return value.some((item) => containsForbiddenNormalizedKey(item, forbiddenKeys))
  }
  return Object.entries(value).some(([key, nestedValue]) => (
    forbiddenKeys.has(normalizeReportKey(key)) || containsForbiddenNormalizedKey(nestedValue, forbiddenKeys)
  ))
}

function normalizeReportKey(key) {
  return String(key).toLowerCase().replace(/[^a-z0-9]/g, '')
}

function validateReportInventory(report, runs, coverageItems, errors) {
  const completedRunCount = runs.filter((run) => run?.status === 'passed' || run?.status === 'failed').length
  if (report.plannedRunCount !== runs.length) {
    errors.push(`plannedRunCount is ${String(report.plannedRunCount)}; expected ${runs.length}`)
  }
  if (report.completedRunCount !== completedRunCount) {
    errors.push(`completedRunCount is ${String(report.completedRunCount)}; expected ${completedRunCount}`)
  }
  if (coverageItems.length !== requiredCoverageIds.length) {
    errors.push(`coverageItems has ${coverageItems.length} item(s); expected ${requiredCoverageIds.length}`)
  }
  for (const item of coverageItems) {
    const id = clean(item?.id)
    if (id && !requiredCoverageIdSet.has(id)) {
      errors.push(`Unexpected coverage item: ${id}`)
    }
  }
}

function validateRunExecutionEvidence(run, errors) {
  const label = String(run?.label ?? 'unknown')
  validateTimeline(`Run ${label}`, run, errors)
  if (run?.exitCode !== 0) {
    errors.push(`Run ${label} exitCode is ${String(run?.exitCode)}; expected 0`)
  }
  if (run?.status === 'passed' && Object.hasOwn(run, 'error')) {
    errors.push(`Run ${label} is passed but still contains error`)
  }
  if (run?.status === 'passed' && Object.hasOwn(run, 'reason')) {
    errors.push(`Run ${label} is passed but still contains reason`)
  }
}

function validateRunWindows(report, runs, errors) {
  const reportStartedAt = toTimestamp(report?.startedAt)
  const reportEndedAt = toTimestamp(report?.endedAt)
  if (!Number.isFinite(reportStartedAt) || !Number.isFinite(reportEndedAt)) {
    return
  }
  for (const run of Array.isArray(runs) ? runs : []) {
    const label = String(run?.label ?? 'unknown')
    const runStartedAt = toTimestamp(run?.startedAt)
    const runEndedAt = toTimestamp(run?.endedAt)
    if (Number.isFinite(runStartedAt) && runStartedAt < reportStartedAt) {
      errors.push(`Run ${label} startedAt is before report startedAt`)
    }
    if (Number.isFinite(runEndedAt) && runEndedAt > reportEndedAt) {
      errors.push(`Run ${label} endedAt is after report endedAt`)
    }
  }
}

function validateTimeline(label, value, errors) {
  const startedAt = toTimestamp(value?.startedAt)
  const endedAt = toTimestamp(value?.endedAt)
  if (!Number.isFinite(startedAt)) {
    errors.push(`${label} startedAt is missing or invalid`)
  }
  if (!Number.isFinite(endedAt)) {
    errors.push(`${label} endedAt is missing or invalid`)
  }
  if (Number.isFinite(startedAt) && Number.isFinite(endedAt) && endedAt < startedAt) {
    errors.push(`${label} endedAt must be at or after startedAt`)
  }
}

function toTimestamp(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return Number.NaN
  }
  return Date.parse(value)
}

function validateRuntimeSummary(runtimeSummary, errors) {
  const ai = runtimeSummary?.ai
  if (!ai) {
    errors.push('Missing runtime summary for AI smoke target')
  } else {
    if (ai.configured !== true) {
      errors.push('Runtime summary AI target is not configured')
    }
    const aiProvider = clean(ai.provider)
    if (!aiProvider) {
      errors.push('Runtime summary AI provider is missing')
    } else if (!expectedAIProviders.has(aiProvider)) {
      errors.push(`Runtime summary AI provider is ${aiProvider}; expected one of deepseek, ark, custom`)
    } else if (clean(ai.runLabel) && clean(ai.runLabel) !== expectedAIRunLabelByProvider[aiProvider]) {
      errors.push(`Runtime summary AI provider ${aiProvider} does not match runLabel ${clean(ai.runLabel)}`)
    }
    if (!clean(ai.runLabel)) {
      errors.push('Runtime summary AI runLabel is missing')
    }
    if (!clean(ai.model)) {
      errors.push('Runtime summary AI model is missing')
    }
    if (!clean(ai.baseUrl)) {
      errors.push('Runtime summary AI baseUrl is missing')
    }
  }

  const tts = runtimeSummary?.tts
  if (!tts) {
    errors.push('Missing runtime summary for TTS smoke target')
  } else {
    if (tts.configured !== true) {
      errors.push('Runtime summary TTS target is not configured')
    }
    if (!clean(tts.provider)) {
      errors.push('Runtime summary TTS provider is missing')
    } else if (clean(tts.provider) !== expectedTTSProvider) {
      errors.push(`Runtime summary TTS provider is ${clean(tts.provider)}; expected ${expectedTTSProvider}`)
    }
    if (!clean(tts.runLabel)) {
      errors.push('Runtime summary TTS runLabel is missing')
    }
    if (!clean(tts.cluster)) {
      errors.push('Runtime summary TTS cluster is missing')
    }
    if (!clean(tts.endpoint)) {
      errors.push('Runtime summary TTS endpoint is missing')
    }
  }

  const live2d = runtimeSummary?.live2d
  if (!live2d) {
    errors.push('Missing runtime summary for Live2D smoke target')
  } else {
    if (live2d.configured !== true) {
      errors.push('Runtime summary Live2D target is not configured')
    }
    if (!clean(live2d.runLabel)) {
      errors.push('Runtime summary Live2D runLabel is missing')
    }
    if (!clean(live2d.renderer)) {
      errors.push('Runtime summary Live2D renderer is missing')
    } else if (clean(live2d.renderer) !== expectedLive2DRenderer) {
      errors.push(`Runtime summary Live2D renderer is ${clean(live2d.renderer)}; expected ${expectedLive2DRenderer}`)
    }
  }
}

function validateRequiredRuns(runs, runtimeSummary, errors) {
  const runsByLabel = new Map((Array.isArray(runs) ? runs : []).map((run) => [clean(run?.label), run]))
  for (const runLabel of [clean(runtimeSummary?.ai?.runLabel), clean(runtimeSummary?.tts?.runLabel), clean(runtimeSummary?.live2d?.runLabel)].filter(Boolean)) {
    const run = runsByLabel.get(runLabel)
    if (!run) {
      errors.push(`Missing passed smoke run: ${runLabel}`)
      continue
    }
    if (run.status !== 'passed') {
      errors.push(`Run ${runLabel} status is ${String(run.status)}; expected passed`)
    }
  }
}

function validateRequiredRunCommands(runs, runtimeSummary, errors) {
  const runsByLabel = new Map((Array.isArray(runs) ? runs : []).map((run) => [clean(run?.label), run]))
  validateRunCommand(runsByLabel.get(clean(runtimeSummary?.ai?.runLabel)), ['run', 'test:smoke:deepseek'], errors)
  validateRunCommand(runsByLabel.get(clean(runtimeSummary?.tts?.runLabel)), ['run', 'test:smoke:tts'], errors)
  validateRunCommand(runsByLabel.get(clean(runtimeSummary?.live2d?.runLabel)), ['run', 'test:smoke:live2d'], errors)
}

function validateRunCommand(run, expectedArgs, errors) {
  if (!run) {
    return
  }
  const command = clean(run.command)
  const args = Array.isArray(run.args) ? run.args.map((arg) => String(arg)) : []
  if (command !== 'npm' || args.length !== expectedArgs.length || args.some((arg, index) => arg !== expectedArgs[index])) {
    const actual = [command || 'undefined', ...args].join(' ')
    errors.push(`Run ${String(run.label ?? 'unknown')} command is ${actual}; expected npm ${expectedArgs.join(' ')}`)
  }
}

function validateCompletion(completion, errors) {
  if (!completion || typeof completion !== 'object' || Array.isArray(completion)) {
    errors.push('Completion marker is missing')
    return
  }
  if (completion.status !== 'passed') {
    errors.push(`Completion status is ${String(completion.status)}; expected passed`)
  }
  if (completion.reason !== 'all_real_smoke_coverage_passed') {
    errors.push(`Completion reason is ${String(completion.reason)}; expected all_real_smoke_coverage_passed`)
  }
  if (Array.isArray(completion.missing) && completion.missing.length > 0) {
    errors.push('Completion missing list must be empty')
  }
}

function getExpectedCoverageRunLabel(id, runtimeSummary) {
  if (aiCoverageIds.has(id)) {
    return clean(runtimeSummary?.ai?.runLabel)
  }
  if (ttsCoverageIds.has(id)) {
    return clean(runtimeSummary?.tts?.runLabel)
  }
  if (live2dCoverageIds.has(id)) {
    return clean(runtimeSummary?.live2d?.runLabel)
  }
  return ''
}

function validateCoverageEvidence(id, item, errors) {
  const expectedEvidence = expectedCoverageEvidenceById[id]
  if (!expectedEvidence) {
    return
  }
  if (!item.evidence || typeof item.evidence !== 'object' || Array.isArray(item.evidence)) {
    errors.push(`Coverage item ${id} evidence is missing`)
    return
  }
  const testFile = clean(item.evidence.testFile)
  const testName = clean(item.evidence.testName)
  if (testFile !== expectedEvidence.testFile) {
    errors.push(`Coverage item ${id} evidence testFile is ${testFile}; expected ${expectedEvidence.testFile}`)
  }
  if (testName !== expectedEvidence.testName) {
    errors.push(`Coverage item ${id} evidence testName is ${testName}; expected ${expectedEvidence.testName}`)
  }
}

function clean(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function containsSecretShapedValue(value) {
  const text = JSON.stringify(value)
  return secretShapePatterns.some((pattern) => pattern.test(text))
}

function containsLive2DAssetUrl(value) {
  const text = JSON.stringify(value)
  return live2dAssetUrlPatterns.some((pattern) => pattern.test(text))
}

function getDefaultReportPath() {
  return process.env.REAL_SMOKE_REPORT_PATH?.trim() || 'reports/real-smoke/latest.json'
}

function isCliEntryPoint() {
  return process.argv[1] ? import.meta.url === pathToFileURL(process.argv[1]).href : false
}

if (isCliEntryPoint()) {
  const reportPath = process.argv[2]?.trim() || getDefaultReportPath()
  const result = await verifyRealSmokeReportFile(reportPath)
  if (!result.ok) {
    for (const error of result.errors) {
      console.error(`- ${error}`)
    }
    process.exit(1)
  }
  console.log('Real smoke report verified: full AI, TTS, and Live2D coverage passed without stored secrets.')
}
