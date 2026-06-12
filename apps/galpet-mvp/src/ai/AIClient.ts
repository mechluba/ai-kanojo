import type {
  AIReplyOutput,
  DayPlanningOutput,
  FeedPostOutput,
  MemoryExtractionOutput,
  PassiveReplyPlanOutput,
  ProactiveSessionOutput,
  ProactiveTeaserOutput,
} from './schemas'

export type AIChatMessage = {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export type GenerateReplyInput = {
  systemPrompt: string
  messages: AIChatMessage[]
}

export type PlanPassiveReplyInput = {
  systemPrompt: string
  messages: AIChatMessage[]
}

export type ExtractMemoriesInput = {
  systemPrompt: string
  messages: AIChatMessage[]
}

export type PlanHerDayInput = {
  systemPrompt: string
  messages: AIChatMessage[]
}

export type GenerateProactiveTeaserInput = {
  systemPrompt: string
  messages: AIChatMessage[]
}

export type GenerateProactiveSessionInput = {
  systemPrompt: string
  messages: AIChatMessage[]
}

export type GenerateFeedPostInput = {
  systemPrompt: string
  messages: AIChatMessage[]
}

export type GenerateFeedBackflowInput = {
  systemPrompt: string
  messages: AIChatMessage[]
}

export type AIClient = {
  planPassiveReply?(input: PlanPassiveReplyInput): Promise<PassiveReplyPlanOutput>
  generateReply(input: GenerateReplyInput): Promise<AIReplyOutput>
  extractMemories?(input: ExtractMemoriesInput): Promise<MemoryExtractionOutput>
  planHerDay(input: PlanHerDayInput): Promise<DayPlanningOutput>
  generateProactiveTeaser(input: GenerateProactiveTeaserInput): Promise<ProactiveTeaserOutput>
  generateProactiveSession(input: GenerateProactiveSessionInput): Promise<ProactiveSessionOutput>
  generateFeedPost(input: GenerateFeedPostInput): Promise<FeedPostOutput>
  generateFeedBackflow(input: GenerateFeedBackflowInput): Promise<AIReplyOutput>
}
