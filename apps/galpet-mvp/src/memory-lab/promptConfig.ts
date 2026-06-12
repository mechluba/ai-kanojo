import {
  defaultRuntimePromptConfig,
  normalizeRuntimePromptConfig,
  type RuntimePromptConfig,
} from '../brain/PromptConfig'

const memoryLabPromptConfigStorageKey = 'galpet.memoryLab.promptConfig.v1'

export function loadMemoryLabPromptConfig(): RuntimePromptConfig {
  if (typeof localStorage === 'undefined') {
    return defaultRuntimePromptConfig
  }
  try {
    const raw = localStorage.getItem(memoryLabPromptConfigStorageKey)
    if (!raw) {
      return defaultRuntimePromptConfig
    }
    return normalizeRuntimePromptConfig(JSON.parse(raw) as Partial<RuntimePromptConfig>)
  } catch {
    return defaultRuntimePromptConfig
  }
}

export function saveMemoryLabPromptConfig(config: RuntimePromptConfig): void {
  if (typeof localStorage === 'undefined') {
    return
  }
  localStorage.setItem(memoryLabPromptConfigStorageKey, JSON.stringify(normalizeRuntimePromptConfig(config)))
}
