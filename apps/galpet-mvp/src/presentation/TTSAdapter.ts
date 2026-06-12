export type SynthesizeSpeechInput = {
  messageId: string
  text: string
  voiceStyle: string
}

export type TTSResult = {
  provider: string
  status: 'ready' | 'failed' | 'skipped'
  requestId?: string
  audioBytes?: Uint8Array
  mimeType?: string
  durationMs?: number
  visemes?: Array<{ t: number; mouth: number; phoneme?: string }>
  error?: string
}

export type TTSAdapter = {
  synthesize(input: SynthesizeSpeechInput): Promise<TTSResult>
}
