import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

describe('DeepSeek/Ark real smoke boundary', () => {
  it('requires the user-message reply smoke flow to assert passive action-decision evidence', () => {
    const smokeSource = readFileSync(join(process.cwd(), 'tests', 'integration', 'deepseekSmoke.test.ts'), 'utf8')

    expect(smokeSource).toContain("it('runs a real action-decision-backed LocalBrain user-message reply flow'")
    expect(smokeSource).toContain("phase: 'passive_reply'")
    expect(smokeSource).toContain("action: 'reply_text'")
    expect(smokeSource).toContain("toolName: 'reply'")
    expect(smokeSource).toContain('targetIds: expect.arrayContaining([userMessage.id])')
  })

  it('requires the proactive smoke flow to assert action-decision show and open evidence', () => {
    const smokeSource = readFileSync(join(process.cwd(), 'tests', 'integration', 'deepseekSmoke.test.ts'), 'utf8')

    expect(smokeSource).toContain('storage.actionDecisionLogs.list()')
    expect(smokeSource).toContain('show_proactive_teaser')
    expect(smokeSource).toContain('open_proactive_chat')
    expect(smokeSource).toContain("phase: 'proactive_tick'")
    expect(smokeSource).toContain("phase: 'proactive_open'")
  })

  it('requires the proactive smoke flow to continue the opened session through action-decision evidence', () => {
    const smokeSource = readFileSync(join(process.cwd(), 'tests', 'integration', 'deepseekSmoke.test.ts'), 'utf8')

    expect(smokeSource).toContain('receiveProactiveMessage')
    expect(smokeSource).toContain("phase: 'proactive_continue'")
    expect(smokeSource).toContain("action: 'continue_proactive_chat'")
    expect(smokeSource).toContain("toolName: 'continue_proactive_chat'")
  })
})
