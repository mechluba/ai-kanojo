import type { HerDayEvent, HeroineLifeState, RelationshipState } from '../domain/types'

export class HeroineLifeStateResolver {
  resolve(input: {
    now: string
    dayEvents: HerDayEvent[]
    relationship: RelationshipState
    previousState?: HeroineLifeState
  }): HeroineLifeState {
    const activeEvent = selectActiveEvent(input.dayEvents, input.now)
    const baseState = activeEvent
      ? buildActiveEventState({ ...input, activeEvent })
      : buildIdleState(input)

    return applySuppressionRecovery({
      now: input.now,
      state: baseState,
      previousState: input.previousState,
    })
  }
}

function buildIdleState(input: {
  now: string
  relationship: RelationshipState
  previousState?: HeroineLifeState
}): HeroineLifeState {
      const previousWasIdle = !input.previousState?.activeEventId
      return {
        id: 'life_state_current',
        currentActivity: '安静待机',
        location: 'room',
        mood: input.relationship.mood,
        energy: quietHour(input.now) ? 'low' : 'normal',
        bodyState: 'unknown',
        availability: quietHour(input.now) ? 'quiet' : 'available',
        contextIds: [],
        mediaIntents: [],
        enteredAt: previousWasIdle ? input.previousState?.enteredAt ?? input.now : input.now,
        updatedAt: input.now,
        ...(input.previousState ? { previousStateId: input.previousState.id } : {}),
        transitionReason: previousWasIdle ? 'idle_continues' : 'idle',
        ...(input.previousState?.lastInteractionAt ? { lastInteractionAt: input.previousState.lastInteractionAt } : {}),
        ...(input.previousState?.recentInteractionIds ? { recentInteractionIds: input.previousState.recentInteractionIds } : {}),
        emotionalValence: inferMoodValence(input.relationship.mood),
        proactiveDesire: quietHour(input.now) ? 0.08 : 0.22,
        origin: 'runtime_chat',
        originDetail: 'No active heroine day event',
        createdBy: 'HeroineLifeStateResolver',
      }
}

function buildActiveEventState(input: {
  now: string
  activeEvent: HerDayEvent
  relationship: RelationshipState
  previousState?: HeroineLifeState
}): HeroineLifeState {
    const activeEvent = input.activeEvent
    const previousActiveEventId = input.previousState?.activeEventId
    const continuesSameEvent = previousActiveEventId === activeEvent.id
    const transitionReason = continuesSameEvent
      ? 'day_event_continues'
      : previousActiveEventId
        ? 'day_event_changed'
        : 'day_event_started'

    return {
      id: 'life_state_current',
      currentActivity: activeEvent.title,
      location: inferLocation(activeEvent),
      mood: activeEvent.mood || input.relationship.mood,
      energy: inferEnergy(activeEvent, input.now),
      bodyState: inferBodyState(activeEvent),
      availability: inferAvailability(activeEvent, input.now),
      activeEventId: activeEvent.id,
      contextIds: [activeEvent.id, ...activeEvent.memoryAnchors],
      mediaIntents: activeEvent.mediaIntents,
      enteredAt: continuesSameEvent ? input.previousState?.enteredAt ?? input.now : input.now,
      updatedAt: input.now,
      ...(input.previousState ? { previousStateId: input.previousState.id } : {}),
      transitionReason,
      ...(input.previousState?.lastInteractionAt ? { lastInteractionAt: input.previousState.lastInteractionAt } : {}),
      ...(input.previousState?.recentInteractionIds ? { recentInteractionIds: input.previousState.recentInteractionIds } : {}),
      emotionalValence: inferMoodValence(activeEvent.mood || input.relationship.mood),
      proactiveDesire: inferProactiveDesire(activeEvent, input.now),
      origin: activeEvent.origin ?? 'unknown_legacy',
      ...(activeEvent.originDetail ? { originDetail: activeEvent.originDetail } : {}),
      ...(activeEvent.sourceRunId ? { sourceRunId: activeEvent.sourceRunId } : {}),
      createdBy: 'HeroineLifeStateResolver',
    }
}

function applySuppressionRecovery(input: {
  now: string
  state: HeroineLifeState
  previousState?: HeroineLifeState
}): HeroineLifeState {
  const suppressedUntil = input.previousState?.suppressedUntil
  if (!suppressedUntil) {
    return input.state
  }
  const suppressionActive = Date.parse(input.now) < Date.parse(suppressedUntil)
  if (suppressionActive) {
    return {
      ...input.state,
      mood: input.previousState?.mood ?? input.state.mood,
      availability: 'quiet',
      enteredAt: input.previousState?.enteredAt ?? input.state.enteredAt,
      transitionReason: 'suppression_continues',
      suppressedUntil,
      emotionalValence: input.previousState?.emotionalValence ?? 0.35,
      proactiveDesire: input.previousState?.proactiveDesire ?? 0.12,
      originDetail: input.state.originDetail ?? 'Suppressed proactive contact is still cooling down',
    }
  }
  return {
    ...input.state,
    transitionReason: 'recovered_from_suppression',
    emotionalValence: Math.max(input.state.emotionalValence ?? 0.5, (input.previousState?.emotionalValence ?? 0.35) + 0.18),
    proactiveDesire: Math.max(input.state.proactiveDesire ?? 0.24, (input.previousState?.proactiveDesire ?? 0.12) + 0.18),
  }
}

function selectActiveEvent(events: HerDayEvent[], now: string): HerDayEvent | undefined {
  const nowMs = Date.parse(now)
  return events
    .filter((event) => event.status === 'active' || event.status === 'planned')
    .filter((event) => Date.parse(event.timeWindow.start) <= nowMs && Date.parse(event.timeWindow.end) >= nowMs)
    .sort((left, right) => Date.parse(right.timeWindow.start) - Date.parse(left.timeWindow.start))[0]
}

function inferLocation(event: HerDayEvent): string {
  if (event.location?.trim()) {
    return event.location.trim()
  }
  const locationTag = event.tags.find((tag) => tag.startsWith('location:'))
  if (locationTag) {
    return locationTag.slice('location:'.length)
  }
  const text = `${event.title} ${event.summary}`
  if (/甜品店|咖啡|cafe/i.test(text)) {
    return 'dessert_shop'
  }
  if (/学校|教室|社团|戏剧部/.test(text)) {
    return 'school'
  }
  if (/散步|公园|街/.test(text)) {
    return 'outside'
  }
  return 'room'
}

function inferEnergy(event: HerDayEvent, now: string): HeroineLifeState['energy'] {
  const bodyState = inferBodyState(event)
  if (quietHour(now) && (bodyState === 'fragile' || bodyState === 'tired')) {
    return 'low'
  }
  if (event.tags.includes('energy:high') || event.mood === 'bright') {
    return 'normal'
  }
  if (event.tags.includes('energy:low') || event.tags.includes('body:tired') || event.mood === 'tired') {
    return 'low'
  }
  return 'normal'
}

function inferBodyState(event: HerDayEvent): HeroineLifeState['bodyState'] {
  if (event.tags.includes('body:fragile')) {
    return 'fragile'
  }
  if (event.tags.includes('body:tired')) {
    return 'tired'
  }
  if (event.tags.includes('body:okay')) {
    return 'okay'
  }
  return 'unknown'
}

function inferAvailability(event: HerDayEvent, now: string): HeroineLifeState['availability'] {
  if (event.availability) {
    return event.availability
  }
  const bodyState = inferBodyState(event)
  if (quietHour(now) && (bodyState === 'fragile' || bodyState === 'tired')) {
    return 'quiet'
  }
  if (event.interruptionRisk >= 0.75) {
    return 'busy'
  }
  if (event.contactDesire >= 0.55 && event.interruptionRisk <= 0.45) {
    return 'available'
  }
  return 'quiet'
}

function inferMoodValence(mood: string): number {
  if (/bright|playful|happy|gentle|shy|开心|明亮|温柔/.test(mood)) {
    return 0.68
  }
  if (/low|sad|upset|tired|难过|低落|疲/.test(mood)) {
    return 0.34
  }
  return 0.5
}

function inferProactiveDesire(event: HerDayEvent, now: string): number {
  const quietPenalty = quietHour(now) ? 0.18 : 0
  return clamp(event.contactDesire - event.interruptionRisk * 0.35 - quietPenalty, 0.04, 0.92)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number(value.toFixed(3))))
}

function quietHour(now: string): boolean {
  const hour = new Date(now).getUTCHours()
  return hour >= 23 || hour < 7
}
