import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const memoryLabRoot = join(process.cwd(), 'src', 'memory-lab')
const readmePath = join(process.cwd(), 'README.md')

describe('Memory Lab real-chain boundary', () => {
  it('does not ship standalone model clients or selector engines outside the LocalBrain lab runtime', () => {
    expect(existsSync(join(memoryLabRoot, 'memoryLabDeepSeek.ts'))).toBe(false)
    expect(existsSync(join(memoryLabRoot, 'memoryLabEngine.ts'))).toBe(false)
  })

  it('renders through the real lab runtime instead of legacy import/key hooks', () => {
    const pageSource = readFileSync(join(memoryLabRoot, 'MemoryLab.tsx'), 'utf8')

    expect(pageSource).toContain('createMemoryLabRuntime')
    expect(pageSource).not.toMatch(/memoryLabDeepSeek|memoryLabEngine|requestMemoryLabTurn/)
    expect(pageSource).not.toContain('DeepSeek API Key')
    expect(pageSource).not.toContain('导入')
  })

  it('documents Memory Lab as a real LocalBrain diagnostic surface instead of a standalone payload demo', () => {
    const readme = readFileSync(readmePath, 'utf8')

    expect(readme).toContain('src/memory-lab')
    expect(readme).toContain('隔离真实链路诊断台')
    expect(readme).toContain('LocalBrain')
    expect(readme).toContain('不能保留绕过 `LocalBrain` 的独立模型请求路径')
    expect(readme).not.toContain('角色记忆候选实验层')
    expect(readme).not.toContain('只生成可解释 AI payload')
  })

  it('documents real AI smoke as covering proactive session continuation, not only opening', () => {
    const readme = readFileSync(readmePath, 'utf8')

    expect(readme).toContain('tick -> proactive_teaser -> openProactiveCandidate -> receiveProactiveMessage')
    expect(readme).toContain('主动会话续聊')
    expect(readme).toContain('continue_proactive_chat')
    expect(readme).not.toContain('tick -> proactive_teaser -> openProactiveCandidate -> proactive_session')
  })
})
