import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import TTSChatDemo from '../../src/tts-chat-demo/TTSChatDemo'
import { ttsChatDemoStyles, type TTSChatDemoConfig } from '../../src/tts-chat-demo/shared'

describe('TTSChatDemo', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('loads voices, sends chat history, and renders generated audio', async () => {
    const user = userEvent.setup()
    const config: TTSChatDemoConfig = {
      voices: [
        {
          id: 'voice-a',
          label: 'Voice A',
          description: '测试声线',
        },
      ],
      styles: ttsChatDemoStyles,
      defaults: {
        voiceId: 'voice-a',
        styleId: 'tired',
      },
      configured: {
        deepseek: true,
        minimax: true,
      },
      model: {
        deepseek: 'deepseek-test',
        minimax: 'speech-2.8-hd',
      },
    }
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/config')) {
        return jsonResponse(config)
      }
      if (url.endsWith('/reply')) {
        return jsonResponse({
          assistantText: '算了，说到底还是那句话。',
          spokenText: '(sighs) 算了，说到底还是那句话。',
          style: ttsChatDemoStyles.find((style) => style.id === 'tired'),
          voice: config.voices[0],
          audio: {
            mimeType: 'audio/mpeg',
            base64: 'SUQz',
            durationMs: 1000,
          },
          timings: {
            aiMs: 10,
            ttsMs: 20,
            totalMs: 30,
          },
        })
      }
      throw new Error(`Unexpected fetch ${url}`)
    })
    globalThis.fetch = fetchMock as typeof fetch

    render(<TTSChatDemo />)

    expect(await screen.findByText('可以开始')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Voice A')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('输入消息'))
    await user.type(screen.getByLabelText('输入消息'), '测试一下')
    await user.click(screen.getByRole('button', { name: '发送并生成语音' }))

    expect(await screen.findByText('算了，说到底还是那句话。')).toBeInTheDocument()
    expect(screen.getByText('(sighs) 算了，说到底还是那句话。')).toBeInTheDocument()
    expect(within(screen.getByLabelText('Conversation')).getByText(/10ms AI/)).toBeInTheDocument()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
  })
})

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
    },
  })
}
