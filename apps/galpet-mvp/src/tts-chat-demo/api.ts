import {
  ttsChatDemoApiPrefix,
  type TTSChatDemoConfig,
  type TTSChatDemoRequest,
  type TTSChatDemoResponse,
} from './shared'

export async function loadTTSChatDemoConfig(): Promise<TTSChatDemoConfig> {
  const response = await fetch(`${ttsChatDemoApiPrefix}/config`)
  if (!response.ok) {
    throw new Error(await readErrorMessage(response))
  }
  return await response.json() as TTSChatDemoConfig
}

export async function requestTTSChatDemoReply(input: TTSChatDemoRequest): Promise<TTSChatDemoResponse> {
  const response = await fetch(`${ttsChatDemoApiPrefix}/reply`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(input),
  })
  if (!response.ok) {
    throw new Error(await readErrorMessage(response))
  }
  return await response.json() as TTSChatDemoResponse
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json() as unknown
    if (body && typeof body === 'object') {
      const message = (body as { error?: { message?: unknown } }).error?.message
      if (typeof message === 'string' && message.trim()) {
        return message
      }
    }
  } catch {
    // Ignore malformed provider error bodies.
  }
  return `Request failed with status ${response.status}`
}
