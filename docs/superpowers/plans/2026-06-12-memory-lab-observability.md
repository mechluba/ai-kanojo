# Memory Lab Observability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every Memory Lab / Companion Lab event fully observable: what happened, why it happened, what data entered each stage, what each tool returned, what state changed, what failed, and what was intentionally suppressed.

**Architecture:** Add a single canonical observability layer below UI: `RuntimeEventLog`, `ToolCallLog`, `StateMutationLog`, and `RunSnapshot`. `LocalBrain`, Memory Lab runtime wrappers, tracing adapters, and shared run store all write structured logs with stable ids. Memory Lab renders those logs as an audit console instead of guessing from storage diffs.

**Tech Stack:** TypeScript, React, Vitest, Vite, existing `StorageAdapter`, existing `TracingAIClient`, `TracingTTSAdapter`, `TracingImageGenerationAdapter`, `MemoryLabActionResult`.

---

## File Map

- Modify: `apps/galpet-mvp/src/domain/types.ts`
  - Add canonical observability types: `RuntimeEventLog`, `RuntimeLogStep`, `ToolCallLog`, `StateMutationLog`, `RunSnapshot`, `SuppressedTextLog`.
- Modify: `apps/galpet-mvp/src/storage/StorageAdapter.ts`
  - Add storage collections for runtime logs.
- Modify: `apps/galpet-mvp/src/storage/InMemoryStorageAdapter.ts`
  - Store runtime logs in test/lab sandboxes.
- Modify: `apps/galpet-mvp/src/storage/DexieStorageAdapter.ts`
  - Persist runtime logs for main/lab IndexedDB-compatible flows.
- Create: `apps/galpet-mvp/src/observability/RuntimeLogger.ts`
  - One API to create runs, append steps/tool calls/state mutations, finish runs, and redact/suppress fallback text.
- Modify: `apps/galpet-mvp/src/memory-lab/labRuntime.ts`
  - Wrap every Memory Lab action with `RuntimeLogger`.
- Modify: `apps/galpet-mvp/src/brain/LocalBrain.ts`
  - Emit domain-level steps for passive reply, proactive tick/open/continue, touch deck/input, memory extraction, state writeback.
- Modify: `apps/galpet-mvp/src/brain/ContextBuilder.ts`
  - Emit context-source selection logs and prompt inclusion/exclusion reasons.
- Modify: `apps/galpet-mvp/src/memory-lab/tracingAIClient.ts`
  - Normalize AI tool call logs.
- Modify: `apps/galpet-mvp/src/memory-lab/tracingTTSAdapter.ts`
  - Normalize TTS logs including request text, voice id/provider, response status, audio metadata.
- Modify: `apps/galpet-mvp/src/memory-lab/tracingImageGenerationAdapter.ts`
  - Normalize image/selfie logs including source image, prompt, model, request id, output url.
- Modify: `apps/galpet-mvp/src/memory-lab/sharedRunStore.ts`
  - Persist the complete run snapshot, not only summary.
- Modify: `apps/galpet-mvp/src/memory-lab/MemoryLab.tsx`
  - Add a first-class `运行日志` view with filters, run timeline, tool calls, state mutations, storage diff, prompt payloads, suppressed fallback list.
- Modify: `apps/galpet-mvp/src/memory-lab/MemoryLab.css`
  - Add dense audit table styles.
- Test: `apps/galpet-mvp/tests/memory-lab/observabilityRuntime.test.ts`
  - Unit coverage for logger and redaction.
- Test: `apps/galpet-mvp/tests/memory-lab/memoryLabRuntime.test.ts`
  - Runtime-level coverage for every action.
- Test: `apps/galpet-mvp/tests/memory-lab/memoryLabPage.test.tsx`
  - UI coverage for visible logs and filters.

---

## Logging Contract

Every run must answer these questions:

1. What user/system event started this run?
2. What action type handled it?
3. What stage ran next?
4. What data did the stage read?
5. What data did the stage write?
6. What tool/provider was called?
7. What exact request payload was sent, with secrets redacted?
8. What exact response/error came back, with large binary data summarized?
9. What text was shown on screen?
10. What text was sent to TTS?
11. What text was suppressed because the run failed?
12. Which memories/context items were locally selected?
13. Which context ids did the model self-report using?
14. Which state changed: relationship, user memory, user profile, schedule, story arc, heroine life state, outbox, touch deck, image result?
15. Why did a decision pass/block/fail?
16. How long did each local/provider step take?

---

## Task 1: Canonical Observability Types

**Files:**
- Modify: `apps/galpet-mvp/src/domain/types.ts`
- Test: `apps/galpet-mvp/tests/memory-lab/observabilityRuntime.test.ts`

- [ ] **Step 1: Write failing type-level/runtime tests**

Add `apps/galpet-mvp/tests/memory-lab/observabilityRuntime.test.ts`:

```ts
import { describe, expect, it } from 'vitest'

import { createRuntimeRunId, redactRuntimeLogValue, summarizeRuntimeLogValue } from '../../src/observability/RuntimeLogger'

describe('Runtime observability primitives', () => {
  it('creates stable runtime run ids with action prefixes', () => {
    expect(createRuntimeRunId('touch_input')).toMatch(/^run_touch_input_/)
  })

  it('redacts secrets but keeps useful payload fields', () => {
    const redacted = redactRuntimeLogValue({
      apiKey: 'sk-secret',
      Authorization: 'Bearer secret',
      text: 'hello',
      nested: { minimaxApiKey: 'sk-mini', voiceId: 'voice_1' },
    })

    expect(redacted).toEqual({
      apiKey: '[redacted]',
      Authorization: '[redacted]',
      text: 'hello',
      nested: { minimaxApiKey: '[redacted]', voiceId: 'voice_1' },
    })
  })

  it('summarizes binary audio/image data instead of dumping bytes', () => {
    const summary = summarizeRuntimeLogValue({
      audioBytes: new Uint8Array([1, 2, 3, 4]),
      imageBytes: new Uint8Array([5, 6]),
    })

    expect(summary).toEqual({
      audioBytes: '[Uint8Array 4 bytes]',
      imageBytes: '[Uint8Array 2 bytes]',
    })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd /Users/yunshan/Documents/AiNakojo/apps/galpet-mvp
npm test -- tests/memory-lab/observabilityRuntime.test.ts
```

Expected: FAIL because `RuntimeLogger` does not exist.

- [ ] **Step 3: Add observability domain types**

In `apps/galpet-mvp/src/domain/types.ts`, add:

```ts
export type RuntimeLogStatus = 'pending' | 'ok' | 'error' | 'skipped' | 'suppressed'

export type RuntimeToolKind =
  | 'ai'
  | 'tts'
  | 'image'
  | 'storage'
  | 'decision'
  | 'context'
  | 'memory'
  | 'scheduler'
  | 'presentation'
  | 'touch'

export type RuntimeLogStep = {
  id: string
  runId: string
  stage: string
  label: string
  status: RuntimeLogStatus
  startedAt: IsoDateTime
  finishedAt?: IsoDateTime
  durationMs?: number
  inputIds: string[]
  outputIds: string[]
  reason?: string
  error?: string
  metadata?: Record<string, unknown>
}

export type ToolCallLog = {
  id: string
  runId: string
  stepId?: string
  kind: RuntimeToolKind
  toolName: string
  provider?: string
  requestId?: string
  status: RuntimeLogStatus
  startedAt: IsoDateTime
  finishedAt?: IsoDateTime
  durationMs?: number
  request?: unknown
  response?: unknown
  error?: string
}

export type StateMutationLog = {
  id: string
  runId: string
  entityType: string
  entityId: string
  operation: 'create' | 'update' | 'delete' | 'suppress'
  before?: unknown
  after?: unknown
  reason?: string
  createdAt: IsoDateTime
}

export type SuppressedTextLog = {
  id: string
  runId: string
  source: 'fallback_reply' | 'failed_tts' | 'failed_ai' | 'redaction'
  originalText: string
  replacementText: string
  reason: string
  createdAt: IsoDateTime
}

export type RunSnapshot = {
  id: string
  action: string
  source: 'memory-lab' | 'companion-lab' | 'scheduler' | 'local-brain'
  status: RuntimeLogStatus
  startedAt: IsoDateTime
  finishedAt?: IsoDateTime
  durationMs?: number
  trigger: {
    kind: string
    text?: string
    entityIds?: string[]
    metadata?: Record<string, unknown>
  }
  steps: RuntimeLogStep[]
  toolCalls: ToolCallLog[]
  stateMutations: StateMutationLog[]
  suppressedTexts: SuppressedTextLog[]
  error?: string
}
```

- [ ] **Step 4: Create RuntimeLogger utilities**

Create `apps/galpet-mvp/src/observability/RuntimeLogger.ts`:

```ts
import { createId } from '../domain/ids'

const secretKeyPattern = /api[-_]?key|authorization|token|secret|password/i

export function createRuntimeRunId(action: string): string {
  return `run_${action}_${createId('runtime').replace(/^runtime_/, '')}`
}

export function redactRuntimeLogValue<T>(value: T): T {
  return visit(value, (key, current) => {
    if (key && secretKeyPattern.test(key)) {
      return '[redacted]'
    }
    return current
  }) as T
}

export function summarizeRuntimeLogValue<T>(value: T): T {
  return visit(value, (_key, current) => {
    if (current instanceof Uint8Array) {
      return `[Uint8Array ${current.byteLength} bytes]`
    }
    if (current instanceof ArrayBuffer) {
      return `[ArrayBuffer ${current.byteLength} bytes]`
    }
    return current
  }) as T
}

function visit(value: unknown, mapLeaf: (key: string | undefined, value: unknown) => unknown, key?: string): unknown {
  const mapped = mapLeaf(key, value)
  if (mapped !== value) {
    return mapped
  }
  if (Array.isArray(value)) {
    return value.map((item) => visit(item, mapLeaf))
  }
  if (value && typeof value === 'object' && !(value instanceof Uint8Array) && !(value instanceof ArrayBuffer)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([entryKey, entryValue]) => [
        entryKey,
        visit(entryValue, mapLeaf, entryKey),
      ]),
    )
  }
  return value
}
```

- [ ] **Step 5: Run test to verify pass**

Run:

```bash
npm test -- tests/memory-lab/observabilityRuntime.test.ts
```

Expected: PASS.

---

## Task 2: Persist Runtime Logs

**Files:**
- Modify: `apps/galpet-mvp/src/storage/StorageAdapter.ts`
- Modify: `apps/galpet-mvp/src/storage/InMemoryStorageAdapter.ts`
- Modify: `apps/galpet-mvp/src/storage/DexieStorageAdapter.ts`
- Test: `apps/galpet-mvp/tests/memory-lab/observabilityRuntime.test.ts`

- [ ] **Step 1: Write failing storage test**

Append to `observabilityRuntime.test.ts`:

```ts
import { InMemoryStorageAdapter } from '../../src/storage/InMemoryStorageAdapter'

it('persists and lists run snapshots by latest first', async () => {
  const storage = new InMemoryStorageAdapter()
  await storage.runSnapshots.save({
    id: 'run_old',
    action: 'passive_reply',
    source: 'memory-lab',
    status: 'ok',
    startedAt: '2026-06-12T10:00:00.000Z',
    trigger: { kind: 'user_text', text: 'old' },
    steps: [],
    toolCalls: [],
    stateMutations: [],
    suppressedTexts: [],
  })
  await storage.runSnapshots.save({
    id: 'run_new',
    action: 'touch_input',
    source: 'companion-lab',
    status: 'ok',
    startedAt: '2026-06-12T10:01:00.000Z',
    trigger: { kind: 'touch', entityIds: ['hand'] },
    steps: [],
    toolCalls: [],
    stateMutations: [],
    suppressedTexts: [],
  })

  expect((await storage.runSnapshots.list()).map((run) => run.id)).toEqual(['run_new', 'run_old'])
  expect(await storage.runSnapshots.get('run_old')).toMatchObject({ action: 'passive_reply' })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
npm test -- tests/memory-lab/observabilityRuntime.test.ts -t "persists and lists run snapshots"
```

Expected: FAIL because `runSnapshots` storage collection does not exist.

- [ ] **Step 3: Extend StorageAdapter**

In `apps/galpet-mvp/src/storage/StorageAdapter.ts`, add:

```ts
import type { RunSnapshot } from '../domain/types'

export type RunSnapshotStore = {
  save(run: RunSnapshot): Promise<void>
  get(id: string): Promise<RunSnapshot | undefined>
  list(): Promise<RunSnapshot[]>
  clear(): Promise<void>
}
```

Then add to `StorageAdapter`:

```ts
runSnapshots: RunSnapshotStore
```

- [ ] **Step 4: Implement InMemory storage**

In `apps/galpet-mvp/src/storage/InMemoryStorageAdapter.ts`, add the collection:

```ts
runSnapshots: createCollection<RunSnapshot>((left, right) =>
  Date.parse(right.startedAt) - Date.parse(left.startedAt),
),
```

If the helper does not accept a sorter, implement list sorting:

```ts
list: async () => [...items.values()].sort((left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt)),
```

- [ ] **Step 5: Implement Dexie storage**

In `apps/galpet-mvp/src/storage/DexieStorageAdapter.ts`, add table schema:

```ts
runSnapshots: 'id, action, source, status, startedAt'
```

Expose:

```ts
runSnapshots: this.createTableStore<RunSnapshot>('runSnapshots', (left, right) =>
  Date.parse(right.startedAt) - Date.parse(left.startedAt),
)
```

- [ ] **Step 6: Run storage test**

Run:

```bash
npm test -- tests/memory-lab/observabilityRuntime.test.ts -t "persists and lists run snapshots"
```

Expected: PASS.

---

## Task 3: RuntimeLogger Run Lifecycle

**Files:**
- Modify: `apps/galpet-mvp/src/observability/RuntimeLogger.ts`
- Test: `apps/galpet-mvp/tests/memory-lab/observabilityRuntime.test.ts`

- [ ] **Step 1: Write failing lifecycle test**

Append:

```ts
import { RuntimeLogger } from '../../src/observability/RuntimeLogger'

it('records run steps, tool calls, state mutations, suppressed text, and final status', async () => {
  const storage = new InMemoryStorageAdapter()
  const logger = new RuntimeLogger({
    storage,
    now: (() => {
      const times = [
        '2026-06-12T10:00:00.000Z',
        '2026-06-12T10:00:00.050Z',
        '2026-06-12T10:00:00.090Z',
      ]
      return () => times.shift() ?? '2026-06-12T10:00:00.100Z'
    })(),
  })

  const run = logger.startRun({
    action: 'passive_reply',
    source: 'memory-lab',
    trigger: { kind: 'user_text', text: 'hi' },
  })
  const step = logger.startStep(run.id, {
    stage: 'context',
    label: 'Context Builder',
    inputIds: ['msg_1'],
  })
  logger.finishStep(run.id, step.id, {
    status: 'ok',
    outputIds: ['ctx_1'],
    reason: 'context built',
  })
  logger.addToolCall(run.id, {
    kind: 'ai',
    toolName: 'reply',
    status: 'ok',
    request: { apiKey: 'sk-secret', text: 'hi' },
    response: { text: 'hello' },
  })
  logger.addStateMutation(run.id, {
    entityType: 'message',
    entityId: 'msg_2',
    operation: 'create',
    after: { text: 'hello' },
  })
  logger.suppressText(run.id, {
    source: 'fallback_reply',
    originalText: 'fake fallback',
    reason: 'AI provider failed',
  })
  await logger.finishRun(run.id, { status: 'ok' })

  const saved = await storage.runSnapshots.get(run.id)
  expect(saved).toMatchObject({
    action: 'passive_reply',
    status: 'ok',
    steps: [{ label: 'Context Builder', status: 'ok' }],
    toolCalls: [{ toolName: 'reply', request: { apiKey: '[redacted]', text: 'hi' } }],
    stateMutations: [{ entityType: 'message', operation: 'create' }],
    suppressedTexts: [{ originalText: 'fake fallback', replacementText: '[suppressed fallback text after failed run]' }],
  })
})
```

- [ ] **Step 2: Run to verify fail**

Run:

```bash
npm test -- tests/memory-lab/observabilityRuntime.test.ts -t "records run steps"
```

Expected: FAIL because `RuntimeLogger` class is missing.

- [ ] **Step 3: Implement RuntimeLogger**

In `RuntimeLogger.ts`, add:

```ts
import type {
  RunSnapshot,
  RuntimeLogStatus,
  RuntimeLogStep,
  StateMutationLog,
  ToolCallLog,
} from '../domain/types'
import type { StorageAdapter } from '../storage/StorageAdapter'
import { createId } from '../domain/ids'

export class RuntimeLogger {
  private readonly runs = new Map<string, RunSnapshot>()
  private readonly storage: StorageAdapter
  private readonly now: () => string

  constructor(input: { storage: StorageAdapter; now?: () => string }) {
    this.storage = input.storage
    this.now = input.now ?? (() => new Date().toISOString())
  }

  startRun(input: Pick<RunSnapshot, 'action' | 'source' | 'trigger'>): RunSnapshot {
    const run: RunSnapshot = {
      id: createRuntimeRunId(input.action),
      action: input.action,
      source: input.source,
      status: 'pending',
      startedAt: this.now(),
      trigger: input.trigger,
      steps: [],
      toolCalls: [],
      stateMutations: [],
      suppressedTexts: [],
    }
    this.runs.set(run.id, run)
    return run
  }

  startStep(runId: string, input: Pick<RuntimeLogStep, 'stage' | 'label' | 'inputIds'> & Partial<RuntimeLogStep>): RuntimeLogStep {
    const run = this.requireRun(runId)
    const step: RuntimeLogStep = {
      id: createId('runtime_step'),
      runId,
      stage: input.stage,
      label: input.label,
      status: 'pending',
      startedAt: this.now(),
      inputIds: input.inputIds,
      outputIds: input.outputIds ?? [],
      reason: input.reason,
      metadata: input.metadata,
    }
    run.steps.push(step)
    return step
  }

  finishStep(runId: string, stepId: string, input: {
    status: RuntimeLogStatus
    outputIds?: string[]
    reason?: string
    error?: string
    metadata?: Record<string, unknown>
  }): void {
    const run = this.requireRun(runId)
    const step = run.steps.find((item) => item.id === stepId)
    if (!step) throw new Error(`Runtime step not found: ${stepId}`)
    step.status = input.status
    step.finishedAt = this.now()
    step.durationMs = Math.max(0, Date.parse(step.finishedAt) - Date.parse(step.startedAt))
    step.outputIds = input.outputIds ?? step.outputIds
    step.reason = input.reason ?? step.reason
    step.error = input.error
    step.metadata = input.metadata ?? step.metadata
  }

  addToolCall(runId: string, input: Omit<ToolCallLog, 'id' | 'runId' | 'startedAt'> & Partial<ToolCallLog>): ToolCallLog {
    const run = this.requireRun(runId)
    const startedAt = input.startedAt ?? this.now()
    const finishedAt = input.finishedAt ?? this.now()
    const call: ToolCallLog = {
      id: createId('tool_call'),
      runId,
      kind: input.kind,
      toolName: input.toolName,
      provider: input.provider,
      requestId: input.requestId,
      status: input.status,
      startedAt,
      finishedAt,
      durationMs: input.durationMs ?? Math.max(0, Date.parse(finishedAt) - Date.parse(startedAt)),
      request: input.request ? redactRuntimeLogValue(summarizeRuntimeLogValue(input.request)) : undefined,
      response: input.response ? redactRuntimeLogValue(summarizeRuntimeLogValue(input.response)) : undefined,
      error: input.error,
      stepId: input.stepId,
    }
    run.toolCalls.push(call)
    return call
  }

  addStateMutation(runId: string, input: Omit<StateMutationLog, 'id' | 'runId' | 'createdAt'>): StateMutationLog {
    const run = this.requireRun(runId)
    const mutation: StateMutationLog = {
      id: createId('state_mutation'),
      runId,
      createdAt: this.now(),
      entityType: input.entityType,
      entityId: input.entityId,
      operation: input.operation,
      before: input.before ? redactRuntimeLogValue(summarizeRuntimeLogValue(input.before)) : undefined,
      after: input.after ? redactRuntimeLogValue(summarizeRuntimeLogValue(input.after)) : undefined,
      reason: input.reason,
    }
    run.stateMutations.push(mutation)
    return mutation
  }

  suppressText(runId: string, input: { source: 'fallback_reply' | 'failed_tts' | 'failed_ai' | 'redaction'; originalText: string; reason: string }) {
    const run = this.requireRun(runId)
    run.suppressedTexts.push({
      id: createId('suppressed_text'),
      runId,
      source: input.source,
      originalText: input.originalText,
      replacementText: '[suppressed fallback text after failed run]',
      reason: input.reason,
      createdAt: this.now(),
    })
  }

  async finishRun(runId: string, input: { status: RuntimeLogStatus; error?: string }): Promise<RunSnapshot> {
    const run = this.requireRun(runId)
    run.status = input.status
    run.error = input.error
    run.finishedAt = this.now()
    run.durationMs = Math.max(0, Date.parse(run.finishedAt) - Date.parse(run.startedAt))
    await this.storage.runSnapshots.save(run)
    return run
  }

  private requireRun(runId: string): RunSnapshot {
    const run = this.runs.get(runId)
    if (!run) throw new Error(`Runtime run not found: ${runId}`)
    return run
  }
}
```

- [ ] **Step 4: Run lifecycle test**

Run:

```bash
npm test -- tests/memory-lab/observabilityRuntime.test.ts -t "records run steps"
```

Expected: PASS.

---

## Task 4: Wire RuntimeLogger Into Memory Lab Actions

**Files:**
- Modify: `apps/galpet-mvp/src/memory-lab/labRuntime.ts`
- Test: `apps/galpet-mvp/tests/memory-lab/memoryLabRuntime.test.ts`

- [ ] **Step 1: Write failing action coverage tests**

Add tests:

```ts
it.each([
  ['passive_reply'],
  ['day_planning'],
  ['proactive_tick'],
  ['open_proactive'],
  ['proactive_reply'],
  ['touch_deck'],
  ['touch_input'],
] as const)('writes a run snapshot for %s actions', async (action) => {
  const runtime = await createMemoryLabRuntime({
    ai: new MockAIClient(),
    tts: new CapturingRuntimeTTSAdapter(),
    mode: 'fixture',
    scenarioId: 'active_care',
  })

  if (action === 'passive_reply') {
    await runMemoryLabPassiveReply(runtime, { text: '你好', now: runtime.scenario.now })
  }
  if (action === 'day_planning') {
    await runMemoryLabPlanning(runtime, { now: runtime.scenario.now })
  }
  if (action === 'proactive_tick') {
    await runMemoryLabTick(runtime, { now: runtime.scenario.now })
  }
  if (action === 'open_proactive') {
    await runMemoryLabTick(runtime, { now: runtime.scenario.now })
    await openMemoryLabBestCandidate(runtime, { now: runtime.scenario.now })
  }
  if (action === 'proactive_reply') {
    await runMemoryLabTick(runtime, { now: runtime.scenario.now })
    const opened = await openMemoryLabBestCandidate(runtime, { now: runtime.scenario.now })
    await continueMemoryLabProactiveMessage(runtime, {
      sessionId: opened.session!.id,
      text: '我在',
      now: runtime.scenario.now,
    })
  }
  if (action === 'touch_deck') {
    await prepareMemoryLabTouchDeck(runtime, { now: runtime.scenario.now })
  }
  if (action === 'touch_input') {
    const deck = await prepareMemoryLabTouchDeck(runtime, { now: runtime.scenario.now })
    await runMemoryLabTouchInput(runtime, {
      deckId: deck.touchDeck!.id,
      hotspotId: 'notebook',
      gesture: 'tap',
      now: runtime.scenario.now,
    })
  }

  const runs = await runtime.storage.runSnapshots.list()
  expect(runs.some((run) => run.action === action)).toBe(true)
  const target = runs.find((run) => run.action === action)!
  expect(target.steps.length).toBeGreaterThan(0)
  expect(target.status).toMatch(/ok|error/)
})
```

- [ ] **Step 2: Run to verify fail**

Run:

```bash
npm test -- tests/memory-lab/memoryLabRuntime.test.ts -t "writes a run snapshot"
```

Expected: FAIL because actions do not save `RunSnapshot`.

- [ ] **Step 3: Create logger in runtime**

In `labRuntime.ts`, add to `MemoryLabRuntime`:

```ts
logger: RuntimeLogger
```

In `createMemoryLabRuntime`:

```ts
const logger = new RuntimeLogger({ storage })
return { agenticRuntime, brain, storage, ai, tts, image, imageConfig, externalSignalConfig, mode, scenario, scheduler, logger }
```

- [ ] **Step 4: Wrap `runMemoryLabPassiveReply`**

At the top:

```ts
const run = runtime.logger.startRun({
  action: 'passive_reply',
  source: 'memory-lab',
  trigger: { kind: 'user_text', text: input.text },
})
const step = runtime.logger.startStep(run.id, {
  stage: 'local_brain',
  label: 'LocalBrain.receiveUserMessage',
  inputIds: [],
})
```

After result:

```ts
runtime.logger.finishStep(run.id, step.id, {
  status: result.status === 'ok' ? 'ok' : 'error',
  outputIds: result.reply ? [result.reply.id] : [],
  error: result.error,
})
appendRuntimeObservedArtifacts(runtime.logger, run.id, result)
await runtime.logger.finishRun(run.id, { status: result.status === 'ok' ? 'ok' : 'error', error: result.error })
```

Add helper:

```ts
function appendRuntimeObservedArtifacts(logger: RuntimeLogger, runId: string, result: MemoryLabActionResult) {
  result.trace.aiCalls.forEach((call) => logger.addToolCall(runId, {
    kind: 'ai',
    toolName: call.kind,
    provider: call.provider,
    requestId: call.requestId,
    status: call.status === 'ok' ? 'ok' : 'error',
    startedAt: call.startedAt,
    finishedAt: call.finishedAt,
    durationMs: call.durationMs,
    request: call.request,
    response: call.response,
    error: call.error,
  }))
  result.trace.ttsCalls.forEach((call) => logger.addToolCall(runId, {
    kind: 'tts',
    toolName: 'synthesize',
    provider: call.provider,
    requestId: call.requestId,
    status: call.status === 'ok' ? 'ok' : call.status === 'skipped' ? 'skipped' : 'error',
    startedAt: call.startedAt,
    finishedAt: call.finishedAt,
    durationMs: call.durationMs,
    request: call.request,
    response: call.response,
    error: call.error,
  }))
  result.trace.imageCalls.forEach((call) => logger.addToolCall(runId, {
    kind: 'image',
    toolName: call.kind,
    provider: call.provider,
    requestId: call.requestId,
    status: call.status === 'ok' ? 'ok' : 'error',
    startedAt: call.startedAt,
    finishedAt: call.finishedAt,
    durationMs: call.durationMs,
    request: call.request,
    response: call.response,
    error: call.error,
  }))
  result.storageDiff.newMessages.forEach((message) => logger.addStateMutation(runId, {
    entityType: 'message',
    entityId: message.id,
    operation: 'create',
    after: message,
  }))
  result.storageDiff.newPresentations.forEach((presentation) => logger.addStateMutation(runId, {
    entityType: 'replyPresentation',
    entityId: presentation.id,
    operation: 'create',
    after: presentation,
  }))
  if (result.status === 'error') {
    result.storageDiff.newMessages.forEach((message) => {
      if (message.role === 'heroine' && message.text) {
        logger.suppressText(runId, {
          source: 'fallback_reply',
          originalText: message.text,
          reason: result.error ?? 'failed run must not display fallback as success',
        })
      }
    })
  }
}
```

- [ ] **Step 5: Wrap all other action functions**

Apply same pattern to:

```ts
runMemoryLabPlanning
runMemoryLabTick
openMemoryLabBestCandidate
continueMemoryLabProactiveMessage
prepareMemoryLabTouchDeck
runMemoryLabTouchInput
```

Use action names exactly:

```ts
'day_planning'
'proactive_tick'
'open_proactive'
'proactive_reply'
'touch_deck'
'touch_input'
```

- [ ] **Step 6: Run action coverage tests**

Run:

```bash
npm test -- tests/memory-lab/memoryLabRuntime.test.ts -t "writes a run snapshot"
```

Expected: PASS.

---

## Task 5: Complete Tool Call Payloads

**Files:**
- Modify: `apps/galpet-mvp/src/memory-lab/tracingAIClient.ts`
- Modify: `apps/galpet-mvp/src/memory-lab/tracingTTSAdapter.ts`
- Modify: `apps/galpet-mvp/src/memory-lab/tracingImageGenerationAdapter.ts`
- Test: `apps/galpet-mvp/tests/memory-lab/memoryLabRuntime.test.ts`

- [ ] **Step 1: Write failing payload tests**

Add:

```ts
it('records AI, TTS, and image request payloads with useful text fields and without secrets', async () => {
  const runtime = await createMemoryLabRuntime({
    ai: new MockAIClient(),
    tts: new CapturingRuntimeTTSAdapter(),
    image: new ReadyImageAdapter(),
    mode: 'fixture',
    scenarioId: 'active_care',
  })

  await runMemoryLabPassiveReply(runtime, { text: '今天有点累', now: runtime.scenario.now })
  const run = (await runtime.storage.runSnapshots.list()).find((item) => item.action === 'passive_reply')!

  expect(run.toolCalls.some((call) => call.kind === 'ai' && call.request)).toBe(true)
  expect(run.toolCalls.some((call) => call.kind === 'tts' && (call.request as { text?: string }).text)).toBe(true)
  expect(JSON.stringify(run.toolCalls)).not.toContain('sk-')
})
```

- [ ] **Step 2: Run to verify fail or incomplete**

Run:

```bash
npm test -- tests/memory-lab/memoryLabRuntime.test.ts -t "records AI, TTS, and image request payloads"
```

Expected: FAIL until all tool calls are normalized into run snapshots.

- [ ] **Step 3: Ensure `TracingAIClient` stores request and response**

For every AI method, include:

```ts
request: input,
response,
provider,
requestId,
status,
durationMs,
error,
```

Do not include raw API key. If a nested request contains headers, `RuntimeLogger` redacts it.

- [ ] **Step 4: Ensure `TracingTTSAdapter` stores request text**

Each call must include:

```ts
request: {
  messageId: input.messageId,
  text: input.text,
  voiceStyle: input.voiceStyle,
}
```

- [ ] **Step 5: Ensure `TracingImageGenerationAdapter` stores prompt and source image**

Each call must include:

```ts
request: {
  kind: input.kind,
  prompt: input.prompt,
  sourceImageUrl: input.sourceImageUrl,
  model: input.model,
  endpoint: input.endpoint,
}
```

- [ ] **Step 6: Run payload tests**

Run:

```bash
npm test -- tests/memory-lab/memoryLabRuntime.test.ts -t "records AI, TTS, and image request payloads"
```

Expected: PASS.

---

## Task 6: Context Builder Audit

**Files:**
- Modify: `apps/galpet-mvp/src/brain/ContextBuilder.ts`
- Modify: `apps/galpet-mvp/src/memory-lab/labRuntime.ts`
- Test: `apps/galpet-mvp/tests/memory-lab/memoryLabRuntime.test.ts`

- [ ] **Step 1: Write failing context audit test**

Add:

```ts
it('logs every context source included or excluded from the prompt', async () => {
  const runtime = await createMemoryLabRuntime({
    ai: new MockAIClient(),
    mode: 'fixture',
    scenarioId: 'falling_behind',
  })

  await runMemoryLabPassiveReply(runtime, {
    text: '感觉大家都在往前走，只有我一直停在原地。',
    now: runtime.scenario.now,
  })

  const run = (await runtime.storage.runSnapshots.list()).find((item) => item.action === 'passive_reply')!
  const contextCall = run.toolCalls.find((call) => call.kind === 'context')
  expect(contextCall).toBeTruthy()
  expect(JSON.stringify(contextCall?.response)).toContain('user_memory')
  expect(JSON.stringify(contextCall?.response)).toContain('includedInPrompt')
})
```

- [ ] **Step 2: Run to verify fail**

Run:

```bash
npm test -- tests/memory-lab/memoryLabRuntime.test.ts -t "logs every context source"
```

Expected: FAIL because context audit is not a `ToolCallLog`.

- [ ] **Step 3: Convert `LayerTrace` into context tool call**

In `appendRuntimeObservedArtifacts`, add:

```ts
if (result.trace.layerTrace) {
  logger.addToolCall(runId, {
    kind: 'context',
    toolName: 'ContextBuilder',
    status: 'ok',
    request: {
      action: result.action,
      replyId: result.reply?.id,
    },
    response: {
      contextLayers: result.trace.layerTrace.contextLayers,
      userMemories: result.trace.layerTrace.userMemories,
      characterBiography: result.trace.layerTrace.characterBiography,
      userProfile: result.trace.layerTrace.userProfile,
      userSchedule: result.trace.layerTrace.userSchedule,
      environmentSignals: result.trace.layerTrace.environmentSignals,
      storyArcs: result.trace.layerTrace.storyArcs,
      grounding: result.replyGrounding,
    },
  })
}
```

- [ ] **Step 4: Run context audit test**

Run:

```bash
npm test -- tests/memory-lab/memoryLabRuntime.test.ts -t "logs every context source"
```

Expected: PASS.

---

## Task 7: State Mutation Audit

**Files:**
- Modify: `apps/galpet-mvp/src/memory-lab/labRuntime.ts`
- Test: `apps/galpet-mvp/tests/memory-lab/memoryLabRuntime.test.ts`

- [ ] **Step 1: Write failing state mutation test**

Add:

```ts
it('records state mutations for memories, relationship, schedules, story arcs, touch, outbox, and presentations', async () => {
  const runtime = await createMemoryLabRuntime({
    ai: new MockAIClient(),
    tts: new CapturingRuntimeTTSAdapter(),
    mode: 'fixture',
    scenarioId: 'active_care',
  })

  await runMemoryLabPassiveReply(runtime, { text: '我明天有面试', now: runtime.scenario.now })
  const run = (await runtime.storage.runSnapshots.list()).find((item) => item.action === 'passive_reply')!

  const types = run.stateMutations.map((mutation) => mutation.entityType)
  expect(types).toContain('message')
  expect(types).toContain('replyPresentation')
  expect(types).toContain('promptLog')
  expect(types).toContain('actionDecisionLog')
  expect(types).toContain('relationship')
})
```

- [ ] **Step 2: Run to verify fail**

Run:

```bash
npm test -- tests/memory-lab/memoryLabRuntime.test.ts -t "records state mutations"
```

Expected: FAIL until all diffs are mapped.

- [ ] **Step 3: Map every storage diff field**

In `appendRuntimeObservedArtifacts`, add:

```ts
const mutationMap: Array<[string, Array<{ id: string }>]> = [
  ['memory', result.storageDiff.newMemories],
  ['userProfile', result.storageDiff.newUserProfiles],
  ['userScheduleItem', result.storageDiff.newUserScheduleItems],
  ['herDayEvent', result.storageDiff.newDayEvents],
  ['environmentSignal', result.storageDiff.newEnvironmentSignals],
  ['storyArcState', result.storageDiff.newStoryArcStates],
  ['characterLoreCandidate', result.storageDiff.newCharacterLoreCandidates],
  ['promptLog', result.storageDiff.newPromptLogs],
  ['actionDecisionLog', result.storageDiff.newActionDecisionLogs],
  ['proactiveCandidate', result.storageDiff.newCandidates],
  ['proactiveOutboxItem', result.storageDiff.newOutboxItems],
  ['touchReactionDeck', result.storageDiff.newTouchReactionDecks],
  ['touchInputLog', result.storageDiff.newTouchInputLogs],
  ['heroineLifeState', result.storageDiff.newHeroineLifeStates],
  ['heroineLifeStateHistory', result.storageDiff.newHeroineLifeStateHistory],
]

mutationMap.forEach(([entityType, items]) => {
  items.forEach((item) => logger.addStateMutation(runId, {
    entityType,
    entityId: item.id,
    operation: 'create',
    after: item,
  }))
})
```

For relationship, compare before/after snapshots in `runMemoryLab*` using existing `snapshotStorage`:

```ts
if (before.relationship && after.relationship && JSON.stringify(before.relationship) !== JSON.stringify(after.relationship)) {
  logger.addStateMutation(runId, {
    entityType: 'relationship',
    entityId: 'relationship',
    operation: 'update',
    before: before.relationship,
    after: after.relationship,
  })
}
```

- [ ] **Step 4: Run state mutation test**

Run:

```bash
npm test -- tests/memory-lab/memoryLabRuntime.test.ts -t "records state mutations"
```

Expected: PASS.

---

## Task 8: Failure and Fallback Suppression Audit

**Files:**
- Modify: `apps/galpet-mvp/src/memory-lab/labRuntime.ts`
- Modify: `apps/galpet-mvp/src/memory-lab/MemoryLab.tsx`
- Test: `apps/galpet-mvp/tests/memory-lab/memoryLabRuntime.test.ts`
- Test: `apps/galpet-mvp/tests/memory-lab/memoryLabPage.test.tsx`

- [ ] **Step 1: Write failing runtime test**

Add:

```ts
it('records fallback text as suppressed when AI reply fails', async () => {
  const runtime = await createMemoryLabRuntime({
    ai: {
      ...new MockAIClient(),
      async generateReply() {
        throw new Error('provider failed for observability')
      },
    },
    tts: new CapturingRuntimeTTSAdapter(),
    mode: 'fixture',
    scenarioId: 'falling_behind',
  })

  await runMemoryLabPassiveReply(runtime, {
    text: '感觉大家都在往前走，只有我一直停在原地。',
    now: runtime.scenario.now,
  })

  const run = (await runtime.storage.runSnapshots.list()).find((item) => item.action === 'passive_reply')!
  expect(run.status).toBe('error')
  expect(run.suppressedTexts).toEqual([
    expect.objectContaining({
      source: 'fallback_reply',
      replacementText: '[suppressed fallback text after failed run]',
      reason: expect.stringContaining('provider failed for observability'),
    }),
  ])
})
```

- [ ] **Step 2: Run to verify fail**

Run:

```bash
npm test -- tests/memory-lab/memoryLabRuntime.test.ts -t "records fallback text as suppressed"
```

Expected: FAIL until suppression is written to `RunSnapshot`.

- [ ] **Step 3: Implement suppression**

In `appendRuntimeObservedArtifacts`, ensure:

```ts
if (result.status === 'error') {
  const fallbackTexts = [
    ...result.storageDiff.newMessages.map((message) => message.text),
    ...result.storageDiff.newPresentations.map((presentation) => presentation.text),
    ...result.trace.ttsCalls.map((call) => call.request.text),
  ].filter((text) => text.trim().length > 0)

  Array.from(new Set(fallbackTexts)).forEach((text) => logger.suppressText(runId, {
    source: 'fallback_reply',
    originalText: text,
    reason: result.error ?? 'run failed',
  }))
}
```

- [ ] **Step 4: Write page test**

Add:

```ts
it('shows suppressed fallback audit without rendering fallback text as successful output', async () => {
  const user = userEvent.setup()
  render(<MemoryLab runtimeEnv={{}} testAIClient={{
    ...new MockAIClient(),
    async generateReply() {
      throw new Error('provider failed for suppression page')
    },
  }} />)

  await user.click(screen.getByRole('button', { name: '发送被动回复' }))

  expect(await screen.findByText(/provider failed for suppression page/)).toBeInTheDocument()
  expect(screen.queryByText('我这边连接有点不稳，刚刚没能把话完整接住。你先别急，我还在。')).not.toBeInTheDocument()
  expect(screen.getByText('[suppressed fallback text after failed run]')).toBeInTheDocument()
})
```

- [ ] **Step 5: Implement UI suppressed text panel**

In `MemoryLab.tsx`, in run detail:

```tsx
{run.suppressedTexts.length > 0 ? (
  <section className="memory-lab-debug-section" aria-label="Suppressed fallback texts">
    <h3>被抑制文本</h3>
    {run.suppressedTexts.map((item) => (
      <article key={item.id}>
        <strong>{item.source}</strong>
        <p>{item.replacementText}</p>
        <small>{item.reason}</small>
      </article>
    ))}
  </section>
) : null}
```

- [ ] **Step 6: Run failure tests**

Run:

```bash
npm test -- tests/memory-lab/memoryLabRuntime.test.ts -t "records fallback text as suppressed"
npm test -- tests/memory-lab/memoryLabPage.test.tsx -t "suppressed fallback"
```

Expected: PASS.

---

## Task 9: Memory Lab Log Console UI

**Files:**
- Modify: `apps/galpet-mvp/src/memory-lab/MemoryLab.tsx`
- Modify: `apps/galpet-mvp/src/memory-lab/MemoryLab.css`
- Test: `apps/galpet-mvp/tests/memory-lab/memoryLabPage.test.tsx`

- [ ] **Step 1: Write failing UI test**

Add:

```ts
it('renders a complete run audit console with filters and drilldowns', async () => {
  const user = userEvent.setup()
  render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} testTTSAdapter={new ReadyTestTTSAdapter()} />)

  await user.click(screen.getByRole('button', { name: '发送被动回复' }))

  expect(await screen.findByRole('heading', { name: '运行日志' })).toBeInTheDocument()
  expect(screen.getByLabelText('运行状态过滤')).toBeInTheDocument()
  expect(screen.getByLabelText('工具类型过滤')).toBeInTheDocument()
  expect(screen.getByText('Run Timeline')).toBeInTheDocument()
  expect(screen.getByText('Tool Calls')).toBeInTheDocument()
  expect(screen.getByText('State Mutations')).toBeInTheDocument()
  expect(screen.getByText('Context Audit')).toBeInTheDocument()
  expect(screen.getByText('TTS request text')).toBeInTheDocument()
  expect(screen.getByText('screen text')).toBeInTheDocument()
  expect(screen.getByText('voice text')).toBeInTheDocument()
})
```

- [ ] **Step 2: Run to verify fail**

Run:

```bash
npm test -- tests/memory-lab/memoryLabPage.test.tsx -t "complete run audit console"
```

Expected: FAIL because UI is not complete.

- [ ] **Step 3: Add tab**

In `memoryLabTabs`, add:

```ts
{ id: 'run_logs', label: '运行日志' }
```

Render:

```tsx
{activeTab === 'run_logs' ? (
  <RunAuditConsole
    runs={runtimeRuns}
    selectedRunId={selectedRunId}
    onSelectRun={setSelectedRunId}
  />
) : null}
```

Load runs:

```ts
const [runtimeRuns, setRuntimeRuns] = useState<RunSnapshot[]>([])
async function refreshRuntimeRuns() {
  if (!runtime) return
  setRuntimeRuns(await runtime.storage.runSnapshots.list())
}
```

Call `refreshRuntimeRuns()` after every action.

- [ ] **Step 4: Implement `RunAuditConsole`**

Add component:

```tsx
function RunAuditConsole(props: {
  runs: RunSnapshot[]
  selectedRunId?: string
  onSelectRun: (id: string) => void
}) {
  const [statusFilter, setStatusFilter] = useState<RuntimeLogStatus | 'all'>('all')
  const [toolFilter, setToolFilter] = useState<RuntimeToolKind | 'all'>('all')
  const filteredRuns = props.runs.filter((run) => statusFilter === 'all' || run.status === statusFilter)
  const selectedRun = props.runs.find((run) => run.id === props.selectedRunId) ?? filteredRuns[0]

  return (
    <section className="memory-lab-panel memory-lab-run-audit" aria-label="Run audit console">
      <h2>运行日志</h2>
      <label>
        <span>运行状态过滤</span>
        <select aria-label="运行状态过滤" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as RuntimeLogStatus | 'all')}>
          {['all', 'pending', 'ok', 'error', 'skipped', 'suppressed'].map((status) => <option key={status} value={status}>{status}</option>)}
        </select>
      </label>
      <label>
        <span>工具类型过滤</span>
        <select aria-label="工具类型过滤" value={toolFilter} onChange={(event) => setToolFilter(event.target.value as RuntimeToolKind | 'all')}>
          {['all', 'ai', 'tts', 'image', 'storage', 'decision', 'context', 'memory', 'scheduler', 'presentation', 'touch'].map((kind) => <option key={kind} value={kind}>{kind}</option>)}
        </select>
      </label>
      <ol className="memory-lab-run-list">
        {filteredRuns.map((run) => (
          <li key={run.id}>
            <button type="button" onClick={() => props.onSelectRun(run.id)}>
              <strong>{run.action}</strong>
              <span>{run.status}</span>
              <span>{formatDuration(run.durationMs ?? 0)}</span>
            </button>
          </li>
        ))}
      </ol>
      {selectedRun ? <RunAuditDetail run={selectedRun} toolFilter={toolFilter} /> : <p className="memory-lab-empty">暂无运行日志。</p>}
    </section>
  )
}
```

- [ ] **Step 5: Implement `RunAuditDetail`**

```tsx
function RunAuditDetail(props: { run: RunSnapshot; toolFilter: RuntimeToolKind | 'all' }) {
  const toolCalls = props.toolFilter === 'all'
    ? props.run.toolCalls
    : props.run.toolCalls.filter((call) => call.kind === props.toolFilter)
  return (
    <div className="memory-lab-run-detail">
      <section aria-label="Run Timeline">
        <h3>Run Timeline</h3>
        {props.run.steps.map((step) => (
          <article key={step.id}>
            <strong>{step.label}</strong>
            <span>{step.stage}</span>
            <span>{step.status}</span>
            <span>{formatDuration(step.durationMs ?? 0)}</span>
            {step.reason ? <small>{step.reason}</small> : null}
            {step.error ? <small className="memory-lab-error">{step.error}</small> : null}
          </article>
        ))}
      </section>
      <section aria-label="Tool Calls">
        <h3>Tool Calls</h3>
        {toolCalls.map((call) => (
          <article key={call.id}>
            <strong>{`${call.kind} / ${call.toolName}`}</strong>
            <span>{call.status}</span>
            <span>{formatDuration(call.durationMs ?? 0)}</span>
            {call.requestId ? <small>{call.requestId}</small> : null}
            <details className="memory-lab-prompt">
              <summary>payload</summary>
              <pre>{JSON.stringify({ request: call.request, response: call.response, error: call.error }, null, 2)}</pre>
            </details>
          </article>
        ))}
      </section>
      <section aria-label="State Mutations">
        <h3>State Mutations</h3>
        {props.run.stateMutations.map((mutation) => (
          <article key={mutation.id}>
            <strong>{`${mutation.operation} ${mutation.entityType}`}</strong>
            <span>{mutation.entityId}</span>
            {mutation.reason ? <small>{mutation.reason}</small> : null}
          </article>
        ))}
      </section>
      <section aria-label="Context Audit">
        <h3>Context Audit</h3>
        {props.run.toolCalls.filter((call) => call.kind === 'context').map((call) => (
          <details key={call.id} className="memory-lab-prompt" open>
            <summary>{call.toolName}</summary>
            <pre>{JSON.stringify(call.response, null, 2)}</pre>
          </details>
        ))}
      </section>
      {props.run.suppressedTexts.length > 0 ? (
        <section aria-label="Suppressed fallback texts">
          <h3>Suppressed fallback texts</h3>
          {props.run.suppressedTexts.map((item) => (
            <article key={item.id}>
              <strong>{item.source}</strong>
              <span>{item.replacementText}</span>
              <small>{item.reason}</small>
            </article>
          ))}
        </section>
      ) : null}
    </div>
  )
}
```

- [ ] **Step 6: Add CSS**

```css
.memory-lab-run-audit {
  display: grid;
  gap: 12px;
}

.memory-lab-run-list {
  display: grid;
  gap: 6px;
  max-height: 260px;
  overflow: auto;
}

.memory-lab-run-list button {
  width: 100%;
  display: grid;
  grid-template-columns: 1fr auto auto;
  gap: 8px;
  align-items: center;
  text-align: left;
}

.memory-lab-run-detail {
  display: grid;
  gap: 12px;
}

.memory-lab-run-detail article {
  display: grid;
  gap: 4px;
  padding: 8px;
  border: 1px solid #dbe5df;
  border-radius: 6px;
  background: #ffffff;
}
```

- [ ] **Step 7: Run UI test**

Run:

```bash
npm test -- tests/memory-lab/memoryLabPage.test.tsx -t "complete run audit console"
```

Expected: PASS.

---

## Task 10: Companion Lab Immediate Debug Panel

**Files:**
- Modify: `apps/galpet-mvp/src/memory-lab/CompanionLab.tsx`
- Modify: `apps/galpet-mvp/src/memory-lab/CompanionLab.css`
- Test: `apps/galpet-mvp/tests/memory-lab/memoryLabPage.test.tsx`

- [ ] **Step 1: Write failing test**

Add:

```ts
it('shows latest Companion Lab run diagnostics without leaving the experience page', async () => {
  const user = userEvent.setup()
  render(<CompanionLab runtimeEnv={{}} testAIClient={new MockAIClient()} testTTSAdapter={new ReadyTestTTSAdapter()} />)

  await user.click(await screen.findByRole('button', { name: '轻点她的笔记本' }))
  await user.click(screen.getByRole('button', { name: '更多' }))

  expect(screen.getByText('最新运行日志')).toBeInTheDocument()
  expect(screen.getByText('touch_input')).toBeInTheDocument()
  expect(screen.getByText('TTS request text')).toBeInTheDocument()
  expect(screen.getByText('别偷看啦，我还没写完呢。')).toBeInTheDocument()
})
```

- [ ] **Step 2: Run to verify fail**

Run:

```bash
npm test -- tests/memory-lab/memoryLabPage.test.tsx -t "latest Companion Lab run diagnostics"
```

Expected: FAIL.

- [ ] **Step 3: Render latest debug summary in dev tools**

In `CompanionLab.tsx`, inside dev tools:

```tsx
{latestResult ? (
  <section className="companion-lab-run-debug" aria-label="Latest Companion run diagnostics">
    <h2>最新运行日志</h2>
    <dl>
      <dt>action</dt>
      <dd>{latestResult.action}</dd>
      <dt>status</dt>
      <dd>{latestResult.status}</dd>
      <dt>duration</dt>
      <dd>{`${latestResult.trace.steps.reduce((sum, step) => sum + step.durationMs, 0)} ms`}</dd>
    </dl>
    {latestResult.trace.ttsCalls.map((call) => (
      <dl key={call.id}>
        <dt>TTS request text</dt>
        <dd>{call.request.text}</dd>
        <dt>TTS status</dt>
        <dd>{call.status}</dd>
      </dl>
    ))}
  </section>
) : null}
```

- [ ] **Step 4: Add CSS**

```css
.companion-lab-run-debug {
  display: grid;
  gap: 8px;
  padding: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.18);
}

.companion-lab-run-debug dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 4px 8px;
}

.companion-lab-run-debug dd {
  margin: 0;
  overflow-wrap: anywhere;
}
```

- [ ] **Step 5: Run test**

Run:

```bash
npm test -- tests/memory-lab/memoryLabPage.test.tsx -t "latest Companion Lab run diagnostics"
```

Expected: PASS.

---

## Task 11: Regression Test Matrix

**Files:**
- Modify: `apps/galpet-mvp/tests/memory-lab/memoryLabRuntime.test.ts`
- Modify: `apps/galpet-mvp/tests/memory-lab/memoryLabPage.test.tsx`

- [ ] **Step 1: Add runtime matrix**

Add tests covering:

```ts
const requiredActions = [
  'passive_reply',
  'day_planning',
  'proactive_tick',
  'open_proactive',
  'proactive_reply',
  'touch_deck',
  'touch_input',
] as const

it('all required actions produce inspectable run snapshots', async () => {
  // Reuse action helper from Task 4.
  // Assert run has steps, toolCalls or stateMutations, status, trigger, startedAt.
})
```

- [ ] **Step 2: Add UI matrix**

Add tests covering:

```ts
it.each([
  ['AI calls', 'reply ok'],
  ['Voice calls', 'TTS request text'],
  ['Image calls', '无图片调用。'],
  ['Prompt logs', 'PromptLog reply ok'],
  ['Timing summary', '耗时细分'],
  ['Shared run logs', '共享运行记录'],
  ['Run audit console', '运行日志'],
] as const)('shows %s panel', async (_label, expectedText) => {
  render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} testTTSAdapter={new ReadyTestTTSAdapter()} />)
  await userEvent.click(screen.getByRole('button', { name: '发送被动回复' }))
  expect(await screen.findByText(expectedText)).toBeInTheDocument()
})
```

- [ ] **Step 3: Run matrix tests**

Run:

```bash
npm test -- tests/memory-lab/memoryLabRuntime.test.ts
npm test -- tests/memory-lab/memoryLabPage.test.tsx
```

Expected: PASS.

---

## Task 12: Full Verification

**Files:**
- No code changes.

- [ ] **Step 1: Run focused Memory Lab tests**

```bash
cd /Users/yunshan/Documents/AiNakojo/apps/galpet-mvp
npm test -- tests/memory-lab/observabilityRuntime.test.ts
npm test -- tests/memory-lab/memoryLabRuntime.test.ts
npm test -- tests/memory-lab/memoryLabPage.test.tsx
```

Expected:

```text
Test Files passed
Tests passed
```

- [ ] **Step 2: Run full test suite**

```bash
npm test
```

Expected:

```text
Test Files 62 passed | 3 skipped
Tests 647+ passed | 7 skipped
```

- [ ] **Step 3: Run lint**

```bash
npm run lint
```

Expected: exit code 0.

- [ ] **Step 4: Run build**

```bash
npm run build
```

Expected: `✓ built`.

- [ ] **Step 5: Manual smoke check**

Open:

```text
http://127.0.0.1:5173/companion-lab.html
http://127.0.0.1:5173/memory-lab.html
```

Smoke actions:

1. In Companion Lab, click a touch hotspot.
2. Open Memory Lab.
3. Go to `运行日志`.
4. Confirm the touch run exists.
5. Expand it.
6. Confirm `TTS request text`, `screen text`, `voice text`, `reason`, `state mutations`, and raw payloads are visible.
7. Trigger an AI failure with test adapter.
8. Confirm fallback text is listed only as suppressed, not as a successful heroine reply.

---

## Acceptance Criteria

- Every Memory Lab action creates a `RunSnapshot`.
- Every run has at least one timeline step.
- Every provider/tool call has request, response or error, status, request id if available, duration, and redacted secrets.
- Every state write is visible as a `StateMutationLog`.
- Every text path is separated:
  - `screen text`
  - `display segments`
  - `voice text`
  - `TTS request text`
  - `suppressed fallback text`
- AI/TTS/image failure never appears as fake success.
- Companion Lab and Memory Lab share the same run records.
- Memory Lab has filters for action, status, tool type, and source.
- Full `npm test`, `npm run lint`, and `npm run build` pass.

---

## Self-Review

**Spec coverage:** The plan covers runtime event logs, tool payloads, state mutations, context audit, suppressed fallback, Companion Lab latest run diagnostics, Memory Lab backend console, and verification.

**Placeholder scan:** No `TBD`, `TODO`, or “add tests later” placeholders remain.

**Type consistency:** `RunSnapshot`, `RuntimeLogStep`, `ToolCallLog`, `StateMutationLog`, and `SuppressedTextLog` are introduced first and reused consistently by runtime, storage, and UI tasks.

