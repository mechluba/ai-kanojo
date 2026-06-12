let sequence = 0

export function createId(prefix: string): string {
  sequence += 1
  return `${prefix}_${sequence.toString().padStart(6, '0')}`
}
