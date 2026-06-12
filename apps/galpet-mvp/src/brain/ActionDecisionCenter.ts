import { createId } from '../domain/ids'
import type {
  ActionDecisionFactor,
  ActionDecisionLog,
  Message,
  ProactiveCandidate,
  ProactiveDecisionDiagnostics,
  RelationshipState,
  TouchGesture,
  TouchReactionOutcome,
} from '../domain/types'
import type { ProactiveEngineResult } from './ProactiveEngine'

type PassiveReplyInput = {
  now: string
  text: string
  relationship: RelationshipState
  recentMessages: Message[]
  userMessageId?: string
}

type ProactiveTickInput = {
  now: string
  result: ProactiveEngineResult
  alreadyShownTeaser?: boolean
}

type ProactiveOpenInput = {
  now: string
  candidate: ProactiveCandidate
  eventId?: string
}

type ProactiveContinueInput = {
  now: string
  sessionId: string
  eventId: string
  text: string
}

type TouchInput = {
  now: string
  deckId: string
  hotspotId: string
  gesture: TouchGesture
  outcome: TouchReactionOutcome
  reason: string
  targetIds: string[]
}

export class ActionDecisionCenter {
  decidePassiveReply(input: PassiveReplyInput): ActionDecisionLog {
    const text = input.text.trim()
    const imageRequest = detectImageRequest(text)
    if (imageRequest) {
      return makeActionDecision({
        now: input.now,
        phase: 'passive_reply',
        action: 'send_image',
        toolName: 'generate_image',
        reason: '用户明确请求照片/自拍，需要生成一张角色图片并发送。',
        targetIds: input.userMessageId ? [input.userMessageId] : [],
        arguments: imageRequest,
        factors: [
          makeFactor({
            factorId: 'image_request',
            label: '图片请求',
            value: imageRequest.scene,
            reason: '输入里同时出现照片/自拍意图和可生成的场景线索。',
            outcome: 'pass',
          }),
          relationshipFactor(input.relationship),
          recentMessageFactor(input.recentMessages),
        ],
      })
    }

    const appearsUnfinished = /(\.\.\.|…|但是|可是|不过)$/.test(text)
    if (appearsUnfinished) {
      return makeActionDecision({
        now: input.now,
        phase: 'passive_reply',
        action: 'wait',
        toolName: 'wait',
        reason: '用户消息像还没说完，先等待补充比立刻接话更自然。',
        targetIds: input.userMessageId ? [input.userMessageId] : [],
        arguments: { seconds: 20 },
        factors: [
          makeFactor({
            factorId: 'input_content',
            label: '输入完整度',
            value: text,
            reason: '用户消息以未完结语气收尾。',
            outcome: 'block',
          }),
          relationshipFactor(input.relationship),
          recentMessageFactor(input.recentMessages),
        ],
      })
    }

    return makeActionDecision({
      now: input.now,
      phase: 'passive_reply',
      action: 'reply_text',
      toolName: 'reply',
      reason: '用户给出了可回应内容，需要生成一条可见角色回复。',
      targetIds: input.userMessageId ? [input.userMessageId] : [],
      factors: [
        makeFactor({
          factorId: 'input_content',
          label: '输入内容',
          value: text.length,
          reason: '用户消息非空且不像未完成输入。',
          outcome: 'pass',
        }),
        relationshipFactor(input.relationship),
        recentMessageFactor(input.recentMessages),
      ],
    })
  }

  decideProactiveTick(input: ProactiveTickInput): ActionDecisionLog {
    if (
      input.result.reason === 'candidate_ready' &&
      input.result.bestCandidate &&
      isVisibleProactiveCandidate(input.result.bestCandidate)
    ) {
      if (input.alreadyShownTeaser) {
        return makeActionDecision({
          now: input.now,
          phase: 'proactive_tick',
          action: 'no_action',
          toolName: 'no_action',
          reason: '主动候选已经展示，未重复展示主动提示。',
          targetIds: [input.result.bestCandidate.id, input.result.bestCandidate.eventId],
          factors: [
            makeFactor({
              factorId: 'proactive_teaser_visibility',
              label: '主动提示可见性',
              value: input.result.bestCandidate.status,
              reason: '候选已经有过 show_proactive_teaser 决策日志，后续 tick 只是复用可见入口。',
              outcome: 'block',
            }),
          ],
        })
      }

      return makeActionDecision({
        now: input.now,
        phase: 'proactive_tick',
        action: 'show_proactive_teaser',
        toolName: 'show_proactive_teaser',
        reason: input.result.bestCandidate.reason,
        targetIds: [input.result.bestCandidate.id, input.result.bestCandidate.eventId],
        factors: [
          makeFactor({
            factorId: 'proactive_reason',
            label: '主动判断结果',
            value: input.result.reason,
            reason: '主动引擎产出了可展示候选。',
            outcome: 'pass',
          }),
          makeFactor({
            factorId: 'candidate_score',
            label: '候选分数',
            value: input.result.bestCandidate.score,
            reason: '最高分候选被选为主动入口。',
            outcome: 'score',
          }),
        ],
      })
    }

    if (input.result.reason === 'candidate_ready' && input.result.bestCandidate?.status === 'opened') {
      return makeActionDecision({
        now: input.now,
        phase: 'proactive_tick',
        action: 'no_action',
        toolName: 'no_action',
        reason: '主动候选已经打开，未重复展示主动提示。',
        targetIds: [input.result.bestCandidate.id, input.result.bestCandidate.eventId],
        factors: [
          makeFactor({
            factorId: 'proactive_teaser_visibility',
            label: '主动提示可见性',
            value: input.result.bestCandidate.status,
            reason: '候选已经处于 opened，不应把后续 tick 记录成新展示。',
            outcome: 'block',
          }),
        ],
      })
    }

    if (input.result.reason === 'candidate_ready' && input.result.bestCandidate) {
      return makeActionDecision({
        now: input.now,
        phase: 'proactive_tick',
        action: 'no_action',
        toolName: 'no_action',
        reason: '主动候选还没有可展示提示，未向用户展示。',
        targetIds: [input.result.bestCandidate.id, input.result.bestCandidate.eventId],
        factors: [
          makeFactor({
            factorId: 'proactive_teaser_visibility',
            label: '主动提示可见性',
            value: input.result.bestCandidate.status,
            reason: '候选还没有可展示 teaser，可能是主动提示生成失败。',
            outcome: 'block',
          }),
        ],
      })
    }

    return makeActionDecision({
      now: input.now,
      phase: 'proactive_tick',
      action: 'no_action',
      toolName: 'no_action',
      reason: proactiveBlockReason(input.result.diagnostics) ?? input.result.reason,
      factors: [
        makeFactor({
          factorId: 'proactive_reason',
          label: '主动判断结果',
          value: input.result.reason,
          reason: proactiveBlockReason(input.result.diagnostics) ?? '主动引擎没有产出可打开候选。',
          outcome: 'block',
        }),
      ],
    })
  }

  decideProactiveOpen(input: ProactiveOpenInput): ActionDecisionLog {
    const eventId = input.eventId ?? input.candidate.eventId
    return makeActionDecision({
      now: input.now,
      phase: 'proactive_open',
      action: 'open_proactive_chat',
      toolName: 'open_proactive_chat',
      reason: '用户打开了主动候选，进入该候选背书的主动会话。',
      targetIds: [input.candidate.id, eventId],
      factors: [
        makeFactor({
          factorId: 'candidate_status',
          label: '候选状态',
          value: input.candidate.status,
          reason: '候选处于可打开生命周期。',
          outcome: 'pass',
        }),
      ],
    })
  }

  decideProactiveContinue(input: ProactiveContinueInput): ActionDecisionLog {
    return makeActionDecision({
      now: input.now,
      phase: 'proactive_continue',
      action: 'continue_proactive_chat',
      toolName: 'continue_proactive_chat',
      reason: '用户在主动会话中继续输入，需要生成一条会话内角色回复。',
      targetIds: [input.sessionId, input.eventId],
      factors: [
        makeFactor({
          factorId: 'input_content',
          label: '输入内容',
          value: input.text.trim().length,
          reason: '主动会话里的用户输入非空。',
          outcome: 'pass',
        }),
      ],
    })
  }

  decideTouchInput(input: TouchInput): ActionDecisionLog {
    return makeActionDecision({
      now: input.now,
      phase: 'touch_input',
      action: 'touch_reaction',
      toolName: 'touch_reaction',
      reason: input.reason,
      targetIds: input.targetIds,
      arguments: {
        deckId: input.deckId,
        hotspotId: input.hotspotId,
        gesture: input.gesture,
        outcome: input.outcome,
      },
      factors: [
        makeFactor({
          factorId: 'touch_hotspot',
          label: '触摸热点',
          value: input.hotspotId,
          reason: '用户触摸作为一等输入进入判断中枢。',
          outcome: input.outcome === 'accept' ? 'pass' : 'block',
        }),
        makeFactor({
          factorId: 'touch_outcome',
          label: '触摸结果',
          value: input.outcome,
          reason: input.reason,
          outcome: input.outcome === 'accept' ? 'pass' : input.outcome === 'ignore' ? 'info' : 'block',
        }),
      ],
    })
  }
}

function makeActionDecision(input: {
  now: string
  phase: ActionDecisionLog['phase']
  action: ActionDecisionLog['action']
  toolName: string
  reason: string
  targetIds?: string[]
  arguments?: Record<string, unknown>
  factors: ActionDecisionFactor[]
}): ActionDecisionLog {
  return {
    id: createId('action_decision'),
    phase: input.phase,
    action: input.action,
    toolName: input.toolName,
    reason: input.reason,
    targetIds: input.targetIds ?? [],
    arguments: input.arguments ?? {},
    factors: input.factors,
    createdAt: input.now,
  }
}

function makeFactor(input: ActionDecisionFactor): ActionDecisionFactor {
  return input
}

function relationshipFactor(relationship: RelationshipState): ActionDecisionFactor {
  return makeFactor({
    factorId: 'relationship_stage',
    label: '关系阶段',
    value: relationship.stage,
    reason: '回复动作会参考当前关系阶段，但普通非空输入仍可回应。',
    outcome: 'info',
  })
}

function recentMessageFactor(messages: Message[]): ActionDecisionFactor {
  return makeFactor({
    factorId: 'recent_messages',
    label: '最近消息',
    value: messages.length,
    reason: '最近消息数量作为节奏参考。',
    outcome: 'info',
  })
}

function proactiveBlockReason(diagnostics: ProactiveDecisionDiagnostics | undefined): string | undefined {
  return diagnostics?.summary || diagnostics?.reason
}

function isVisibleProactiveCandidate(candidate: ProactiveCandidate): boolean {
  return (
    candidate.status === 'shown' &&
    Boolean(candidate.teaser?.trim())
  )
}

function detectImageRequest(text: string): { intent: 'selfie' | 'photo'; scene: 'contextual'; contextCue: string } | undefined {
  if (!/(自拍|照片|拍张|发.*图|发.*相片|看.*图)/.test(text)) {
    return undefined
  }
  return {
    intent: /自拍/.test(text) ? 'selfie' : 'photo',
    scene: 'contextual',
    contextCue: text.slice(0, 240),
  }
}
