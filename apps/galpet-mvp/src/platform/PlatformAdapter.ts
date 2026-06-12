import type { HerDayEvent, ProactiveCandidate } from '../domain/types'

export type InAppPromptView = {
  id: string
  channel: 'in_app'
  candidateId: string
  eventId: string
  heroineName: string
  status: 'shown' | 'opened'
  title: string
  body: string
  reason: string
  explanation?: NonNullable<ProactiveCandidate['why']>
  createdAt: string
  deepLink: {
    route: string
    candidateId: string
    eventId: string
  }
  canOpen: boolean
  canDismiss: boolean
}

export type SelectInAppPromptInput = {
  candidates: ProactiveCandidate[]
  events: HerDayEvent[]
  heroineName?: string
}

export type PlatformAdapter = {
  selectInAppPrompt(input: SelectInAppPromptInput): InAppPromptView | undefined
}
