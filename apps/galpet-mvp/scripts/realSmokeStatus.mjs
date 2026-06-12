import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

import { findSmokeReportSafetyErrors, verifyRealSmokeReport } from './verifyRealSmokeReport.mjs'

const secretShapePatterns = [
  /\bsk-[A-Za-z0-9]{20,}\b/g,
  /\bark-[A-Za-z0-9-]{20,}\b/g,
  /\b(?:VITE_)?VOLCENGINE_TTS_[A-Z_]+=[^ \t\n\r]{12,}\b/g,
]

export function buildRealSmokeStatus(report) {
  const runs = Array.isArray(report?.runs) ? report.runs : []
  const coverageItems = Array.isArray(report?.coverageItems) ? report.coverageItems : []
  const safetyErrors = findSmokeReportSafetyErrors(report)
  const verification = report?.status === 'passed'
    ? verifyRealSmokeReport(report)
    : { ok: safetyErrors.length === 0, errors: safetyErrors }
  const plannedRunCount = toCount(report?.plannedRunCount, runs.length)
  const completedRunCount = toCount(
    report?.completedRunCount,
    runs.filter((run) => run?.status === 'passed' || run?.status === 'failed').length,
  )
  const passedCoverageCount = coverageItems.filter((item) => item?.status === 'passed').length
  const status = verification.ok
    ? safeText(report?.status || 'invalid')
    : report?.status === 'passed'
      ? 'invalid_passed_report'
      : 'invalid_report'
  const reason = verification.ok
    ? safeText(report?.completion?.reason || 'missing_completion')
    : report?.status === 'passed'
      ? 'passed_report_failed_verification'
      : 'report_contains_forbidden_fields'
  const completionMissing = Array.isArray(report?.completion?.missing) ? report.completion.missing : []
  const missing = (verification.ok ? completionMissing : verification.errors).map((item) => safeText(item))

  return {
    status,
    reason,
    runSummary: `${completedRunCount}/${plannedRunCount} runs completed`,
    coverageSummary: `${passedCoverageCount}/${coverageItems.length} coverage items passed`,
    missing,
    runs: runs.map((run) => ({
      label: safeText(run?.label || 'unknown'),
      status: safeText(run?.status || 'unknown'),
      reason: safeText(run?.reason || ''),
    })),
    nextAction: getNextAction(status),
  }
}

export function formatRealSmokeStatus(status) {
  const lines = [
    `Real smoke status: ${status.status}`,
    `Reason: ${status.reason}`,
    `Runs: ${status.runSummary}`,
    `Coverage: ${status.coverageSummary}`,
  ]
  if (status.missing.length > 0) {
    lines.push(`Missing: ${status.missing.join(', ')}`)
  }
  for (const run of status.runs) {
    const reason = run.reason ? ` (${run.reason})` : ''
    lines.push(`- ${run.label}: ${run.status}${reason}`)
  }
  lines.push(`Next: ${status.nextAction}`)
  return `${lines.join('\n')}\n`
}

export async function readRealSmokeStatusFile(reportPath = getDefaultReportPath()) {
  let text = ''
  try {
    text = await readFile(reportPath, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return buildUnavailableStatus('missing_report', 'report_file_not_found')
    }
    return buildUnavailableStatus('invalid_report', 'report_file_read_failed')
  }

  let report
  try {
    report = JSON.parse(text)
  } catch {
    return buildUnavailableStatus('invalid_report', 'report_json_parse_failed')
  }

  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    return buildUnavailableStatus('invalid_report', 'report_must_be_json_object')
  }

  return buildRealSmokeStatus(report)
}

function getNextAction(status) {
  if (status === 'passed') {
    return 'Real AI, TTS, and Live2D smoke coverage is complete.'
  }
  return 'Run npm run test:smoke:local with hidden AI/TTS credentials and Live2D model/Core URLs, then npm run test:smoke:report.'
}

function buildUnavailableStatus(status, reason) {
  return {
    status,
    reason,
    runSummary: '0/0 runs completed',
    coverageSummary: '0/0 coverage items passed',
    missing: [],
    runs: [],
    nextAction: getNextAction(status),
  }
}

function safeText(value) {
  let text = String(value ?? '')
  for (const pattern of secretShapePatterns) {
    text = text.replace(pattern, '[redacted]')
  }
  return text
}

function toCount(value, fallback) {
  return Number.isFinite(value) ? Number(value) : fallback
}

function getDefaultReportPath() {
  return process.env.REAL_SMOKE_REPORT_PATH?.trim() || 'reports/real-smoke/latest.json'
}

function isCliEntryPoint() {
  return process.argv[1] ? import.meta.url === pathToFileURL(process.argv[1]).href : false
}

if (isCliEntryPoint()) {
  const reportPath = process.argv[2]?.trim() || getDefaultReportPath()
  const status = await readRealSmokeStatusFile(reportPath)
  process.stdout.write(formatRealSmokeStatus(status))
  process.exit(status.status === 'passed' ? 0 : 1)
}
