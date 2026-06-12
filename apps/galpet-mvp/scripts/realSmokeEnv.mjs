import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const secretEnvKeys = new Set([
  'AI_API_KEY',
  'VITE_AI_API_KEY',
  'DEEPSEEK_API_KEY',
  'VITE_DEEPSEEK_API_KEY',
  'ARK_API_KEY',
  'VITE_ARK_API_KEY',
  'VOLCENGINE_TTS_APP_ID',
  'VITE_VOLCENGINE_TTS_APP_ID',
  'VOLCENGINE_TTS_TOKEN',
  'VITE_VOLCENGINE_TTS_TOKEN',
  'VOLCENGINE_TTS_VOICE_TYPE',
  'VITE_VOLCENGINE_TTS_VOICE_TYPE',
])
const smokeConfigEnvKeys = new Set([
  ...secretEnvKeys,
  'AI_PROVIDER',
  'VITE_AI_PROVIDER',
  'AI_MODEL',
  'VITE_AI_MODEL',
  'AI_BASE_URL',
  'VITE_AI_BASE_URL',
  'DEEPSEEK_MODEL',
  'VITE_DEEPSEEK_MODEL',
  'DEEPSEEK_BASE_URL',
  'VITE_DEEPSEEK_BASE_URL',
  'ARK_MODEL',
  'VITE_ARK_MODEL',
  'ARK_BASE_URL',
  'VITE_ARK_BASE_URL',
  'VOLCENGINE_TTS_CLUSTER',
  'VITE_VOLCENGINE_TTS_CLUSTER',
  'VOLCENGINE_TTS_ENDPOINT',
  'VITE_VOLCENGINE_TTS_ENDPOINT',
  'GALPET_LIVE2D_MODEL_URL',
  'VITE_GALPET_LIVE2D_MODEL_URL',
  'GALPET_LIVE2D_CUBISM_CORE_URL',
  'VITE_GALPET_LIVE2D_CUBISM_CORE_URL',
])
const defaultDeepSeekBaseUrl = 'https://api.deepseek.com'
const defaultArkBaseUrl = 'https://ark.cn-beijing.volces.com/api/v3'
const defaultTTSCluster = 'volcano_icl'
const defaultTTSEndpoint = 'https://openspeech.bytedance.com/api/v1/tts'
const coverageEvidenceById = {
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
const requiredCoverageRunLabelById = {
  ai_structured_reply: 'AI',
  localbrain_chat_reply: 'AI',
  ai_day_planning: 'AI',
  event_backed_proactive_teaser: 'AI',
  proactive_session_open: 'AI',
  proactive_session_continue: 'AI',
  tts_synthesis: 'Volcengine TTS',
  audio_cache: 'Volcengine TTS',
  visemes: 'Volcengine TTS',
  playback_interface: 'Volcengine TTS',
  live2d_idle_fallback: 'Volcengine TTS',
  live2d_real_renderer: 'Live2D Browser',
}

export function buildRealSmokePlan(input) {
  const env = {}
  const runs = []
  const missing = []

  const deepseekApiKey = clean(input.deepseekApiKey)
  const rawAIProvider = clean(input.aiProvider)
  const aiProvider = normalizeAIProvider(input.aiProvider)
  const hasInvalidExplicitAIProvider = Boolean(rawAIProvider && !aiProvider)
  if (hasInvalidExplicitAIProvider) {
    missing.push('AI provider must be deepseek, ark, or custom')
  }
  const genericAiApiKey = clean(input.aiApiKey)
  const arkApiKey = clean(input.arkApiKey)
  const shouldInferAIProvider = !aiProvider && !hasInvalidExplicitAIProvider
  const shouldRunArk = aiProvider === 'ark' || (shouldInferAIProvider && Boolean(arkApiKey))
  const shouldRunCustom = aiProvider === 'custom' || (shouldInferAIProvider && Boolean(genericAiApiKey))
  const shouldRunDeepSeek = aiProvider === 'deepseek' || (shouldInferAIProvider && Boolean(deepseekApiKey))
  if (shouldRunArk) {
    const runEnv = {}
    const arkModel = clean(input.arkModel ?? input.aiModel)
    setEnv(env, runEnv, 'AI_PROVIDER', 'ark')
    setEnv(env, runEnv, 'ARK_API_KEY', arkApiKey || genericAiApiKey)
    setOptionalEnv(env, runEnv, 'ARK_MODEL', arkModel)
    setOptionalEnv(env, runEnv, 'ARK_BASE_URL', input.arkBaseUrl ?? input.aiBaseUrl)
    if (!env.ARK_API_KEY) {
      missing.push('Ark AI API key')
    }
    if (!arkModel) {
      missing.push('Ark model')
    }
    runs.push({
      label: 'Ark AI',
      command: 'npm',
      args: ['run', 'test:smoke:deepseek'],
      env: runEnv,
    })
  } else if (shouldRunCustom) {
    const runEnv = {}
    const genericModel = clean(input.aiModel)
    setEnv(env, runEnv, 'AI_PROVIDER', 'custom')
    setEnv(env, runEnv, 'AI_API_KEY', genericAiApiKey)
    setOptionalEnv(env, runEnv, 'AI_MODEL', genericModel)
    setOptionalEnv(env, runEnv, 'AI_BASE_URL', input.aiBaseUrl)
    if (!env.AI_API_KEY) {
      missing.push('AI API key')
    }
    if (!genericModel) {
      missing.push('AI model')
    }
    if (!clean(input.aiBaseUrl)) {
      missing.push('AI base URL')
    }
    runs.push({
      label: 'Custom AI',
      command: 'npm',
      args: ['run', 'test:smoke:deepseek'],
      env: runEnv,
    })
  } else if (shouldRunDeepSeek) {
    const runEnv = {}
    const deepseekModel = clean(input.deepseekModel ?? input.aiModel)
    setEnv(env, runEnv, 'AI_PROVIDER', 'deepseek')
    if (genericAiApiKey) {
      setEnv(env, runEnv, 'AI_API_KEY', genericAiApiKey)
    } else {
      setEnv(env, runEnv, 'DEEPSEEK_API_KEY', deepseekApiKey)
    }
    if (clean(input.aiModel)) {
      setOptionalEnv(env, runEnv, 'AI_MODEL', input.aiModel)
    } else {
      setOptionalEnv(env, runEnv, 'DEEPSEEK_MODEL', deepseekModel)
    }
    if (clean(input.aiBaseUrl)) {
      setOptionalEnv(env, runEnv, 'AI_BASE_URL', input.aiBaseUrl)
    } else {
      setOptionalEnv(env, runEnv, 'DEEPSEEK_BASE_URL', input.deepseekBaseUrl)
    }
    if (!env.AI_API_KEY && !env.DEEPSEEK_API_KEY) {
      missing.push('DeepSeek AI API key')
    }
    runs.push({
      label: 'DeepSeek',
      command: 'npm',
      args: ['run', 'test:smoke:deepseek'],
      env: runEnv,
    })
  }

  const volcengineAppId = clean(input.volcengineAppId)
  const volcengineToken = clean(input.volcengineToken)
  const volcengineVoiceType = clean(input.volcengineVoiceType)
  const hasAnyTtsConfig = Boolean(volcengineAppId || volcengineToken || volcengineVoiceType)
  if (hasAnyTtsConfig) {
    if (!volcengineAppId) {
      missing.push('Volcengine TTS app id')
    }
    if (!volcengineToken) {
      missing.push('Volcengine TTS token')
    }
    if (!volcengineVoiceType) {
      missing.push('Volcengine TTS voice type')
    }
  }
  if (volcengineAppId && volcengineToken && volcengineVoiceType) {
    const runEnv = {}
    setEnv(env, runEnv, 'VOLCENGINE_TTS_APP_ID', volcengineAppId)
    setEnv(env, runEnv, 'VOLCENGINE_TTS_TOKEN', volcengineToken)
    setEnv(env, runEnv, 'VOLCENGINE_TTS_VOICE_TYPE', volcengineVoiceType)
    setOptionalEnv(env, runEnv, 'VOLCENGINE_TTS_CLUSTER', input.volcengineCluster)
    setOptionalEnv(env, runEnv, 'VOLCENGINE_TTS_ENDPOINT', input.volcengineEndpoint)
    runs.push({
      label: 'Volcengine TTS',
      command: 'npm',
      args: ['run', 'test:smoke:tts'],
      env: runEnv,
    })
  }

  const live2dModelUrl = clean(input.live2dModelUrl)
  const live2dCubismCoreUrl = clean(input.live2dCubismCoreUrl)
  const hasAnyLive2DConfig = Boolean(live2dModelUrl || live2dCubismCoreUrl)
  if (hasAnyLive2DConfig) {
    if (!live2dModelUrl) {
      missing.push('Live2D model URL')
    }
    if (!live2dCubismCoreUrl) {
      missing.push('Live2D Cubism Core URL')
    }
  }
  if (live2dModelUrl && live2dCubismCoreUrl) {
    const runEnv = {}
    setEnv(env, runEnv, 'GALPET_LIVE2D_MODEL_URL', live2dModelUrl)
    setEnv(env, runEnv, 'GALPET_LIVE2D_CUBISM_CORE_URL', live2dCubismCoreUrl)
    runs.push({
      label: 'Live2D Browser',
      command: 'npm',
      args: ['run', 'test:smoke:live2d'],
      env: runEnv,
    })
  }

  return { env, runs, missing }
}

export function hasSecretInCommand(plan) {
  const commandTexts = plan.runs.map((run) => [run.command, ...run.args].join(' '))
  const secretValues = [
    ...Object.entries(plan.env ?? {}),
    ...plan.runs.flatMap((run) => Object.entries(run.env ?? {})),
  ]
    .filter(([key, value]) => secretEnvKeys.has(key) && value)
    .map(([, value]) => value)

  return commandTexts.some((commandText) => {
    return secretValues.some((secretValue) => commandText.includes(secretValue))
  })
}

export function describeRealSmokePlan(plan) {
  return (plan.runs ?? []).map((run) => {
    if (run.label.endsWith('AI') || run.label === 'DeepSeek' || run.label === 'Custom AI') {
      return `${run.label}: structured reply, action-decision-backed LocalBrain chat reply, day planning, event-backed proactive teaser, session opening, and session continuation`
    }

    if (run.label === 'Volcengine TTS') {
      return `${run.label}: synthesis, audio cache, visemes, playback interface, Live2D idle fallback`
    }

    if (run.label === 'Live2D Browser') {
      return `${run.label}: configured Cubism model, Cubism Core, real Pixi renderer, viseme-driven motion plan, and visible canvas pixels`
    }

    return `${run.label}: ${run.command} ${run.args.join(' ')}`
  })
}

export function buildRealSmokeReport(plan, results, timestamps = {}) {
  const missing = sanitizeMissing(plan.missing)
  const completedRuns = (results ?? []).map((result) => {
    const exitCode = typeof result.exitCode === 'number' ? result.exitCode : result.status === 'passed' ? 0 : 1
    const runReport = {
      label: String(result.label ?? ''),
      command: String(result.command ?? ''),
      args: Array.isArray(result.args) ? result.args.map((arg) => String(arg)) : [],
      status: result.status === 'passed' ? 'passed' : 'failed',
      startedAt: String(result.startedAt ?? ''),
      endedAt: String(result.endedAt ?? ''),
      exitCode,
    }
    if (runReport.status === 'failed') {
      runReport.reason = normalizeRunFailureReason(result.reason)
      runReport.error = describeRunFailure(runReport.reason, exitCode)
    }
    return runReport
  })
  const hasFailedRun = completedRuns.some((run) => run.status === 'failed')
  const completedRunLabels = new Set(completedRuns.map((run) => run.label))
  const notStartedRuns = (plan.runs ?? [])
    .filter((run) => !completedRunLabels.has(run.label))
    .map((run) => ({
      label: String(run.label ?? ''),
      command: String(run.command ?? ''),
      args: Array.isArray(run.args) ? run.args.map((arg) => String(arg)) : [],
      status: 'not_started',
      reason: getNotStartedReason(missing, hasFailedRun),
    }))
  const runs = [...completedRuns, ...notStartedRuns]
  const completedRunCount = completedRuns.length
  const plannedRunCount = plan.runs?.length ?? runs.length
  const coverageItems = buildCoverageItems(plan, runs)
  const missingCoverage = getMissingCoverageItems(coverageItems)
  const hasCoverageGap = missingCoverage.length > 0
  const status =
    plannedRunCount === 0 || missing.length > 0 || completedRunCount < plannedRunCount || (!hasFailedRun && hasCoverageGap)
      ? 'incomplete'
      : runs.some((run) => run.status === 'failed')
        ? 'failed'
        : 'passed'
  const completion = buildCompletion(status, missing, missingCoverage, runs, plannedRunCount, hasFailedRun)

  return {
    schemaVersion: 1,
    status,
    startedAt: String(timestamps.startedAt ?? ''),
    endedAt: String(timestamps.endedAt ?? ''),
    plannedRunCount,
    completedRunCount,
    coverage: describeRealSmokePlan(plan),
    completion,
    runtimeSummary: buildRuntimeSummary(plan),
    coverageItems,
    runs,
  }
}

export async function writeRealSmokeReport(reportPath, report) {
  await mkdir(dirname(reportPath), { recursive: true })
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
}

export function buildRealSmokeChildEnv(inheritedEnv, runEnv) {
  const childEnv = {}
  for (const [key, value] of Object.entries(inheritedEnv ?? {})) {
    if (!smokeConfigEnvKeys.has(key)) {
      childEnv[key] = value
    }
  }
  return { ...childEnv, ...(runEnv ?? {}) }
}

function buildCoverageItems(plan, runs) {
  const runByLabel = new Map((runs ?? []).map((run) => [run.label, run]))
  const coverageItems = (plan.runs ?? []).flatMap((run) => {
    const runResult = runByLabel.get(run.label)
    const status = runResult?.status ?? 'not_started'
    return getCoverageItemIds(run).map((id) => {
      const item = {
        id,
        runLabel: String(run.label ?? ''),
        status,
        evidence: coverageEvidenceById[id],
      }
      if (status !== 'passed') {
        item.reason = runResult?.reason ?? 'planned_run_not_started'
      }
      return item
    })
  })
  if ((plan.runs ?? []).length === 0) {
    return coverageItems
  }
  const coveredIds = new Set(coverageItems.map((item) => item.id))
  for (const id of requiredCoverageIds) {
    if (coveredIds.has(id)) {
      continue
    }
    coverageItems.push({
      id,
      runLabel: getRequiredCoverageRunLabel(id, plan),
      status: 'not_started',
      reason: 'required_smoke_run_not_configured',
      evidence: coverageEvidenceById[id],
    })
  }
  return coverageItems
}

function getRequiredCoverageRunLabel(id, plan) {
  const expected = requiredCoverageRunLabelById[id]
  if (expected === 'AI') {
    return (plan.runs ?? []).find((run) => isAIRun(run))?.label ?? 'AI'
  }
  return expected
}

function buildCompletion(status, missing, missingCoverage, runs, plannedRunCount, hasFailedRun) {
  const completionMissing = missing.length > 0 ? missing : !hasFailedRun ? missingCoverage : []
  return {
    status,
    reason: getCompletionReason(status, missing, missingCoverage, runs, plannedRunCount),
    missing: completionMissing,
  }
}

function getCompletionReason(status, missing, missingCoverage, runs, plannedRunCount) {
  if (status === 'passed') {
    return 'all_real_smoke_coverage_passed'
  }
  if (missing.length > 0) {
    return 'incomplete_smoke_config'
  }
  if (plannedRunCount === 0) {
    return 'no_real_smoke_provider_configured'
  }
  if ((runs ?? []).some((run) => run.status === 'failed')) {
    return 'run_failed'
  }
  if ((runs ?? []).some((run) => run.status === 'not_started')) {
    return 'planned_run_not_started'
  }
  if (missingCoverage.length > 0) {
    return 'coverage_not_completed'
  }
  return 'unknown'
}

function normalizeRunFailureReason(reason) {
  const cleaned = clean(reason)
  if (cleaned === 'smoke_tests_skipped') {
    return cleaned
  }
  return 'exit_code'
}

function describeRunFailure(reason, exitCode) {
  if (reason === 'smoke_tests_skipped') {
    return 'smoke command skipped all tests'
  }
  return `exit code ${exitCode}`
}

function getNotStartedReason(missing, hasFailedRun) {
  if (missing.length > 0) {
    return 'configuration_incomplete'
  }
  if (hasFailedRun) {
    return 'previous_run_failed'
  }
  return 'planned_run_not_started'
}

function sanitizeMissing(missing) {
  return Array.isArray(missing) ? missing.map((item) => String(item)) : []
}

function getMissingCoverageItems(coverageItems) {
  return (coverageItems ?? [])
    .filter((item) => item?.status !== 'passed')
    .map((item) => clean(item?.id))
    .filter(Boolean)
}

function buildRuntimeSummary(plan) {
  const summary = {}
  const aiRun = (plan.runs ?? []).find((run) => isAIRun(run))
  if (aiRun) {
    summary.ai = buildAIRuntimeSummary(aiRun)
  }

  const ttsRun = (plan.runs ?? []).find((run) => run.label === 'Volcengine TTS')
  if (ttsRun) {
    summary.tts = buildTTSRuntimeSummary(ttsRun)
  }

  const live2dRun = (plan.runs ?? []).find((run) => run.label === 'Live2D Browser')
  if (live2dRun) {
    summary.live2d = buildLive2DRuntimeSummary(live2dRun)
  }

  return summary
}

function buildAIRuntimeSummary(run) {
  const provider = getAIProviderForRun(run)
  return {
    configured: true,
    provider,
    runLabel: String(run.label ?? ''),
    model: getAIRunModel(run, provider),
    baseUrl: getAIRunBaseUrl(run, provider),
  }
}

function buildTTSRuntimeSummary(run) {
  return {
    configured: true,
    provider: 'volcengine-http',
    runLabel: String(run.label ?? ''),
    cluster: clean(run.env?.VOLCENGINE_TTS_CLUSTER) || defaultTTSCluster,
    endpoint: clean(run.env?.VOLCENGINE_TTS_ENDPOINT) || defaultTTSEndpoint,
  }
}

function buildLive2DRuntimeSummary(run) {
  return {
    configured: true,
    runLabel: String(run.label ?? ''),
    renderer: 'pixi-live2d-display/cubism4',
  }
}

function getCoverageItemIds(run) {
  if (isAIRun(run)) {
    return [
      'ai_structured_reply',
      'localbrain_chat_reply',
      'ai_day_planning',
      'event_backed_proactive_teaser',
      'proactive_session_open',
      'proactive_session_continue',
    ]
  }

  if (run.label === 'Volcengine TTS') {
    return [
      'tts_synthesis',
      'audio_cache',
      'visemes',
      'playback_interface',
      'live2d_idle_fallback',
    ]
  }

  if (run.label === 'Live2D Browser') {
    return ['live2d_real_renderer']
  }

  return []
}

function isAIRun(run) {
  return run.label?.endsWith('AI') || run.label === 'DeepSeek' || run.label === 'Custom AI'
}

function getAIProviderForRun(run) {
  const explicitProvider = normalizeAIProvider(run.env?.AI_PROVIDER)
  if (explicitProvider) {
    return explicitProvider
  }
  if (run.label === 'Ark AI') {
    return 'ark'
  }
  if (run.label === 'Custom AI') {
    return 'custom'
  }
  return 'deepseek'
}

function getAIRunModel(run, provider) {
  const env = run.env ?? {}
  if (provider === 'ark') {
    return clean(env.AI_MODEL) || clean(env.ARK_MODEL)
  }
  if (provider === 'custom') {
    return clean(env.AI_MODEL)
  }
  return clean(env.AI_MODEL) || clean(env.DEEPSEEK_MODEL) || 'deepseek-v4-flash'
}

function getAIRunBaseUrl(run, provider) {
  const env = run.env ?? {}
  if (provider === 'ark') {
    return clean(env.AI_BASE_URL) || clean(env.ARK_BASE_URL) || defaultArkBaseUrl
  }
  if (provider === 'custom') {
    return clean(env.AI_BASE_URL)
  }
  return clean(env.AI_BASE_URL) || clean(env.DEEPSEEK_BASE_URL) || defaultDeepSeekBaseUrl
}

function setEnv(planEnv, runEnv, key, value) {
  planEnv[key] = value
  runEnv[key] = value
}

function setOptionalEnv(planEnv, runEnv, key, value) {
  const cleaned = clean(value)
  if (cleaned) {
    setEnv(planEnv, runEnv, key, cleaned)
  }
}

function clean(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeAIProvider(value) {
  const normalized = clean(value).toLowerCase()
  if (normalized === 'deepseek' || normalized === 'ark' || normalized === 'custom') {
    return normalized
  }
  return undefined
}
