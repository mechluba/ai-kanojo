const SECRET_PATTERNS = [
  /sk-[A-Za-z0-9]{8,}/g,
  /ark-[A-Za-z0-9-]{8,}/g,
  /3DCL[A-Za-z0-9_]{8,}/g,
  /S_m4Y[A-Za-z0-9]{4,}/g,
  /\b((?:app_?id|appid)\s*[:=]\s*["']?)\d{6,}/gi,
]

export function toSafeErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error
      ? [error.name, error.message].filter(Boolean).join(': ')
      : typeof error === 'string'
        ? error
        : 'Unknown error'

  const redacted = SECRET_PATTERNS.reduce((text, pattern) => {
    return text.replace(pattern, (...args: unknown[]) => {
      const prefix = typeof args[1] === 'string' ? args[1] : ''
      return prefix ? `${prefix}[redacted]` : '[redacted]'
    })
  }, raw)
  return redacted.slice(0, 500)
}
