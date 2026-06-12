import type {
  HerDayEvent,
  HeroineLifeState,
  DecisionFactor,
  DecisionFactorResult,
  ProactiveBlockedReason,
  ProactiveCandidate,
  ProactiveCandidateEvaluation,
  ProactiveDecisionDiagnostics,
  ProactiveDecisionReason,
  ProactiveScoreFactor,
  RelationshipState,
  UserProfile,
  UserScheduleItem,
} from '../domain/types'
import { defaultProactiveDecisionFactors } from './ProactiveDecisionFactors'

export type QuietHours =
  | { enabled: false }
  | {
      enabled: true
      startHour: number
      endHour: number
    }

export type ProactiveEngineInput = {
  now: string
  events: HerDayEvent[]
  relationship: RelationshipState
  recentCandidateCount: number
  recentIgnoredCount: number
  recentlyDismissedEventIds?: string[]
  recentlyCompletedEventIds?: string[]
  quietHours: QuietHours
  upcomingEventLeadMs?: number
  userProfile?: UserProfile
  userSchedule?: UserScheduleItem[]
  heroineLifeState?: HeroineLifeState
}

export type ProactiveEngineResult = {
  candidates: ProactiveCandidate[]
  bestCandidate?: ProactiveCandidate
  reason: ProactiveDecisionReason
  diagnostics?: ProactiveEngineDiagnostics
}

export type ProactiveEngineDiagnostics = ProactiveDecisionDiagnostics

export class ProactiveEngine {
  private readonly decisionFactors: DecisionFactor[]

  constructor(options?: { decisionFactors?: DecisionFactor[] }) {
    this.decisionFactors = [
      ...defaultProactiveDecisionFactors,
      ...(options?.decisionFactors ?? []),
    ]
  }

  evaluate(input: ProactiveEngineInput): ProactiveEngineResult {
    const baseEvaluations = input.events.map((event) => makeBaseEvaluation(event))
    if (input.events.length === 0) {
      return {
        candidates: [],
        reason: 'no_day_events',
        diagnostics: buildDiagnostics(input, [], 'no_day_events', 'no day events available for proactive contact', []),
      }
    }

    const eligibleEvents = input.events.filter((event) => isEventEligible(event, input.now, input.upcomingEventLeadMs))
    const ineligibleEvaluations = baseEvaluations
      .filter((evaluation) => !eligibleEvents.some((event) => event.id === evaluation.eventId))
      .map((evaluation) => blockEvaluation(evaluation, {
        factorId: 'event_window',
        label: '事件时间窗',
        reason: 'event is outside proactive lead/window',
      }))
    if (isQuietTime(input.now, input.quietHours)) {
      return {
        candidates: [],
        reason: 'quiet_hours',
        diagnostics: buildDiagnostics(
          input,
          eligibleEvents,
          'quiet_hours',
          'quiet hours blocked proactive contact',
          [
            ...ineligibleEvaluations,
            ...eligibleEvents.map((event) => blockEvaluation(makeBaseEvaluation(event), {
              factorId: 'quiet_hours',
              label: 'Quiet hours',
              reason: 'quiet hours blocked proactive contact',
            })),
          ],
        ),
      }
    }

    if (isUserSleeping(input.now, input.userProfile)) {
      return {
        candidates: [],
        reason: 'user_sleep_hours',
        diagnostics: buildDiagnostics(
          input,
          eligibleEvents,
          'user_sleep_hours',
          'user sleep hours blocked proactive contact',
          [
            ...ineligibleEvaluations,
            ...eligibleEvents.map((event) => blockEvaluation(makeBaseEvaluation(event), {
              factorId: 'user_sleep_hours',
              label: '用户睡眠时段',
              reason: 'user profile sleep hours blocked proactive contact',
            })),
          ],
        ),
      }
    }

    const busySchedule = findBusyUserSchedule(input.now, input.userSchedule ?? [])
    if (busySchedule) {
      return {
        candidates: [],
        reason: 'user_schedule_busy',
        diagnostics: buildDiagnostics(
          input,
          eligibleEvents,
          'user_schedule_busy',
          'user schedule is busy and blocked proactive contact',
          [
            ...ineligibleEvaluations,
            ...eligibleEvents.map((event) => blockEvaluation(makeBaseEvaluation(event), {
              factorId: 'user_schedule_busy',
              label: '用户忙碌日程',
              reason: `${busySchedule.title} has high interruption risk`,
            })),
          ],
        ),
      }
    }

    const stageAllowedEvents = eligibleEvents.filter((event) =>
      isRelationshipStageAllowed(input.relationship.stage, event),
    )
    const stageBlockedEvaluations = eligibleEvents
      .filter((event) => !stageAllowedEvents.some((allowed) => allowed.id === event.id))
      .map((event) => blockEvaluation(makeBaseEvaluation(event), {
        factorId: 'relationship_stage',
        label: '关系阶段门槛',
        reason: `requires ${getRequiredRelationshipStage(event) ?? 'higher'} relationship stage`,
      }))
    if (eligibleEvents.length > 0 && stageAllowedEvents.length === 0) {
      return {
        candidates: [],
        reason: 'relationship_stage_blocked',
        diagnostics: buildDiagnostics(
          input,
          eligibleEvents,
          'relationship_stage_blocked',
          'relationship stage blocked proactive contact',
          [...ineligibleEvaluations, ...stageBlockedEvaluations],
        ),
      }
    }

    const nonDismissedEvents = stageAllowedEvents.filter((event) => !input.recentlyDismissedEventIds?.includes(event.id))
    const dismissedEvaluations = stageAllowedEvents
      .filter((event) => input.recentlyDismissedEventIds?.includes(event.id))
      .map((event) => blockEvaluation(makeBaseEvaluation(event), {
        factorId: 'recently_dismissed_event',
        label: '最近忽略同事件',
        reason: 'user recently dismissed this event',
      }))
    if (stageAllowedEvents.length > 0 && nonDismissedEvents.length === 0) {
      return {
        candidates: [],
        reason: 'recently_dismissed_event',
        diagnostics: buildDiagnostics(
          input,
          nonDismissedEvents,
          'recently_dismissed_event',
          'recently dismissed event blocked proactive contact',
          [...ineligibleEvaluations, ...stageBlockedEvaluations, ...dismissedEvaluations],
        ),
      }
    }

    const contactableEvents = nonDismissedEvents.filter((event) => !input.recentlyCompletedEventIds?.includes(event.id))
    const completedEvaluations = nonDismissedEvents
      .filter((event) => input.recentlyCompletedEventIds?.includes(event.id))
      .map((event) => blockEvaluation(makeBaseEvaluation(event), {
        factorId: 'recently_completed_event',
        label: '最近已完成同事件',
        reason: 'user recently completed this event',
      }))
    if (nonDismissedEvents.length > 0 && contactableEvents.length === 0) {
      return {
        candidates: [],
        reason: 'recently_completed_event',
        diagnostics: buildDiagnostics(
          input,
          contactableEvents,
          'recently_completed_event',
          'recently completed event blocked proactive contact',
          [...ineligibleEvaluations, ...stageBlockedEvaluations, ...dismissedEvaluations, ...completedEvaluations],
        ),
      }
    }

    const evaluatedCandidates = contactableEvents
      .map((event) => ({
        event,
        candidate: toCandidate(event, input, this.decisionFactors),
      }))
    const candidates = evaluatedCandidates
      .map((item) => item.candidate)
      .filter((candidate) => candidate.score > 0 && candidate.finalDecision !== 'blocked')
      .sort((a, b) => b.score - a.score)
    const scoredOutEvaluations = evaluatedCandidates
      .filter((item) => !candidates.some((candidate) => candidate.eventId === item.event.id))
      .map(({ event, candidate }) => {
        if (candidate.finalDecision === 'blocked') {
          return toEvaluationFromCandidate(candidate, event)
        }
        return {
          ...toEvaluationFromCandidate(candidate, event),
          finalDecision: 'blocked' as const,
          blockedReasons: [{
            factorId: 'score',
            label: '候选分数',
            reason: 'candidate score was not above zero',
          }],
        }
      })
    const readyEvaluations = candidates.map((candidate) => {
      const event = contactableEvents.find((item) => item.id === candidate.eventId)
      return toEvaluationFromCandidate(candidate, event)
    })
    const candidateEvaluations = [
      ...ineligibleEvaluations,
      ...stageBlockedEvaluations,
      ...dismissedEvaluations,
      ...completedEvaluations,
      ...readyEvaluations,
      ...scoredOutEvaluations,
    ]

    if (candidates.length === 0) {
      return {
        candidates: [],
        reason: 'no_eligible_events',
        diagnostics: buildDiagnostics(input, eligibleEvents, 'no_eligible_events', 'no eligible event passed scoring', candidateEvaluations),
      }
    }

    return {
      candidates,
      bestCandidate: candidates[0],
      reason: 'candidate_ready',
      diagnostics: buildDiagnostics(input, eligibleEvents, 'candidate_ready', 'candidate ready for proactive contact', candidateEvaluations),
    }
  }
}

const defaultUpcomingEventLeadMs = 30 * 60 * 1000

function isEventEligible(event: HerDayEvent, now: string, upcomingEventLeadMs = defaultUpcomingEventLeadMs): boolean {
  if (event.status === 'dismissed' || event.status === 'done') {
    return false
  }

  const timestamp = new Date(now).getTime()
  const start = new Date(event.timeWindow.start).getTime()
  const end = new Date(event.timeWindow.end).getTime()
  return timestamp >= start - upcomingEventLeadMs && timestamp <= end
}

const relationshipStageRank: Record<RelationshipState['stage'], number> = {
  stranger: 0,
  acquaintance: 1,
  friend: 2,
  close: 3,
}

function isRelationshipStageAllowed(stage: RelationshipState['stage'], event: HerDayEvent): boolean {
  const requiredStage = getRequiredRelationshipStage(event)
  if (!requiredStage) {
    return true
  }

  return relationshipStageRank[stage] >= relationshipStageRank[requiredStage]
}

function getRequiredRelationshipStage(event: HerDayEvent): RelationshipState['stage'] | undefined {
  for (const tag of event.tags) {
    const normalized = tag.trim().toLowerCase()
    const [, stage] = /^(?:stage|relationship|relationship-stage|min-stage):(stranger|acquaintance|friend|close)$/.exec(
      normalized,
    ) ?? []
    if (stage) {
      return stage as RelationshipState['stage']
    }
  }

  return undefined
}

function toCandidate(
  event: HerDayEvent,
  input: ProactiveEngineInput,
  customDecisionFactors: DecisionFactor[],
): ProactiveCandidate {
  const relationshipBoost = roundFactor((input.relationship.trust + input.relationship.familiarity) / 400)
  const cooldownPenalty = roundFactor(Math.min(input.recentCandidateCount * 0.12, 0.36))
  const ignoredPenalty = roundFactor(Math.min(input.recentIgnoredCount * 0.18, 0.54))
  const decisionFactors = buildDecisionFactors({
    event,
    relationshipBoost,
    cooldownPenalty,
    ignoredPenalty,
    userProfile: input.userProfile,
    heroineLifeState: input.heroineLifeState,
    now: input.now,
    relationship: input.relationship,
    userSchedule: input.userSchedule ?? [],
    recentCandidateCount: input.recentCandidateCount,
    recentIgnoredCount: input.recentIgnoredCount,
    customDecisionFactors,
  })
  const customScoreDelta = decisionFactors
    .filter((factor) => !defaultDecisionFactorIds.has(factor.factorId))
    .reduce((sum, factor) => sum + factor.scoreDelta, 0)
  const score = clamp(event.contactDesire - event.interruptionRisk + relationshipBoost - cooldownPenalty - ignoredPenalty + customScoreDelta)
  const source = getEventSource(event)
  const scoreBreakdown = buildScoreBreakdown({
    contactDesire: event.contactDesire,
    interruptionRisk: event.interruptionRisk,
    relationshipBoost,
    cooldownPenalty,
    ignoredPenalty,
  })
  const blockedReasons = decisionFactors
    .filter((factor) => factor.blocked)
    .map((factor) => ({
      factorId: factor.factorId,
      label: factor.label,
      reason: factor.reason,
    }))

  return {
    id: `candidate_${event.id}`,
    eventId: event.id,
    sourceId: source.id,
    sourceLabel: source.label,
    contextIds: event.memoryAnchors,
    score,
    reason: 'event_contact_desire',
    risk: event.interruptionRisk,
    scoreBreakdown,
    decisionFactors,
    blockedReasons,
    finalDecision: blockedReasons.length > 0 ? 'blocked' : 'ready',
    why: {
      eventTitle: event.title,
      eventStatus: event.status,
      contactDesire: event.contactDesire,
      interruptionRisk: event.interruptionRisk,
      relationshipBoost,
      cooldownPenalty,
      ignoredPenalty,
      scoreFormula: 'contactDesire - interruptionRisk + relationshipBoost - cooldownPenalty - ignoredPenalty',
      memoryAnchorCount: event.memoryAnchors.length,
      summary: `${event.title}: contact desire ${event.contactDesire}, risk ${event.interruptionRisk}, relationship boost ${relationshipBoost}, cooldown penalty ${cooldownPenalty}, ignored penalty ${ignoredPenalty}.`,
    },
    status: 'candidate',
    createdAt: input.now,
    origin: event.origin ?? 'unknown_legacy',
    originDetail: event.originDetail ?? `Proactive candidate from ${source.label}`,
    sourceRunId: event.sourceRunId,
    createdBy: 'ProactiveEngine.evaluate',
  }
}

function buildDiagnostics(
  input: ProactiveEngineInput,
  eligibleEvents: HerDayEvent[],
  reason: ProactiveDecisionReason,
  summary: string,
  candidateEvaluations: ProactiveCandidateEvaluation[],
): ProactiveEngineDiagnostics {
  return {
    reason,
    summary,
    eventCount: input.events.length,
    eligibleEventCount: eligibleEvents.length,
    quietHoursBlocked: reason === 'quiet_hours',
    recentCandidateCount: input.recentCandidateCount,
    recentIgnoredCount: input.recentIgnoredCount,
    candidateEvaluations: sortCandidateEvaluations(candidateEvaluations),
  }
}

function makeBaseEvaluation(event: HerDayEvent): ProactiveCandidateEvaluation {
  const source = getEventSource(event)
  return {
    eventId: event.id,
    eventTitle: event.title,
    sourceId: source.id,
    sourceLabel: source.label,
    contextIds: event.memoryAnchors,
    scoreBreakdown: [],
    blockedReasons: [],
    finalDecision: 'ready',
  }
}

function blockEvaluation(
  evaluation: ProactiveCandidateEvaluation,
  reason: ProactiveBlockedReason,
): ProactiveCandidateEvaluation {
  return {
    ...evaluation,
    finalDecision: 'blocked',
    blockedReasons: [...evaluation.blockedReasons, reason],
  }
}

function toEvaluationFromCandidate(
  candidate: ProactiveCandidate,
  event: HerDayEvent | undefined,
): ProactiveCandidateEvaluation {
  return {
    eventId: candidate.eventId,
    eventTitle: event?.title ?? candidate.why?.eventTitle ?? candidate.eventId,
    sourceId: candidate.sourceId ?? 'her_day',
    sourceLabel: candidate.sourceLabel ?? '她的日程',
    contextIds: candidate.contextIds ?? [],
    score: candidate.score,
    scoreBreakdown: candidate.scoreBreakdown ?? [],
    decisionFactors: candidate.decisionFactors,
    blockedReasons: candidate.blockedReasons ?? [],
    finalDecision: candidate.finalDecision ?? 'ready',
  }
}

function buildDecisionFactors(input: {
  event: HerDayEvent
  relationshipBoost: number
  cooldownPenalty: number
  ignoredPenalty: number
  userProfile: UserProfile | undefined
  heroineLifeState: HeroineLifeState | undefined
  now: string
  relationship: RelationshipState
  userSchedule: UserScheduleItem[]
  recentCandidateCount: number
  recentIgnoredCount: number
  customDecisionFactors: DecisionFactor[]
}): DecisionFactorResult[] {
  return [
    {
      factorId: 'contact_desire',
      label: '联系欲望',
      scoreDelta: input.event.contactDesire,
      blocked: false,
      reason: 'candidate source says there is a reason to contact the user',
      contextIds: input.event.memoryAnchors,
    },
    {
      factorId: 'interruption_risk',
      label: '打扰风险',
      scoreDelta: -input.event.interruptionRisk,
      blocked: input.event.interruptionRisk >= 0.95,
      reason: 'high interruption risk lowers or blocks contact',
      contextIds: input.event.memoryAnchors,
    },
    {
      factorId: 'relationship_boost',
      label: '关系阶段',
      scoreDelta: input.relationshipBoost,
      blocked: false,
      reason: 'trust and familiarity make proactive contact safer',
      contextIds: [],
    },
    {
      factorId: 'cooldown',
      label: '冷却',
      scoreDelta: -input.cooldownPenalty,
      blocked: input.cooldownPenalty >= 0.36,
      reason: 'recent proactive candidates reduce frequency',
      contextIds: [],
    },
    {
      factorId: 'recent_ignored',
      label: '最近忽略',
      scoreDelta: -input.ignoredPenalty,
      blocked: input.ignoredPenalty >= 0.54,
      reason: 'recent ignored messages reduce frequency',
      contextIds: [],
    },
    {
      factorId: 'user_profile',
      label: '用户画像',
      scoreDelta: 0,
      blocked: false,
      reason: input.userProfile ? 'user profile was available for sleep/interest checks' : 'no user profile was available',
      contextIds: input.userProfile ? [input.userProfile.id] : [],
    },
    ...input.customDecisionFactors.map((factor) => factor.evaluate({
      now: input.now,
      event: input.event,
      relationship: input.relationship,
      heroineLifeState: input.heroineLifeState,
      userProfile: input.userProfile,
      userSchedule: input.userSchedule,
      recentCandidateCount: input.recentCandidateCount,
      recentIgnoredCount: input.recentIgnoredCount,
    })),
  ]
}

const defaultDecisionFactorIds = new Set([
  'contact_desire',
  'interruption_risk',
  'relationship_boost',
  'cooldown',
  'recent_ignored',
  'user_profile',
])

function buildScoreBreakdown(input: {
  contactDesire: number
  interruptionRisk: number
  relationshipBoost: number
  cooldownPenalty: number
  ignoredPenalty: number
}): ProactiveScoreFactor[] {
  return [
    {
      factorId: 'contact_desire',
      label: '联系欲望',
      value: input.contactDesire,
      reason: 'source event says she has reason to contact the user',
    },
    {
      factorId: 'interruption_risk',
      label: '打扰风险',
      value: -input.interruptionRisk,
      reason: 'higher interruption risk lowers proactive score',
    },
    {
      factorId: 'relationship_boost',
      label: '关系加成',
      value: input.relationshipBoost,
      reason: 'trust and familiarity make proactive contact safer',
    },
    {
      factorId: 'cooldown_penalty',
      label: '冷却惩罚',
      value: -input.cooldownPenalty,
      reason: 'recent candidates reduce frequency',
    },
    ...(input.ignoredPenalty > 0
      ? [{
          factorId: 'ignored_penalty',
          label: '忽略惩罚',
          value: -input.ignoredPenalty,
          reason: 'recent ignored proactive messages reduce frequency',
        }]
      : []),
  ]
}

function getEventSource(event: HerDayEvent): { id: string; label: string } {
  const sourceTag = event.tags.find((tag) => tag.trim().toLowerCase().startsWith('source:'))
  const id = sourceTag?.split(':')[1]?.trim() || 'her_day'
  return {
    id,
    label: proactiveSourceLabels[id] ?? id,
  }
}

const proactiveSourceLabels: Record<string, string> = {
  her_day: '她的日程',
  user_schedule: '用户日程',
  weather: '天气',
  news: '新闻/兴趣源',
  promise: '约定提醒',
  story_arc: '好感度剧情',
  holiday: '节假日',
  recent_chat: '最近聊天后续',
}

function sortCandidateEvaluations(evaluations: ProactiveCandidateEvaluation[]): ProactiveCandidateEvaluation[] {
  return [...evaluations].sort((left, right) => {
    const leftRank = left.finalDecision === 'ready' ? 0 : 1
    const rightRank = right.finalDecision === 'ready' ? 0 : 1
    if (leftRank !== rightRank) {
      return leftRank - rightRank
    }
    return (right.score ?? 0) - (left.score ?? 0)
  })
}

function isQuietTime(now: string, quietHours: QuietHours): boolean {
  if (!quietHours.enabled) {
    return false
  }

  const hour = new Date(now).getHours()
  if (quietHours.startHour <= quietHours.endHour) {
    return hour >= quietHours.startHour && hour < quietHours.endHour
  }

  return hour >= quietHours.startHour || hour < quietHours.endHour
}

function isUserSleeping(now: string, profile: UserProfile | undefined): boolean {
  if (!profile?.sleepHours) {
    return false
  }

  const hour = new Date(now).getHours()
  const { startHour, endHour } = profile.sleepHours
  if (startHour === endHour) {
    return false
  }
  return startHour < endHour
    ? hour >= startHour && hour < endHour
    : hour >= startHour || hour < endHour
}

function findBusyUserSchedule(now: string, schedule: UserScheduleItem[]): UserScheduleItem | undefined {
  const timestamp = Date.parse(now)
  return schedule.find((item) => {
    if (item.status !== 'active') {
      return false
    }
    const start = Date.parse(item.timeWindow.start)
    const end = Date.parse(item.timeWindow.end)
    return timestamp >= start && timestamp <= end && item.interruptionRisk >= 0.75
  })
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, Number(value.toFixed(4))))
}

function roundFactor(value: number): number {
  return Number(value.toFixed(4))
}
