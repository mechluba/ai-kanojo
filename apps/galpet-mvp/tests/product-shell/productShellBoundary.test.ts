import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const productHtmlPath = join(process.cwd(), 'product.html')
const indexHtmlPath = join(process.cwd(), 'index.html')
const debugHtmlPath = join(process.cwd(), 'debug.html')
const packageJsonPath = join(process.cwd(), 'package.json')
const viteConfigPath = join(process.cwd(), 'vite.config.ts')
const productShellRoot = join(process.cwd(), 'src', 'product-shell')

describe('Product Shell real-runtime boundary', () => {
  it('ships as an independent product entry instead of reusing the debug app entry', () => {
    expect(existsSync(productHtmlPath)).toBe(true)

    const productHtml = readFileSync(productHtmlPath, 'utf8')
    const viteConfig = readFileSync(viteConfigPath, 'utf8')

    expect(productHtml).toContain('/src/product-shell/main.tsx')
    expect(productHtml).not.toContain('/src/main.tsx')
    expect(viteConfig).toContain('product:')
    expect(viteConfig).toContain('./product.html')
  })

  it('uses the clean product shell as the default app entry and moves the old app behind an explicit debug entry', () => {
    expect(existsSync(indexHtmlPath)).toBe(true)
    expect(existsSync(debugHtmlPath)).toBe(true)

    const indexHtml = readFileSync(indexHtmlPath, 'utf8')
    const debugHtml = readFileSync(debugHtmlPath, 'utf8')
    const viteConfig = readFileSync(viteConfigPath, 'utf8')

    expect(indexHtml).toContain('/src/product-shell/main.tsx')
    expect(indexHtml).not.toContain('/src/main.tsx')
    expect(debugHtml).toContain('/src/main.tsx')
    expect(debugHtml).not.toContain('/src/product-shell/main.tsx')
    expect(viteConfig).toContain('debug:')
    expect(viteConfig).toContain('./debug.html')
  })

  it('uses the real LocalBrain, proactive, presentation, TTS, and platform modules', () => {
    const runtimePath = join(productShellRoot, 'productRuntime.ts')
    expect(existsSync(runtimePath)).toBe(true)

    const runtimeSource = readFileSync(runtimePath, 'utf8')

    expect(runtimeSource).toContain('LocalBrain')
    expect(runtimeSource).toContain('DeepSeekClient')
    expect(runtimeSource).toContain('VolcengineHttpTTSAdapter')
    expect(runtimeSource).toContain('PresentationOrchestrator')
    expect(runtimeSource).toContain('WebPlatformAdapter')
    expect(runtimeSource).toContain('loadRuntimeConfig')
    expect(runtimeSource).toContain('summarizeRuntimeConfig')
  })

  it('owns local runtime settings instead of requiring the debug app', () => {
    const shellSource = readFileSync(join(productShellRoot, 'ProductShell.tsx'), 'utf8')

    expect(shellSource).toContain('saveLocalRuntimeConfig')
    expect(shellSource).toContain('clearLocalRuntimeConfig')
    expect(shellSource).toContain('createProductSettingsDraft')
    expect(shellSource).toContain('toLocalRuntimeConfigInput')
  })

  it('lets users test draft AI and TTS credentials from the clean product entry', () => {
    const shellSource = readFileSync(join(productShellRoot, 'ProductShell.tsx'), 'utf8')

    expect(shellSource).toContain('checkProductAIConnection')
    expect(shellSource).toContain('checkProductTTSConnection')
    expect(shellSource).toContain('connectionChecks')
    expect(shellSource).toContain('aria-label="Connection checks"')
    expect(shellSource).toContain('测试 AI 连接')
    expect(shellSource).toContain('测试 TTS 连接')
    expect(shellSource).toContain('connectionCheckRunning')
  })

  it('ships a dedicated Live2D browser smoke entry instead of counting fallback presentation as renderer proof', () => {
    const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as {
      scripts?: Record<string, string>
      devDependencies?: Record<string, string>
    }
    const live2dSmokePath = join(process.cwd(), 'tests', 'integration', 'live2dSmoke.test.ts')
    const live2dSmokeSource = readFileSync(live2dSmokePath, 'utf8')

    expect(existsSync(live2dSmokePath)).toBe(true)
    expect(packageJson.scripts?.['test:smoke']).toContain('test:smoke:live2d')
    expect(packageJson.scripts?.['test:smoke:live2d']).toContain('tests/integration/live2dSmoke.test.ts')
    expect(packageJson.scripts?.['test:smoke:live2d']).toContain('--browser')
    expect(packageJson.devDependencies?.['@vitest/browser-playwright']).toBeDefined()
    expect(packageJson.devDependencies?.playwright).toBeDefined()
    expect(live2dSmokeSource).toContain('assertCanvasHasVisiblePixels')
    expect(live2dSmokeSource).toContain('preserveDrawingBuffer: true')
  })

  it('normalizes product settings drafts when the AI provider changes', () => {
    const shellSource = readFileSync(join(productShellRoot, 'ProductShell.tsx'), 'utf8')

    expect(shellSource).toContain('updateProductSettingsDraft')
    expect(shellSource).not.toContain("setSettingsDraft((draft) => ({ ...draft, [key]: value }))")
  })

  it('guards product actions synchronously before React rerenders disabled controls', () => {
    const shellSource = readFileSync(join(productShellRoot, 'ProductShell.tsx'), 'utf8')

    expect(shellSource).toContain('productActionInFlightRef')
    expect(shellSource).toContain('beginProductAction')
    expect(shellSource).toContain('isProductActionBlocked')
    expect(shellSource).toContain('connectionCheckRunningRef.current')
  })

  it('exposes the real feed loop through LocalBrain instead of local UI state', () => {
    const shellSource = readFileSync(join(productShellRoot, 'ProductShell.tsx'), 'utf8')
    const snapshotSource = readFileSync(join(productShellRoot, 'productSnapshot.ts'), 'utf8')

    expect(shellSource).toContain('feedPosts')
    expect(shellSource).toContain('loadProductSnapshot')
    expect(snapshotSource).toContain('storage.feedPosts.list()')
    expect(shellSource).toContain('publishFeedFromEvent')
    expect(shellSource).toContain('likeFeedPost')
    expect(shellSource).toContain('aria-label="feed"')
    expect(shellSource).toContain('FeedPost')
  })

  it('lets users dismiss proactive prompts and her-day events through LocalBrain', () => {
    const shellSource = readFileSync(join(productShellRoot, 'ProductShell.tsx'), 'utf8')

    expect(shellSource).toContain('dismissProactiveCandidate')
    expect(shellSource).toContain('dismissHerDayEvent')
    expect(shellSource).toContain('snapshot.prompt.canDismiss')
    expect(shellSource).toContain('canDismissDayEvent')
    expect(shellSource).toContain('忽略通知')
    expect(shellSource).toContain('忽略这件事')
  })

  it('exposes memory and relationship state through core storage and LocalBrain deletion', () => {
    const shellSource = readFileSync(join(productShellRoot, 'ProductShell.tsx'), 'utf8')
    const snapshotSource = readFileSync(join(productShellRoot, 'productSnapshot.ts'), 'utf8')

    expect(shellSource).toContain('memories')
    expect(snapshotSource).toContain('storage.memories.list()')
    expect(shellSource).toContain('relationship')
    expect(snapshotSource).toContain('storage.relationship.get()')
    expect(shellSource).toContain('forgetMemory')
    expect(shellSource).toContain('aria-label="memory"')
    expect(shellSource).toContain('aria-label="relationship"')
    expect(snapshotSource).toContain('RelationshipState')
  })

  it('shows message-level presentation evidence from ReplyPresentation records', () => {
    const shellSource = readFileSync(join(productShellRoot, 'ProductShell.tsx'), 'utf8')

    expect(shellSource).toContain('presentationsById')
    expect(shellSource).toContain('message.presentationId')
    expect(shellSource).toContain('formatProductPresentationVoice')
    expect(shellSource).toContain('formatProductPresentationLive2D')
    expect(shellSource).toContain('formatProductPresentationMouth')
    expect(shellSource).toContain('message-presentation')
  })

  it('exposes message-level voice replay and resynthesis through the real product voice actions', () => {
    const shellSource = readFileSync(join(productShellRoot, 'ProductShell.tsx'), 'utf8')
    const runtimeSource = readFileSync(join(productShellRoot, 'productRuntime.ts'), 'utf8')

    expect(runtimeSource).toContain('audioPlayer')
    expect(shellSource).toContain('replayProductPresentationVoice')
    expect(shellSource).toContain('synthesizeProductPresentationVoice')
    expect(shellSource).toContain('canReplayProductPresentationVoice')
    expect(shellSource).toContain('canSynthesizeProductPresentationVoice')
    expect(shellSource).toContain('重播语音')
    expect(shellSource).toContain('补生成语音')
  })

  it('exposes PromptLog and presentation evidence in the clean product entry', () => {
    const shellSource = readFileSync(join(productShellRoot, 'ProductShell.tsx'), 'utf8')
    const snapshotSource = readFileSync(join(productShellRoot, 'productSnapshot.ts'), 'utf8')

    expect(shellSource).toContain('promptLogs')
    expect(snapshotSource).toContain('storage.promptLogs.list()')
    expect(shellSource).toContain('buildProductRuntimeEvidence')
    expect(shellSource).toContain('selectRecentProductPromptLogs')
    expect(shellSource).toContain('aria-label="runtime evidence"')
    expect(shellSource).toContain('aria-label="prompt logs"')
    expect(shellSource).toContain('formatPromptLogDuration')
  })

  it('exposes action-decision evidence in the clean product entry', () => {
    const shellSource = readFileSync(join(productShellRoot, 'ProductShell.tsx'), 'utf8')
    const snapshotSource = readFileSync(join(productShellRoot, 'productSnapshot.ts'), 'utf8')

    expect(snapshotSource).toContain('storage.actionDecisionLogs.list()')
    expect(shellSource).toContain('actionDecisionLogs')
    expect(shellSource).toContain('actionDecisionLogs: snapshot.actionDecisionLogs')
    expect(shellSource).toContain('aria-label="action decision logs"')
    expect(shellSource).toContain('行动决策中枢')
  })

  it('shows a real core-loop checklist computed from stored product evidence', () => {
    const shellSource = readFileSync(join(productShellRoot, 'ProductShell.tsx'), 'utf8')

    expect(shellSource).toContain('buildProductCoreLoopChecklist')
    expect(shellSource).toContain('coreLoopChecklist')
    expect(shellSource).toContain('aria-label="core loop checklist"')
    expect(shellSource).toContain('item.status')
  })

  it('runs automatic proactive interval checks from the clean product entry when real AI is available', () => {
    const shellSource = readFileSync(join(productShellRoot, 'ProductShell.tsx'), 'utf8')

    expect(shellSource).toContain('automaticSchedulerPollMs')
    expect(shellSource).toMatch(/runtime\.brain\s*\?\s*window\.setInterval/)
    expect(shellSource).toContain("runScheduler('interval')")
    expect(shellSource).toContain('window.clearInterval')
  })

  it('does not depend on mock clients, memory lab, or scripted route/demo machinery', () => {
    const shellSources = ['main.tsx', 'ProductShell.tsx', 'productRuntime.ts']
      .map((fileName) => readFileSync(join(productShellRoot, fileName), 'utf8'))
      .join('\n')

    expect(shellSources).not.toMatch(/MockAIClient|memory-lab|MemoryLab|seed|scripted|scenario|demo/i)
    expect(shellSources).not.toContain('../App')
  })
})
