import { spawn } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

import { describe, expect, it } from 'vitest'

const appRoot = process.cwd()
const runnerPath = join(appRoot, 'scripts/runRealSmoke.mjs')

describe('runRealSmoke CLI', () => {
  it('writes an incomplete no-provider report and points to the safe status command', async () => {
    const { result, report } = await runSmokeCli()

    expect(result.code).toBe(1)
    expect(result.output).toContain('No real smoke provider is configured')
    expect(result.output).toContain('npm run test:smoke:status')
    expect(report.status).toBe('incomplete')
    expect(report.completion.reason).toBe('no_real_smoke_provider_configured')
    expect(JSON.stringify(report)).not.toContain('"env"')
  })

  it('writes an incomplete invalid-provider report without echoing provided credentials', async () => {
    const fakeKey = 'unit-test-ai-key'
    const { result, report } = await runSmokeCli({
      AI_PROVIDER: 'deepsek',
      AI_API_KEY: fakeKey,
      AI_MODEL: 'unit-test-model',
    })

    expect(result.code).toBe(1)
    expect(result.output).toContain('Incomplete smoke config')
    expect(result.output).toContain('npm run test:smoke:status')
    expect(result.output).not.toContain(fakeKey)
    expect(report.status).toBe('incomplete')
    expect(report.completion.reason).toBe('incomplete_smoke_config')
    expect(report.completion.missing).toContain('AI provider must be deepseek, ark, or custom')
    expect(JSON.stringify(report)).not.toContain(fakeKey)
    expect(JSON.stringify(report)).not.toContain('"env"')
  })

  it('redacts secret-shaped text printed by child smoke commands', async () => {
    const fakeKey = ['ark', 'a'.repeat(36)].join('-')
    const { result, report } = await runSmokeCliWithFakeNpm({
      AI_PROVIDER: 'ark',
      ARK_API_KEY: fakeKey,
      ARK_MODEL: 'doubao-unit-test-model',
    }, fakeKey)

    expect(result.code).toBe(1)
    expect(result.output).toContain('[redacted]')
    expect(result.output).not.toContain(fakeKey)
    expect(report.status).toBe('failed')
    expect(JSON.stringify(report)).not.toContain(fakeKey)
  })

  it('does not mark smoke coverage passed when Vitest exits 0 after skipping every test', async () => {
    const { result, report } = await runSmokeCliWithFakeNpm({
      GALPET_LIVE2D_MODEL_URL: 'https://assets.example.invalid/nakojo/model.model3.json',
      GALPET_LIVE2D_CUBISM_CORE_URL: 'https://assets.example.invalid/live2dcubismcore.min.js',
    }, {
      exitCode: 0,
      output: [
        'Test Files  1 skipped (1)',
        'Tests  1 skipped (1)',
        'Start at 12:00:00',
        'Duration 100ms',
      ].join('\n'),
    })

    expect(result.code).toBe(1)
    expect(result.output).toContain('Live2D Browser smoke skipped all tests')
    expect(report.status).toBe('failed')
    expect(report.runs).toContainEqual(expect.objectContaining({
      label: 'Live2D Browser',
      status: 'failed',
      exitCode: 0,
      reason: 'smoke_tests_skipped',
      error: 'smoke command skipped all tests',
    }))
    expect(report.coverageItems).toContainEqual(expect.objectContaining({
      id: 'live2d_real_renderer',
      status: 'failed',
      reason: 'smoke_tests_skipped',
    }))
  })

  it('exits non-zero when configured AI and TTS smoke pass but required Live2D renderer coverage is missing', async () => {
    const { result, report } = await runSmokeCliWithFakeNpm({
      AI_PROVIDER: 'ark',
      ARK_API_KEY: 'unit-test-ark-secret',
      ARK_MODEL: 'doubao-unit-test-model',
      VOLCENGINE_TTS_APP_ID: 'unit-test-app-id',
      VOLCENGINE_TTS_TOKEN: 'unit-test-tts-token',
      VOLCENGINE_TTS_VOICE_TYPE: 'unit-test-voice',
    }, {
      exitCode: 0,
      output: [
        'Test Files  1 passed (1)',
        'Tests  1 passed (1)',
        'Start at 12:00:00',
        'Duration 100ms',
      ].join('\n'),
    })

    expect(result.code).toBe(1)
    expect(result.output).toContain('Real smoke coverage incomplete')
    expect(result.output).toContain('npm run test:smoke:status')
    expect(report.status).toBe('incomplete')
    expect(report.completion).toMatchObject({
      reason: 'coverage_not_completed',
      missing: ['live2d_real_renderer'],
    })
    expect(report.coverageItems).toContainEqual(expect.objectContaining({
      id: 'live2d_real_renderer',
      runLabel: 'Live2D Browser',
      status: 'not_started',
    }))
    expect(JSON.stringify(report)).not.toContain('unit-test-ark-secret')
    expect(JSON.stringify(report)).not.toContain('unit-test-tts-token')
  })
})

async function runSmokeCli(extraEnv = {}) {
  const tempDir = await mkdtemp(join(tmpdir(), 'galpet-real-smoke-cli-'))
  const reportPath = join(tempDir, 'report.json')
  try {
    const result = await runNode(runnerPath, {
      REAL_SMOKE_REPORT_PATH: reportPath,
      ...extraEnv,
    })
    const report = JSON.parse(await readFile(reportPath, 'utf8'))
    return { result, report }
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
}

async function runSmokeCliWithFakeNpm(extraEnv, fakeNpm = {}) {
  const tempDir = await mkdtemp(join(tmpdir(), 'galpet-real-smoke-fake-npm-'))
  const binDir = join(tempDir, 'bin')
  const reportPath = join(tempDir, 'report.json')
  await mkdir(binDir, { recursive: true })
  const fakeNpmPath = join(binDir, 'npm')
  await writeFile(fakeNpmPath, buildFakeNpmScript(fakeNpm), 'utf8')
  await chmod(fakeNpmPath, 0o755)
  try {
    const result = await runNode(runnerPath, {
      REAL_SMOKE_REPORT_PATH: reportPath,
      PATH: `${binDir}${delimiter}${process.env.PATH ?? ''}`,
      ...extraEnv,
    })
    const report = JSON.parse(await readFile(reportPath, 'utf8'))
    return { result, report }
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
}

function buildFakeNpmScript(fakeNpm) {
  if (typeof fakeNpm === 'string') {
    return `#!/bin/sh\nprintf '%s\\n' '${fakeNpm}' >&2\nexit 1\n`
  }

  const output = String(fakeNpm.output ?? '')
  const exitCode = Number.isInteger(fakeNpm.exitCode) ? fakeNpm.exitCode : 1
  return `#!/bin/sh\ncat <<'EOF'\n${output}\nEOF\nexit ${exitCode}\n`
}

function runNode(scriptPath, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [scriptPath], {
      cwd: appRoot,
      env: buildScrubbedEnv(env),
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
    child.on('exit', (code) => {
      resolve({
        code,
        stdout,
        stderr,
        output: `${stdout}${stderr}`,
      })
    })
  })
}

function buildScrubbedEnv(extraEnv) {
  return {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    TMPDIR: process.env.TMPDIR,
    ...extraEnv,
  }
}
