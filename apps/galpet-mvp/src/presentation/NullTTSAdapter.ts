import type { SynthesizeSpeechInput, TTSAdapter, TTSResult } from './TTSAdapter'

export class NullTTSAdapter implements TTSAdapter {
  async synthesize(input: SynthesizeSpeechInput): Promise<TTSResult> {
    void input

    return {
      provider: 'null',
      status: 'skipped',
    }
  }
}
