import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'

import { loadTTSChatDemoConfig, requestTTSChatDemoReply } from './api'
import type { ChatMessage, TTSChatDemoConfig, TTSStyleId } from './shared'

type DemoMessage = ChatMessage & {
  id: string
  spokenText?: string
  audioUrl?: string
  styleLabel?: string
  timingText?: string
}

const initialMessage: DemoMessage = {
  id: 'welcome',
  role: 'assistant',
  content: '发一句话过来，我会先用 DeepSeek 回答，再把回复改写成适合 MiniMax 朗读的版本。',
}

export default function TTSChatDemo() {
  const [config, setConfig] = useState<TTSChatDemoConfig>()
  const [selectedVoiceId, setSelectedVoiceId] = useState('')
  const [selectedStyleId, setSelectedStyleId] = useState<TTSStyleId>('tired')
  const [messages, setMessages] = useState<DemoMessage[]>([initialMessage])
  const [composerText, setComposerText] = useState('A处的最忠实粉丝都可能没用过多少大模型，用的大模型越多越不屌A处')
  const [statusText, setStatusText] = useState('读取配置中')
  const [isSending, setIsSending] = useState(false)
  const [errorText, setErrorText] = useState('')
  const conversationRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    void loadTTSChatDemoConfig()
      .then((nextConfig) => {
        if (cancelled) {
          return
        }
        setConfig(nextConfig)
        setSelectedVoiceId(nextConfig.defaults.voiceId)
        setSelectedStyleId(nextConfig.defaults.styleId)
        setStatusText(toConfigStatus(nextConfig))
      })
      .catch((error) => {
        if (!cancelled) {
          setStatusText('配置读取失败')
          setErrorText(toErrorText(error))
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const conversation = conversationRef.current
    if (!conversation) {
      return
    }
    if (typeof conversation.scrollTo === 'function') {
      conversation.scrollTo({ top: conversation.scrollHeight, behavior: 'smooth' })
    } else {
      conversation.scrollTop = conversation.scrollHeight
    }
  }, [messages])

  const selectedStyle = useMemo(
    () => config?.styles.find((style) => style.id === selectedStyleId),
    [config, selectedStyleId],
  )
  const selectedVoice = useMemo(
    () => config?.voices.find((voice) => voice.id === selectedVoiceId),
    [config, selectedVoiceId],
  )
  const canSend = Boolean(
    config?.configured.deepseek
    && config.configured.minimax
    && selectedVoiceId
    && composerText.trim()
    && !isSending,
  )

  async function sendMessage(event: FormEvent) {
    event.preventDefault()
    const text = composerText.trim()
    if (!text || !config || !selectedVoiceId) {
      return
    }

    const userMessage: DemoMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
    }
    const nextMessages = [...messages.filter((message) => message.id !== 'welcome'), userMessage]
    setMessages(nextMessages)
    setComposerText('')
    setErrorText('')
    setIsSending(true)
    setStatusText('DeepSeek 改写中')

    try {
      const response = await requestTTSChatDemoReply({
        messages: nextMessages.map(({ role, content }) => ({ role, content })),
        voiceId: selectedVoiceId,
        styleId: selectedStyleId,
      })
      const audioUrl = `data:${response.audio.mimeType};base64,${response.audio.base64}`
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: response.assistantText,
          spokenText: response.spokenText,
          audioUrl,
          styleLabel: response.style.label,
          timingText: `${response.timings.aiMs}ms AI / ${response.timings.ttsMs}ms TTS`,
        },
      ])
      setStatusText('已生成语音')
    } catch (error) {
      setErrorText(toErrorText(error))
      setStatusText('生成失败')
      setComposerText(text)
    } finally {
      setIsSending(false)
    }
  }

  return (
    <main className="tts-demo-shell">
      <section className="tts-demo-control-panel" aria-label="TTS controls">
        <div className="tts-demo-brand">
          <span>TTS Chat Demo</span>
          <strong>DeepSeek + MiniMax</strong>
        </div>

        <label className="tts-demo-field">
          <span>MiniMax 声线</span>
          <select
            value={selectedVoiceId}
            onChange={(event) => setSelectedVoiceId(event.target.value)}
            disabled={!config || config.voices.length === 0}
          >
            {config?.voices.map((voice) => (
              <option key={voice.id} value={voice.id}>{voice.label}</option>
            ))}
          </select>
        </label>

        <label className="tts-demo-field">
          <span>感情</span>
          <select
            value={selectedStyleId}
            onChange={(event) => setSelectedStyleId(event.target.value as TTSStyleId)}
            disabled={!config}
          >
            {config?.styles.map((style) => (
              <option key={style.id} value={style.id}>{style.label}</option>
            ))}
          </select>
        </label>

        <div className="tts-demo-selection" aria-label="Selected voice and style">
          <p>{selectedVoice?.description ?? '等待声线配置'}</p>
          <p>{selectedStyle?.description ?? '等待感情配置'}</p>
          <dl>
            <div>
              <dt>DeepSeek</dt>
              <dd>{config?.configured.deepseek ? config.model.deepseek : '未配置'}</dd>
            </div>
            <div>
              <dt>MiniMax</dt>
              <dd>{config?.configured.minimax ? config.model.minimax : '未配置'}</dd>
            </div>
          </dl>
        </div>

        <div className="tts-demo-status" data-state={errorText ? 'error' : 'ready'}>
          <span>{statusText}</span>
          {errorText ? <p>{errorText}</p> : null}
        </div>
      </section>

      <section className="tts-demo-chat-panel" aria-label="TTS chat">
        <div ref={conversationRef} className="tts-demo-conversation" aria-label="Conversation">
          {messages.map((message) => (
            <article key={message.id} className={`tts-demo-message tts-demo-message-${message.role}`}>
              <div className="tts-demo-message-meta">
                <span>{message.role === 'user' ? '你' : 'AI'}</span>
                {message.styleLabel ? <span>{message.styleLabel}</span> : null}
                {message.timingText ? <span>{message.timingText}</span> : null}
              </div>
              <p>{message.content}</p>
              {message.spokenText ? (
                <div className="tts-demo-spoken">
                  <span>spokenText</span>
                  <p>{message.spokenText}</p>
                </div>
              ) : null}
              {message.audioUrl ? (
                <audio controls preload="metadata" src={message.audioUrl} />
              ) : null}
            </article>
          ))}
          {isSending ? (
            <article className="tts-demo-message tts-demo-message-assistant tts-demo-message-pending">
              <div className="tts-demo-message-meta">
                <span>AI</span>
                <span>生成中</span>
              </div>
              <p>正在改写和合成语音。</p>
            </article>
          ) : null}
        </div>

        <form className="tts-demo-composer" onSubmit={sendMessage}>
          <label htmlFor="tts-demo-input">输入消息</label>
          <textarea
            id="tts-demo-input"
            rows={3}
            value={composerText}
            onChange={(event) => setComposerText(event.target.value)}
            placeholder="输入要对 AI 说的话"
          />
          <button type="submit" disabled={!canSend}>
            {isSending ? '生成中' : '发送并生成语音'}
          </button>
        </form>
      </section>
    </main>
  )
}

function toConfigStatus(config: TTSChatDemoConfig): string {
  if (!config.configured.deepseek && !config.configured.minimax) {
    return 'DeepSeek 和 MiniMax 未配置'
  }
  if (!config.configured.deepseek) {
    return 'DeepSeek 未配置'
  }
  if (!config.configured.minimax) {
    return 'MiniMax 未配置'
  }
  if (config.voices.length === 0) {
    return '未配置 MiniMax 声线'
  }
  return '可以开始'
}

function toErrorText(error: unknown): string {
  return error instanceof Error ? error.message : '未知错误'
}
