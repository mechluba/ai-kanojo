export type AIRequestErrorCode =
  | 'http_error'
  | 'timeout'
  | 'network_error'
  | 'invalid_json'
  | 'invalid_response'
  | 'missing_base_url'
  | 'schema_error'

type AIRequestErrorOptions = {
  provider: string
  code: AIRequestErrorCode
  status?: number
  requestId?: string
  requestUrl?: string
  retryable: boolean
  cause?: unknown
}

export class AIRequestError extends Error {
  readonly provider: string
  readonly code: AIRequestErrorCode
  readonly status: number | undefined
  readonly requestId: string | undefined
  readonly requestUrl: string | undefined
  readonly retryable: boolean

  constructor(message: string, options: AIRequestErrorOptions) {
    super(message, { cause: options.cause })
    this.name = 'AIRequestError'
    this.provider = options.provider
    this.code = options.code
    this.status = options.status
    this.requestId = options.requestId
    this.requestUrl = options.requestUrl
    this.retryable = options.retryable
  }
}
