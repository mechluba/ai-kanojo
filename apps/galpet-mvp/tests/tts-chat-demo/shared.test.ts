import { describe, expect, it } from 'vitest'

import {
  allowedInterjectionTags,
  buildTTSRewriteSystemPrompt,
  getTTSStyle,
  normalizeSpokenText,
  ttsChatDemoStyles,
} from '../../src/tts-chat-demo/shared'

describe('TTS chat demo shared config', () => {
  it('keeps the tired style at normal speaking speed', () => {
    const style = getTTSStyle('tired')

    expect(style.label).toBe('疲惫摆烂')
    expect(style.speed).toBeGreaterThanOrEqual(0.9)
    expect(style.minimaxEmotion).toBe('sad')
    expect(style.recommendedTags).toContain('(sighs)')
  })

  it('builds a rewrite prompt that constrains interjection tags', () => {
    const prompt = buildTTSRewriteSystemPrompt(getTTSStyle('teasing'))

    expect(prompt).toContain('输出必须是 JSON 对象')
    expect(prompt).toContain('(chuckle)')
    expect(prompt).toContain(allowedInterjectionTags.join(' '))
  })

  it('removes unsupported parenthesized tags from spoken text', () => {
    expect(normalizeSpokenText('(whisper) (sighs) 算了')).toBe('(sighs) 算了')
  })

  it('defines unique style ids for the selector', () => {
    const ids = ttsChatDemoStyles.map((style) => style.id)

    expect(new Set(ids).size).toBe(ids.length)
  })
})
