import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline/promises'
import { stdin as input, stderr as errorOutput, stdout as output } from 'node:process'

import {
  buildRealSmokeChildEnv,
  buildRealSmokePlan,
  buildRealSmokeReport,
  describeRealSmokePlan,
  hasSecretInCommand,
  writeRealSmokeReport,
} from './realSmokeEnv.mjs'

const inherited = process.env
const secretOutputEnvKeys = new Set([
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
const secretOutputShapePatterns = [
  /\bsk-[A-Za-z0-9]{20,}\b/g,
  /\bark-[A-Za-z0-9-]{20,}\b/g,
  /\b(?:VITE_)?VOLCENGINE_TTS_[A-Z_]+=[^ \t\n\r]{12,}\b/g,
]

const config = input.isTTY
  ? await collectInteractiveConfig()
  : {
      deepseekApiKey: inherited.DEEPSEEK_API_KEY ?? inherited.VITE_DEEPSEEK_API_KEY,
      deepseekModel: inherited.DEEPSEEK_MODEL ?? inherited.VITE_DEEPSEEK_MODEL,
      deepseekBaseUrl: inherited.DEEPSEEK_BASE_URL ?? inherited.VITE_DEEPSEEK_BASE_URL,
      aiProvider: inherited.AI_PROVIDER ?? inherited.VITE_AI_PROVIDER,
      aiApiKey: inherited.AI_API_KEY ?? inherited.VITE_AI_API_KEY,
      aiModel: inherited.AI_MODEL ?? inherited.VITE_AI_MODEL,
      aiBaseUrl: inherited.AI_BASE_URL ?? inherited.VITE_AI_BASE_URL,
      arkApiKey: inherited.ARK_API_KEY ?? inherited.VITE_ARK_API_KEY,
      arkModel: inherited.ARK_MODEL ?? inherited.VITE_ARK_MODEL,
      arkBaseUrl: inherited.ARK_BASE_URL ?? inherited.VITE_ARK_BASE_URL,
      volcengineAppId: inherited.VOLCENGINE_TTS_APP_ID ?? inherited.VITE_VOLCENGINE_TTS_APP_ID,
      volcengineToken: inherited.VOLCENGINE_TTS_TOKEN ?? inherited.VITE_VOLCENGINE_TTS_TOKEN,
      volcengineVoiceType: inherited.VOLCENGINE_TTS_VOICE_TYPE ?? inherited.VITE_VOLCENGINE_TTS_VOICE_TYPE,
      volcengineCluster: inherited.VOLCENGINE_TTS_CLUSTER ?? inherited.VITE_VOLCENGINE_TTS_CLUSTER,
      volcengineEndpoint: inherited.VOLCENGINE_TTS_ENDPOINT ?? inherited.VITE_VOLCENGINE_TTS_ENDPOINT,
      live2dModelUrl: inherited.GALPET_LIVE2D_MODEL_URL ?? inherited.VITE_GALPET_LIVE2D_MODEL_URL,
      live2dCubismCoreUrl: inherited.GALPET_LIVE2D_CUBISM_CORE_URL ?? inherited.VITE_GALPET_LIVE2D_CUBISM_CORE_URL,
    }

const reportPath = cleanReportPath(inherited.REAL_SMOKE_REPORT_PATH) || 'reports/real-smoke/latest.json'
const smokeStartedAt = new Date().toISOString()
const plan = buildRealSmokePlan(config)
if (plan.missing.length > 0) {
  await writeReport(smokeStartedAt, new Date().toISOString(), [])
  console.error(`Incomplete smoke config: ${plan.missing.join(', ')}`)
  logReportDetails('error')
  process.exit(1)
}
if (plan.runs.length === 0) {
  await writeReport(smokeStartedAt, new Date().toISOString(), [])
  console.error('No real smoke provider is configured. Run in a TTY for hidden prompts, or provide env vars.')
  logReportDetails('error')
  process.exit(1)
}
if (hasSecretInCommand(plan)) {
  console.error('Refusing to run because a secret would appear in command arguments.')
  process.exit(1)
}

console.log('Planned real smoke coverage:')
for (const line of describeRealSmokePlan(plan)) {
  console.log(`- ${line}`)
}

const runResults = []
let failedSmoke
for (const run of plan.runs) {
  console.log(`Running ${run.label} smoke...`)
  const runStartedAt = new Date().toISOString()
  try {
    await runCommand(run, run.env ?? plan.env)
    runResults.push(buildRunResult(run, 'passed', runStartedAt, new Date().toISOString(), 0))
  } catch (error) {
    const exitCode = typeof error.exitCode === 'number' ? error.exitCode : 1
    runResults.push(buildRunResult(run, 'failed', runStartedAt, new Date().toISOString(), exitCode, {
      error: error.reportError,
      reason: error.reason,
    }))
    failedSmoke = error
    break
  }
}

const finalReport = await writeReport(smokeStartedAt, new Date().toISOString(), runResults)
logReportDetails()
if (failedSmoke) {
  console.error(failedSmoke.message)
  process.exit(1)
}
if (finalReport.status !== 'passed') {
  const reason = finalReport.completion?.reason ?? finalReport.status
  console.error(`Real smoke coverage incomplete: ${reason}`)
  process.exit(1)
}

console.log('Real smoke checks finished.')

async function collectInteractiveConfig() {
  console.log('GalPet real smoke runner. Secrets are passed only to child process env and are not saved.')
  const runAI = await askYesNo('Run AI smoke?', true)
  const runTts = await askYesNo('Run Volcengine TTS smoke?', true)
  const runLive2D = await askYesNo('Run Live2D browser smoke?', true)

  const nextConfig = {}
  if (runAI) {
    nextConfig.aiProvider = await askProvider(
      inherited.AI_PROVIDER ??
        inherited.VITE_AI_PROVIDER ??
        (inherited.ARK_API_KEY || inherited.VITE_ARK_API_KEY ? 'ark' : 'deepseek'),
    )
    if (nextConfig.aiProvider === 'ark') {
      nextConfig.arkApiKey =
        inherited.ARK_API_KEY ??
        inherited.VITE_ARK_API_KEY ??
        inherited.AI_API_KEY ??
        inherited.VITE_AI_API_KEY ??
        await askHidden('Ark API key: ')
      nextConfig.arkModel = await askWithDefault(
        'Ark model',
        inherited.ARK_MODEL ?? inherited.VITE_ARK_MODEL ?? inherited.AI_MODEL ?? inherited.VITE_AI_MODEL ?? '',
      )
      nextConfig.arkBaseUrl = await askWithDefault(
        'Ark base URL (optional)',
        inherited.ARK_BASE_URL ?? inherited.VITE_ARK_BASE_URL ?? inherited.AI_BASE_URL ?? inherited.VITE_AI_BASE_URL ?? '',
      )
    } else if (nextConfig.aiProvider === 'custom') {
      nextConfig.aiApiKey = inherited.AI_API_KEY ?? inherited.VITE_AI_API_KEY ?? await askHidden('AI API key: ')
      nextConfig.aiModel = await askWithDefault('AI model', inherited.AI_MODEL ?? inherited.VITE_AI_MODEL ?? '')
      nextConfig.aiBaseUrl = await askWithDefault('AI base URL', inherited.AI_BASE_URL ?? inherited.VITE_AI_BASE_URL ?? '')
    } else {
      nextConfig.deepseekApiKey =
        inherited.DEEPSEEK_API_KEY ?? inherited.VITE_DEEPSEEK_API_KEY ?? await askHidden('DeepSeek API key: ')
      nextConfig.deepseekModel = await askWithDefault(
        'DeepSeek model',
        inherited.DEEPSEEK_MODEL ?? inherited.VITE_DEEPSEEK_MODEL ?? 'deepseek-v4-flash',
      )
      nextConfig.deepseekBaseUrl = await askWithDefault(
        'DeepSeek-compatible base URL (optional)',
        inherited.DEEPSEEK_BASE_URL ?? inherited.VITE_DEEPSEEK_BASE_URL ?? '',
      )
    }
  }
  if (runTts) {
    nextConfig.volcengineAppId =
      inherited.VOLCENGINE_TTS_APP_ID ?? inherited.VITE_VOLCENGINE_TTS_APP_ID ?? await askHidden('Volcengine TTS app id: ')
    nextConfig.volcengineToken =
      inherited.VOLCENGINE_TTS_TOKEN ?? inherited.VITE_VOLCENGINE_TTS_TOKEN ?? await askHidden('Volcengine TTS token: ')
    nextConfig.volcengineVoiceType =
      inherited.VOLCENGINE_TTS_VOICE_TYPE ?? inherited.VITE_VOLCENGINE_TTS_VOICE_TYPE ?? await askHidden('Volcengine TTS voice type: ')
    nextConfig.volcengineCluster = await askWithDefault(
      'Volcengine TTS cluster',
      inherited.VOLCENGINE_TTS_CLUSTER ?? inherited.VITE_VOLCENGINE_TTS_CLUSTER ?? 'volcano_icl',
    )
    nextConfig.volcengineEndpoint = await askWithDefault(
      'Volcengine TTS endpoint (optional)',
      inherited.VOLCENGINE_TTS_ENDPOINT ?? inherited.VITE_VOLCENGINE_TTS_ENDPOINT ?? '',
    )
  }
  if (runLive2D) {
    nextConfig.live2dModelUrl = await askWithDefault(
      'Live2D model3.json URL',
      inherited.GALPET_LIVE2D_MODEL_URL ?? inherited.VITE_GALPET_LIVE2D_MODEL_URL ?? '',
    )
    nextConfig.live2dCubismCoreUrl = await askWithDefault(
      'Live2D Cubism Core URL',
      inherited.GALPET_LIVE2D_CUBISM_CORE_URL ?? inherited.VITE_GALPET_LIVE2D_CUBISM_CORE_URL ?? '',
    )
  }
  return nextConfig
}

async function askProvider(defaultValue) {
  const normalizedDefault = normalizeAIProvider(defaultValue) ?? 'deepseek'
  const answer = await askWithDefault('AI provider (deepseek/ark/custom)', normalizedDefault)
  return normalizeAIProvider(answer) ?? normalizedDefault
}

async function askYesNo(label, defaultValue) {
  const defaultHint = defaultValue ? 'Y/n' : 'y/N'
  const answer = (await askVisible(`${label} (${defaultHint}) `)).trim().toLowerCase()
  if (!answer) {
    return defaultValue
  }
  return answer === 'y' || answer === 'yes'
}

async function askWithDefault(label, defaultValue) {
  const suffix = defaultValue ? ` [${defaultValue}]` : ''
  const answer = await askVisible(`${label}${suffix}: `)
  return answer.trim() || defaultValue
}

function normalizeAIProvider(value) {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (normalized === 'deepseek' || normalized === 'ark' || normalized === 'custom') {
    return normalized
  }
  return undefined
}

async function askVisible(label) {
  const rl = createInterface({ input, output })
  try {
    return await rl.question(label)
  } finally {
    rl.close()
  }
}

async function askHidden(label) {
  if (!input.isTTY || !output.isTTY) {
    const rl = createInterface({ input, output })
    try {
      return await rl.question(label)
    } finally {
      rl.close()
    }
  }

  output.write(label)
  input.setRawMode(true)
  input.resume()
  input.setEncoding('utf8')

  return new Promise((resolve, reject) => {
    let value = ''

    const cleanup = () => {
      input.setRawMode(false)
      input.off('data', onData)
      output.write('\n')
    }

    const onData = (chunk) => {
      const text = String(chunk)
      if (text === '\u0003') {
        cleanup()
        reject(new Error('Interrupted'))
        return
      }
      if (text === '\r' || text === '\n') {
        cleanup()
        resolve(value)
        return
      }
      if (text === '\u007f') {
        value = value.slice(0, -1)
        return
      }
      value += text
    }

    input.on('data', onData)
  })
}

function buildRunResult(run, status, startedAt, endedAt, exitCode, failure = {}) {
  const result = {
    label: run.label,
    command: run.command,
    args: run.args,
    status,
    startedAt,
    endedAt,
    exitCode,
  }
  if (status === 'failed') {
    if (failure.reason) {
      result.reason = failure.reason
    }
    if (failure.error) {
      result.error = failure.error
    }
  }
  return result
}

async function writeReport(startedAt, endedAt, results) {
  const report = buildRealSmokeReport(plan, results, { startedAt, endedAt })
  await writeRealSmokeReport(reportPath, report)
  return report
}

function cleanReportPath(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function logReportDetails(level = 'log') {
  const write = level === 'error' ? console.error : console.log
  write(`Real smoke report written to ${reportPath}`)
  write(`Check smoke status with: ${formatStatusCommand(reportPath)}`)
}

function formatStatusCommand(path) {
  return path === 'reports/real-smoke/latest.json'
    ? 'npm run test:smoke:status'
    : `npm run test:smoke:status -- ${JSON.stringify(path)}`
}

function runCommand(run, env) {
  return new Promise((resolve, reject) => {
    const childEnv = buildRealSmokeChildEnv(inherited, env)
    const secretValues = getSecretOutputValues(childEnv)
    const child = spawn(run.command, run.args, {
      cwd: process.cwd(),
      env: childEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => {
      stdout += chunk
    })
    child.stderr.on('data', (chunk) => {
      stderr += chunk
    })
    child.on('error', (error) => {
      writeRedactedChildOutput(stdout, stderr, secretValues)
      error.exitCode = 1
      error.message = redactSmokeOutput(error.message, secretValues)
      reject(error)
    })
    child.on('exit', (code) => {
      writeRedactedChildOutput(stdout, stderr, secretValues)
      if (code === 0) {
        if (hasSkippedAllSmokeTests(stdout, stderr)) {
          const error = new Error(`${run.label} smoke skipped all tests`)
          error.exitCode = 0
          error.reason = 'smoke_tests_skipped'
          error.reportError = 'smoke command skipped all tests'
          reject(error)
          return
        }
        resolve()
        return
      }
      const error = new Error(`${run.label} smoke failed with exit code ${code ?? 'unknown'}`)
      error.exitCode = code ?? 1
      reject(error)
    })
  })
}

function hasSkippedAllSmokeTests(stdout, stderr) {
  const text = stripAnsi(`${stdout ?? ''}\n${stderr ?? ''}`)
  const hasSkippedSummary = /\b(?:Test Files|Tests)\s+\d+\s+skipped\b/.test(text)
  const hasExecutedSummary = /\b(?:Test Files|Tests)\s+\d+\s+(?:passed|failed)\b/.test(text)
  const hasNoTestsSummary = /\bTests\s+no tests\b/i.test(text) || /\bNo test files found\b/i.test(text)
  return hasNoTestsSummary || (hasSkippedSummary && !hasExecutedSummary)
}

function stripAnsi(value) {
  return String(value ?? '').replace(/\u001B\[[0-?]*[ -/]*[@-~]/g, '')
}

function writeRedactedChildOutput(stdout, stderr, secretValues) {
  if (stdout) {
    output.write(redactSmokeOutput(stdout, secretValues))
  }
  if (stderr) {
    errorOutput.write(redactSmokeOutput(stderr, secretValues))
  }
}

function redactSmokeOutput(value, secretValues) {
  let text = String(value ?? '')
  for (const secretValue of secretValues) {
    text = text.split(secretValue).join('[redacted]')
  }
  for (const pattern of secretOutputShapePatterns) {
    text = text.replace(pattern, '[redacted]')
  }
  return text
}

function getSecretOutputValues(env) {
  return Object.entries(env ?? {})
    .filter(([key, value]) => secretOutputEnvKeys.has(key) && value)
    .map(([, value]) => String(value))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
}
