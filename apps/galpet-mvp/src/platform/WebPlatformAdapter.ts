import type { HerDayEvent, ProactiveCandidate } from '../domain/types'
import type { InAppPromptView, PlatformAdapter, SelectInAppPromptInput } from './PlatformAdapter'

const fallbackPromptBody = '她有件事想告诉你。'

export class WebPlatformAdapter implements PlatformAdapter {
  selectInAppPrompt(input: SelectInAppPromptInput): InAppPromptView | undefined {
    const eventsById = new Map(input.events.map((event) => [event.id, event]))
    const candidate = selectVisibleCandidate(input.candidates, eventsById)
    if (!candidate) {
      return undefined
    }

    const event = eventsById.get(candidate.eventId)
    return toInAppPrompt(candidate, event, input.heroineName ?? '海子姐')
  }
}

function selectVisibleCandidate(
  candidates: ProactiveCandidate[],
  eventsById: Map<string, HerDayEvent>,
): ProactiveCandidate | undefined {
  return selectNewestByStatus(candidates, eventsById, 'shown') ?? selectNewestByStatus(candidates, eventsById, 'opened')
}

function selectNewestByStatus(
  candidates: ProactiveCandidate[],
  eventsById: Map<string, HerDayEvent>,
  status: ProactiveCandidate['status'],
): ProactiveCandidate | undefined {
  return candidates
    .filter((candidate) => candidate.status === status)
    .filter((candidate) => isPromptEventLive(eventsById.get(candidate.eventId)))
    .toSorted((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())[0]
}

function isPromptEventLive(event: HerDayEvent | undefined): boolean {
  return event?.status === 'active' || event?.status === 'planned'
}

function toInAppPrompt(candidate: ProactiveCandidate, event: HerDayEvent | undefined, heroineName: string): InAppPromptView {
  const prompt: InAppPromptView = {
    id: `prompt_${candidate.id}`,
    channel: 'in_app',
    candidateId: candidate.id,
    eventId: candidate.eventId,
    heroineName,
    status: candidate.status === 'opened' ? 'opened' : 'shown',
    title: event?.title ?? candidate.eventId,
    body: candidate.teaser ?? fallbackPromptBody,
    reason: candidate.reason,
    createdAt: candidate.createdAt,
    deepLink: {
      route: `galpet://proactive/candidates/${candidate.id}`,
      candidateId: candidate.id,
      eventId: candidate.eventId,
    },
    canOpen: candidate.status !== 'opened',
    canDismiss: candidate.status === 'shown',
  }

  if (candidate.why) {
    prompt.explanation = { ...candidate.why }
  }

  return prompt
}
