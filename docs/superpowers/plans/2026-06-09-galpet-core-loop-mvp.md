# GalPet Core Loop MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status after 2026-06-09 reality audit:** Do not execute this plan as-is. It correctly identifies the desired modules, but several task snippets hard-code the sweet-shop route and would produce a scripted demo with real AI calls around it. Use [2026-06-09-galpet-real-core-loop-mvp.md](2026-06-09-galpet-real-core-loop-mvp.md) instead.

**Goal:** Build a real local-first GalPet MVP where a user message is extracted into memory, changes "her day", creates an anchored proactive message, drives a Galgame choice, updates relationship state, publishes a feed post, and triggers a second private chat return.

**Architecture:** Create a new React/Vite app at `apps/galpet-mvp`. Keep product logic in a framework-independent `brain` layer, persist all state through a `StorageAdapter`, call DeepSeek through an `AIClient`, and make UI a thin renderer over the local brain. Tests use mock AI, while runtime and smoke verification use real DeepSeek.

**Tech Stack:** React, Vite, TypeScript, Vitest, Testing Library, Dexie/IndexedDB, Zod, lucide-react, CSS fallback Live2D controller, optional Vite DeepSeek proxy.

---

## Non-Negotiable Scope

- Build a real product loop, not a hard-coded click demo.
- Runtime core chain must call AI for reply, memory extraction, her-day planning, proactive copy, and feed backflow copy.
- Tests may use deterministic mock AI.
- No account system, payment, real mobile widget, camera, read-screen, desktop app, vector search, or self-hosted product server.
- No API key in committed files. Use `.env.local` and local developer input only.
- GPL/AGPL projects are architecture references only; do not copy code.

## File Structure

Create this structure:

```text
apps/
└── galpet-mvp/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── tsconfig.json
    ├── tsconfig.node.json
    ├── vite.config.ts
    ├── vitest.config.ts
    ├── src/
    │   ├── ai/
    │   │   ├── aiClient.ts
    │   │   ├── deepSeekClient.ts
    │   │   ├── mockAIClient.ts
    │   │   ├── prompts.ts
    │   │   └── schemas.ts
    │   ├── app/
    │   │   ├── App.tsx
    │   │   ├── appStore.tsx
    │   │   └── routes.ts
    │   ├── brain/
    │   │   ├── choiceEngine.ts
    │   │   ├── feedLoop.ts
    │   │   ├── herDayPlanner.ts
    │   │   ├── localBrain.ts
    │   │   ├── memoryExtractor.ts
    │   │   ├── proactiveEngine.ts
    │   │   ├── relationshipEngine.ts
    │   │   └── seed.ts
    │   ├── domain/
    │   │   ├── ids.ts
    │   │   ├── time.ts
    │   │   └── types.ts
    │   ├── live2d/
    │   │   ├── fallbackLive2DController.ts
    │   │   └── live2DController.ts
    │   ├── platform/
    │   │   ├── platformAdapter.ts
    │   │   └── webPlatformAdapter.ts
    │   ├── storage/
    │   │   ├── dexieStorageAdapter.ts
    │   │   ├── inMemoryStorageAdapter.ts
    │   │   └── storageAdapter.ts
    │   ├── test/
    │   │   ├── renderWithApp.tsx
    │   │   └── testFactories.ts
    │   ├── ui/
    │   │   ├── AdminPanel.tsx
    │   │   ├── ChatPanel.tsx
    │   │   ├── ChoiceBar.tsx
    │   │   ├── FeedPanel.tsx
    │   │   ├── HeroineStage.tsx
    │   │   ├── LockScreenSim.tsx
    │   │   ├── PhotoModal.tsx
    │   │   └── Shell.tsx
    │   ├── main.tsx
    │   └── styles.css
    └── tests/
        ├── ai/
        ├── brain/
        ├── integration/
        ├── storage/
        └── ui/
```

## Milestones

1. Skeleton compiles with tests.
2. Mock AI integration test runs the full sweet-shop loop.
3. UI runs the full loop against mock AI.
4. DeepSeek client passes schema tests and logs failures.
5. Real DeepSeek smoke test runs the chain without hard-coded content.
6. Build passes and no committed API key is present.

---

### Task 1: Bootstrap App Skeleton

**Files:**
- Create: `apps/galpet-mvp/package.json`
- Create: `apps/galpet-mvp/index.html`
- Create: `apps/galpet-mvp/tsconfig.json`
- Create: `apps/galpet-mvp/tsconfig.node.json`
- Create: `apps/galpet-mvp/vite.config.ts`
- Create: `apps/galpet-mvp/vitest.config.ts`
- Create: `apps/galpet-mvp/.env.example`
- Create: `apps/galpet-mvp/src/main.tsx`
- Create: `apps/galpet-mvp/src/app/App.tsx`
- Create: `apps/galpet-mvp/src/styles.css`

- [ ] **Step 1: Create package manifest**

Create `apps/galpet-mvp/package.json`:

```json
{
  "name": "galpet-mvp",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:smoke:deepseek": "vitest run tests/integration/deepseekSmoke.test.ts --runInBand"
  },
  "dependencies": {
    "@vitejs/plugin-react": "^4.3.4",
    "dexie": "^4.0.11",
    "lucide-react": "^0.468.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "zod": "^3.24.1"
  },
  "devDependencies": {
    "@testing-library/jest-dom": "^6.6.3",
    "@testing-library/react": "^16.1.0",
    "@testing-library/user-event": "^14.5.2",
    "@types/node": "^22.10.2",
    "@types/react": "^18.3.18",
    "@types/react-dom": "^18.3.5",
    "jsdom": "^25.0.1",
    "typescript": "^5.7.2",
    "vite": "^6.0.3",
    "vitest": "^2.1.8"
  }
}
```

- [ ] **Step 2: Add Vite and Vitest configuration**

Create `apps/galpet-mvp/vite.config.ts`:

```ts
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: env.DEEPSEEK_API_KEY
        ? {
            '/api/deepseek': {
              target: 'https://api.deepseek.com',
              changeOrigin: true,
              rewrite: (path) => path.replace(/^\/api\/deepseek/, ''),
              headers: {
                Authorization: `Bearer ${env.DEEPSEEK_API_KEY}`
              }
            }
          }
        : undefined
    }
  };
});
```

Create `apps/galpet-mvp/vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true
  }
});
```

- [ ] **Step 3: Add TypeScript config**

Create `apps/galpet-mvp/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "allowJs": false,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "allowSyntheticDefaultImports": true,
    "strict": true,
    "forceConsistentCasingInFileNames": true,
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx"
  },
  "include": ["src", "tests"],
  "references": [{ "path": "./tsconfig.node.json" }]
}
```

Create `apps/galpet-mvp/tsconfig.node.json`:

```json
{
  "compilerOptions": {
    "composite": true,
    "skipLibCheck": true,
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "allowSyntheticDefaultImports": true
  },
  "include": ["vite.config.ts", "vitest.config.ts"]
}
```

- [ ] **Step 4: Add starter UI**

Create `apps/galpet-mvp/index.html`:

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>GalPet MVP</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

Create `apps/galpet-mvp/src/main.tsx`:

```tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './app/App';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

Create `apps/galpet-mvp/src/app/App.tsx`:

```tsx
export function App() {
  return (
    <main className="app-shell">
      <h1>GalPet MVP</h1>
      <p>核心闭环开发中</p>
    </main>
  );
}
```

Create `apps/galpet-mvp/src/styles.css`:

```css
* {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: #f6f1ea;
  color: #1b1b1f;
}

.app-shell {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
}
```

Create `apps/galpet-mvp/.env.example`:

```bash
DEEPSEEK_API_KEY=
VITE_DEEPSEEK_MODEL=deepseek-chat
VITE_DEEPSEEK_BASE_URL=/api/deepseek
```

- [ ] **Step 5: Install and verify**

Run:

```bash
cd apps/galpet-mvp
npm install
npm run build
```

Expected: build exits with code 0 and creates `apps/galpet-mvp/dist/`.

- [ ] **Step 6: Commit**

```bash
git add apps/galpet-mvp/package.json apps/galpet-mvp/package-lock.json apps/galpet-mvp/index.html apps/galpet-mvp/tsconfig.json apps/galpet-mvp/tsconfig.node.json apps/galpet-mvp/vite.config.ts apps/galpet-mvp/vitest.config.ts apps/galpet-mvp/.env.example apps/galpet-mvp/src/main.tsx apps/galpet-mvp/src/app/App.tsx apps/galpet-mvp/src/styles.css
git commit -m "chore: bootstrap galpet mvp app"
```

---

### Task 2: Domain Types and Test Factories

**Files:**
- Create: `apps/galpet-mvp/src/domain/types.ts`
- Create: `apps/galpet-mvp/src/domain/ids.ts`
- Create: `apps/galpet-mvp/src/domain/time.ts`
- Create: `apps/galpet-mvp/src/test/setup.ts`
- Create: `apps/galpet-mvp/src/test/testFactories.ts`
- Create: `apps/galpet-mvp/tests/brain/domainTypes.test.ts`

- [ ] **Step 1: Write domain test**

Create `apps/galpet-mvp/tests/brain/domainTypes.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { clampRelationshipValue, createId } from '../../src/domain/ids';
import { fixedNow } from '../../src/domain/time';
import { makeRelationshipState } from '../../src/test/testFactories';

describe('domain helpers', () => {
  it('creates stable prefixed ids', () => {
    expect(createId('msg', 'abc')).toBe('msg_abc');
  });

  it('clamps relationship values from 0 to 100', () => {
    expect(clampRelationshipValue(-1)).toBe(0);
    expect(clampRelationshipValue(42)).toBe(42);
    expect(clampRelationshipValue(101)).toBe(100);
  });

  it('creates test relationship state with current stage', () => {
    expect(makeRelationshipState({ affection: 61 }).stage).toBe('warm');
  });

  it('uses a deterministic test clock', () => {
    expect(fixedNow()).toBe('2026-06-09T12:00:00.000Z');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/brain/domainTypes.test.ts
```

Expected: FAIL because `../../src/domain/ids` does not exist.

- [ ] **Step 3: Add domain types**

Create `apps/galpet-mvp/src/domain/types.ts`:

```ts
export type RelationshipStage = 'stranger' | 'familiar' | 'warm' | 'close';

export type Persona = {
  id: string;
  name: string;
  background: string;
  speechStyle: string;
  preferences: string[];
  taboos: string[];
  relationshipRules: string;
  storyPremise: string;
};

export type Message = {
  id: string;
  role: 'user' | 'heroine' | 'system';
  text: string;
  createdAt: string;
  source: 'chat' | 'proactive' | 'feed_backflow' | 'choice';
};

export type MemoryType = 'fact' | 'preference' | 'promise' | 'interest' | 'relationship_event';

export type Memory = {
  id: string;
  type: MemoryType;
  text: string;
  evidenceMessageId: string;
  confidence: number;
  importance: number;
  emotionalValence: 'positive' | 'neutral' | 'negative';
  createdAt: string;
  lastUsedAt?: string;
};

export type RelationshipState = {
  affection: number;
  mood: number;
  trust: number;
  stage: RelationshipStage;
  lastContactAt?: string;
};

export type HerDayEvent = {
  id: string;
  date: string;
  timeRange: string;
  type: 'dessert_shop' | 'room' | 'school' | 'street' | 'story';
  summary: string;
  relatedMemoryIds: string[];
  mediaAssetIds: string[];
  visibleToUser: boolean;
};

export type ProactiveCandidate = {
  id: string;
  reason: string;
  memoryAnchorId?: string;
  herDayEventId?: string;
  channel: 'in_app_lockscreen' | 'in_app_bubble' | 'feed';
  score: number;
  interruptionRisk: number;
  draftText?: string;
  createdAt: string;
};

export type FeedPost = {
  id: string;
  text: string;
  mediaAssetIds: string[];
  relatedEventId?: string;
  relatedMemoryIds: string[];
  likedByUser: boolean;
  createdAt: string;
};

export type PromptLog = {
  id: string;
  kind: 'decider' | 'generator' | 'memory_extractor' | 'her_day_planner' | 'proactive_generator' | 'feed_backflow_generator';
  input: unknown;
  output?: unknown;
  error?: string;
  model: string;
  durationMs: number;
  createdAt: string;
};

export type ChoiceOption = {
  id: string;
  label: string;
  affectionDelta: number;
  moodDelta: number;
  trustDelta: number;
  replyHint: string;
};
```

Create `apps/galpet-mvp/src/domain/ids.ts`:

```ts
export function createId(prefix: string, seed: string = crypto.randomUUID()): string {
  return `${prefix}_${seed}`;
}

export function clampRelationshipValue(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}
```

Create `apps/galpet-mvp/src/domain/time.ts`:

```ts
export function nowIso(): string {
  return new Date().toISOString();
}

export function fixedNow(): string {
  return '2026-06-09T12:00:00.000Z';
}

export function isoDate(iso: string): string {
  return iso.slice(0, 10);
}
```

Create `apps/galpet-mvp/src/test/setup.ts`:

```ts
import '@testing-library/jest-dom/vitest';
```

Create `apps/galpet-mvp/src/test/testFactories.ts`:

```ts
import type { Memory, Message, Persona, RelationshipStage, RelationshipState } from '../domain/types';
import { fixedNow } from '../domain/time';

function stageFromAffection(affection: number): RelationshipStage {
  if (affection >= 75) return 'close';
  if (affection >= 55) return 'warm';
  if (affection >= 25) return 'familiar';
  return 'stranger';
}

export function makePersona(overrides: Partial<Persona> = {}): Persona {
  return {
    id: 'single_main_girl',
    name: '小凪',
    background: '住在手机里的 Galgame 女主，正在学习把自己的日常分享给用户。',
    speechStyle: '轻一点、具体一点，像熟悉但仍会害羞的人。',
    preferences: ['甜品', '散步', '安静的傍晚'],
    taboos: ['自称 AI', '像客服一样回答'],
    relationshipRules: '关键选择改变关系，自由聊天不随便惩罚用户。',
    storyPremise: '用户和她正在从熟悉走向亲密。',
    ...overrides
  };
}

export function makeRelationshipState(overrides: Partial<RelationshipState> = {}): RelationshipState {
  const affection = overrides.affection ?? 42;
  return {
    affection,
    mood: 58,
    trust: 24,
    stage: stageFromAffection(affection),
    lastContactAt: fixedNow(),
    ...overrides
  };
}

export function makeUserMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: 'msg_user_sweet',
    role: 'user',
    text: '焦虑的时候可以吃点甜的。',
    createdAt: fixedNow(),
    source: 'chat',
    ...overrides
  };
}

export function makeMemory(overrides: Partial<Memory> = {}): Memory {
  return {
    id: 'mem_sweet_advice',
    type: 'preference',
    text: '用户建议焦虑时吃甜品。',
    evidenceMessageId: 'msg_user_sweet',
    confidence: 0.93,
    importance: 0.82,
    emotionalValence: 'positive',
    createdAt: fixedNow(),
    ...overrides
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/brain/domainTypes.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/galpet-mvp/src/domain apps/galpet-mvp/src/test apps/galpet-mvp/tests/brain/domainTypes.test.ts
git commit -m "feat: add galpet domain types"
```

---

### Task 3: Storage Adapter With In-Memory Implementation

**Files:**
- Create: `apps/galpet-mvp/src/storage/storageAdapter.ts`
- Create: `apps/galpet-mvp/src/storage/inMemoryStorageAdapter.ts`
- Create: `apps/galpet-mvp/tests/storage/inMemoryStorageAdapter.test.ts`

- [ ] **Step 1: Write failing storage tests**

Create `apps/galpet-mvp/tests/storage/inMemoryStorageAdapter.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { InMemoryStorageAdapter } from '../../src/storage/inMemoryStorageAdapter';
import { makeMemory, makeRelationshipState, makeUserMessage } from '../../src/test/testFactories';

describe('InMemoryStorageAdapter', () => {
  it('persists messages, memories, and relationship state', async () => {
    const storage = new InMemoryStorageAdapter();
    await storage.saveMessage(makeUserMessage());
    await storage.saveMemory(makeMemory());
    await storage.saveRelationshipState(makeRelationshipState({ affection: 66 }));

    expect(await storage.listMessages()).toHaveLength(1);
    expect(await storage.listMemories()).toHaveLength(1);
    expect((await storage.getRelationshipState())?.affection).toBe(66);
  });

  it('resets all product state', async () => {
    const storage = new InMemoryStorageAdapter();
    await storage.saveMessage(makeUserMessage());
    await storage.clearAll();
    expect(await storage.listMessages()).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/storage/inMemoryStorageAdapter.test.ts
```

Expected: FAIL because `InMemoryStorageAdapter` does not exist.

- [ ] **Step 3: Implement storage interface**

Create `apps/galpet-mvp/src/storage/storageAdapter.ts`:

```ts
import type { FeedPost, HerDayEvent, Memory, Message, PromptLog, ProactiveCandidate, RelationshipState } from '../domain/types';

export interface StorageAdapter {
  saveMessage(message: Message): Promise<void>;
  listMessages(): Promise<Message[]>;
  saveMemory(memory: Memory): Promise<void>;
  listMemories(): Promise<Memory[]>;
  saveRelationshipState(state: RelationshipState): Promise<void>;
  getRelationshipState(): Promise<RelationshipState | undefined>;
  saveHerDayEvent(event: HerDayEvent): Promise<void>;
  listHerDayEvents(): Promise<HerDayEvent[]>;
  saveProactiveCandidate(candidate: ProactiveCandidate): Promise<void>;
  listProactiveCandidates(): Promise<ProactiveCandidate[]>;
  saveFeedPost(post: FeedPost): Promise<void>;
  listFeedPosts(): Promise<FeedPost[]>;
  updateFeedPost(post: FeedPost): Promise<void>;
  savePromptLog(log: PromptLog): Promise<void>;
  listPromptLogs(): Promise<PromptLog[]>;
  clearAll(): Promise<void>;
}
```

Create `apps/galpet-mvp/src/storage/inMemoryStorageAdapter.ts`:

```ts
import type { FeedPost, HerDayEvent, Memory, Message, PromptLog, ProactiveCandidate, RelationshipState } from '../domain/types';
import type { StorageAdapter } from './storageAdapter';

export class InMemoryStorageAdapter implements StorageAdapter {
  private messages: Message[] = [];
  private memories: Memory[] = [];
  private relationshipState?: RelationshipState;
  private herDayEvents: HerDayEvent[] = [];
  private proactiveCandidates: ProactiveCandidate[] = [];
  private feedPosts: FeedPost[] = [];
  private promptLogs: PromptLog[] = [];

  async saveMessage(message: Message): Promise<void> {
    this.messages = [...this.messages.filter((item) => item.id !== message.id), message];
  }

  async listMessages(): Promise<Message[]> {
    return [...this.messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async saveMemory(memory: Memory): Promise<void> {
    this.memories = [...this.memories.filter((item) => item.id !== memory.id), memory];
  }

  async listMemories(): Promise<Memory[]> {
    return [...this.memories].sort((a, b) => b.importance - a.importance);
  }

  async saveRelationshipState(state: RelationshipState): Promise<void> {
    this.relationshipState = state;
  }

  async getRelationshipState(): Promise<RelationshipState | undefined> {
    return this.relationshipState;
  }

  async saveHerDayEvent(event: HerDayEvent): Promise<void> {
    this.herDayEvents = [...this.herDayEvents.filter((item) => item.id !== event.id), event];
  }

  async listHerDayEvents(): Promise<HerDayEvent[]> {
    return [...this.herDayEvents];
  }

  async saveProactiveCandidate(candidate: ProactiveCandidate): Promise<void> {
    this.proactiveCandidates = [...this.proactiveCandidates.filter((item) => item.id !== candidate.id), candidate];
  }

  async listProactiveCandidates(): Promise<ProactiveCandidate[]> {
    return [...this.proactiveCandidates];
  }

  async saveFeedPost(post: FeedPost): Promise<void> {
    this.feedPosts = [...this.feedPosts.filter((item) => item.id !== post.id), post];
  }

  async updateFeedPost(post: FeedPost): Promise<void> {
    await this.saveFeedPost(post);
  }

  async listFeedPosts(): Promise<FeedPost[]> {
    return [...this.feedPosts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async savePromptLog(log: PromptLog): Promise<void> {
    this.promptLogs = [...this.promptLogs.filter((item) => item.id !== log.id), log];
  }

  async listPromptLogs(): Promise<PromptLog[]> {
    return [...this.promptLogs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async clearAll(): Promise<void> {
    this.messages = [];
    this.memories = [];
    this.relationshipState = undefined;
    this.herDayEvents = [];
    this.proactiveCandidates = [];
    this.feedPosts = [];
    this.promptLogs = [];
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/storage/inMemoryStorageAdapter.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/galpet-mvp/src/storage apps/galpet-mvp/tests/storage/inMemoryStorageAdapter.test.ts
git commit -m "feat: add galpet storage adapter"
```

---

### Task 4: AI Client Contract and Deterministic Mock

**Files:**
- Create: `apps/galpet-mvp/src/ai/aiClient.ts`
- Create: `apps/galpet-mvp/src/ai/schemas.ts`
- Create: `apps/galpet-mvp/src/ai/mockAIClient.ts`
- Create: `apps/galpet-mvp/tests/ai/mockAIClient.test.ts`

- [ ] **Step 1: Write failing AI contract test**

Create `apps/galpet-mvp/tests/ai/mockAIClient.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { MockAIClient } from '../../src/ai/mockAIClient';
import { makeMemory, makePersona, makeRelationshipState, makeUserMessage } from '../../src/test/testFactories';

describe('MockAIClient', () => {
  it('extracts sweet advice memory with evidence', async () => {
    const ai = new MockAIClient();
    const output = await ai.extractMemories({
      persona: makePersona(),
      message: makeUserMessage()
    });
    expect(output.memories[0]).toMatchObject({
      text: '用户建议焦虑时吃甜品。',
      evidenceMessageId: 'msg_user_sweet'
    });
  });

  it('plans a dessert shop day event from sweet advice memory', async () => {
    const ai = new MockAIClient();
    const output = await ai.planHerDay({
      persona: makePersona(),
      relationshipState: makeRelationshipState(),
      memories: [makeMemory()],
      date: '2026-06-10'
    });
    expect(output.events[0].type).toBe('dessert_shop');
    expect(output.events[0].relatedMemoryIds).toEqual(['mem_sweet_advice']);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/ai/mockAIClient.test.ts
```

Expected: FAIL because `MockAIClient` does not exist.

- [ ] **Step 3: Define AI types**

Create `apps/galpet-mvp/src/ai/aiClient.ts`:

```ts
import type { HerDayEvent, Memory, Message, Persona, RelationshipState } from '../domain/types';

export type DeciderInput = {
  persona: Persona;
  relationshipState: RelationshipState;
  recentMessages: Message[];
  relevantMemories: Memory[];
  userMessage: Message;
};

export type DeciderOutput = {
  shouldReply: boolean;
  replyIntent: string;
  emotionalStance: 'soft' | 'playful' | 'shy' | 'serious';
  memoryIdsToUse: string[];
  relationshipDeltaHint: { affection: number; mood: number; trust: number };
  live2dHint: 'neutral' | 'smile' | 'shy' | 'concerned';
  reason: string;
};

export type ReplyInput = DeciderInput & {
  decider: DeciderOutput;
};

export type ReplyOutput = {
  text: string;
  live2dHint: 'neutral' | 'smile' | 'shy' | 'concerned';
};

export type MemoryExtractionInput = {
  persona: Persona;
  message: Message;
};

export type MemoryExtractionOutput = {
  memories: Memory[];
};

export type HerDayPlanInput = {
  persona: Persona;
  relationshipState: RelationshipState;
  memories: Memory[];
  date: string;
};

export type HerDayPlanOutput = {
  events: HerDayEvent[];
};

export type ProactiveDraftInput = {
  persona: Persona;
  relationshipState: RelationshipState;
  memory?: Memory;
  herDayEvent?: HerDayEvent;
};

export type ProactiveDraftOutput = {
  text: string;
};

export type FeedBackflowInput = {
  persona: Persona;
  relationshipState: RelationshipState;
  postText: string;
};

export type FeedBackflowOutput = {
  text: string;
};

export interface AIClient {
  decideReply(input: DeciderInput): Promise<DeciderOutput>;
  generateReply(input: ReplyInput): Promise<ReplyOutput>;
  extractMemories(input: MemoryExtractionInput): Promise<MemoryExtractionOutput>;
  planHerDay(input: HerDayPlanInput): Promise<HerDayPlanOutput>;
  generateProactive(input: ProactiveDraftInput): Promise<ProactiveDraftOutput>;
  generateFeedBackflow(input: FeedBackflowInput): Promise<FeedBackflowOutput>;
}
```

Create `apps/galpet-mvp/src/ai/schemas.ts`:

```ts
import { z } from 'zod';

export const DeciderOutputSchema = z.object({
  shouldReply: z.boolean(),
  replyIntent: z.string(),
  emotionalStance: z.enum(['soft', 'playful', 'shy', 'serious']),
  memoryIdsToUse: z.array(z.string()),
  relationshipDeltaHint: z.object({
    affection: z.number(),
    mood: z.number(),
    trust: z.number()
  }),
  live2dHint: z.enum(['neutral', 'smile', 'shy', 'concerned']),
  reason: z.string()
});

export const ReplyOutputSchema = z.object({
  text: z.string().min(1),
  live2dHint: z.enum(['neutral', 'smile', 'shy', 'concerned'])
});

export const MemorySchema = z.object({
  id: z.string(),
  type: z.enum(['fact', 'preference', 'promise', 'interest', 'relationship_event']),
  text: z.string().min(1),
  evidenceMessageId: z.string(),
  confidence: z.number().min(0).max(1),
  importance: z.number().min(0).max(1),
  emotionalValence: z.enum(['positive', 'neutral', 'negative']),
  createdAt: z.string(),
  lastUsedAt: z.string().optional()
});

export const MemoryExtractionOutputSchema = z.object({
  memories: z.array(MemorySchema)
});

export const HerDayEventSchema = z.object({
  id: z.string(),
  date: z.string(),
  timeRange: z.string(),
  type: z.enum(['dessert_shop', 'room', 'school', 'street', 'story']),
  summary: z.string(),
  relatedMemoryIds: z.array(z.string()),
  mediaAssetIds: z.array(z.string()),
  visibleToUser: z.boolean()
});

export const HerDayPlanOutputSchema = z.object({
  events: z.array(HerDayEventSchema)
});

export const ProactiveDraftOutputSchema = z.object({
  text: z.string().min(1)
});

export const FeedBackflowOutputSchema = z.object({
  text: z.string().min(1)
});
```

- [ ] **Step 4: Implement mock AI**

Create `apps/galpet-mvp/src/ai/mockAIClient.ts`:

```ts
import type {
  AIClient,
  DeciderInput,
  DeciderOutput,
  FeedBackflowInput,
  FeedBackflowOutput,
  HerDayPlanInput,
  HerDayPlanOutput,
  MemoryExtractionInput,
  MemoryExtractionOutput,
  ProactiveDraftInput,
  ProactiveDraftOutput,
  ReplyInput,
  ReplyOutput
} from './aiClient';

export class MockAIClient implements AIClient {
  async decideReply(input: DeciderInput): Promise<DeciderOutput> {
    return {
      shouldReply: true,
      replyIntent: input.userMessage.text.includes('甜') ? 'receive_sweet_advice' : 'continue_chat',
      emotionalStance: 'soft',
      memoryIdsToUse: input.relevantMemories.map((memory) => memory.id),
      relationshipDeltaHint: { affection: 1, mood: 1, trust: 0 },
      live2dHint: 'smile',
      reason: '用户给了具体建议，适合温和回应并抽取记忆。'
    };
  }

  async generateReply(input: ReplyInput): Promise<ReplyOutput> {
    return {
      text: input.decider.replyIntent === 'receive_sweet_advice'
        ? '嗯……我记住了。下次心里乱的时候，我试试看。'
        : '我在听，你继续说。',
      live2dHint: input.decider.live2dHint
    };
  }

  async extractMemories(input: MemoryExtractionInput): Promise<MemoryExtractionOutput> {
    if (!input.message.text.includes('甜')) return { memories: [] };
    return {
      memories: [
        {
          id: 'mem_sweet_advice',
          type: 'preference',
          text: '用户建议焦虑时吃甜品。',
          evidenceMessageId: input.message.id,
          confidence: 0.93,
          importance: 0.82,
          emotionalValence: 'positive',
          createdAt: input.message.createdAt
        }
      ]
    };
  }

  async planHerDay(input: HerDayPlanInput): Promise<HerDayPlanOutput> {
    const sweetMemory = input.memories.find((memory) => memory.id === 'mem_sweet_advice');
    if (!sweetMemory) return { events: [] };
    return {
      events: [
        {
          id: 'day_dessert_shop',
          date: input.date,
          timeRange: '15:00-16:00',
          type: 'dessert_shop',
          summary: '她去了甜品店，试着验证用户昨晚的建议。',
          relatedMemoryIds: [sweetMemory.id],
          mediaAssetIds: ['asset_dessert_photo'],
          visibleToUser: false
        }
      ]
    };
  }

  async generateProactive(input: ProactiveDraftInput): Promise<ProactiveDraftOutput> {
    return {
      text: input.memory && input.herDayEvent
        ? '猜猜我现在在哪里？'
        : '我刚刚想到你了。'
    };
  }

  async generateFeedBackflow(input: FeedBackflowInput): Promise<FeedBackflowOutput> {
    return {
      text: `你刚刚给那条动态点赞了吧……${input.relationshipState.stage === 'warm' ? '我有点开心。' : '我看到了。'}`
    };
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/ai/mockAIClient.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/galpet-mvp/src/ai apps/galpet-mvp/tests/ai/mockAIClient.test.ts
git commit -m "feat: define galpet ai client contract"
```

---

### Task 5: Relationship and Choice Engines

**Files:**
- Create: `apps/galpet-mvp/src/brain/relationshipEngine.ts`
- Create: `apps/galpet-mvp/src/brain/choiceEngine.ts`
- Create: `apps/galpet-mvp/tests/brain/choiceEngine.test.ts`

- [ ] **Step 1: Write failing choice test**

Create `apps/galpet-mvp/tests/brain/choiceEngine.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { applyChoiceToRelationship } from '../../src/brain/choiceEngine';
import { makeRelationshipState } from '../../src/test/testFactories';

describe('choiceEngine', () => {
  it('changes affection, mood, trust, and recalculates stage', () => {
    const result = applyChoiceToRelationship(
      makeRelationshipState({ affection: 54, mood: 58, trust: 24 }),
      { id: 'care', label: '现在好点了吗？', affectionDelta: 4, moodDelta: 8, trustDelta: 2, replyHint: 'care' }
    );

    expect(result.affection).toBe(58);
    expect(result.mood).toBe(66);
    expect(result.trust).toBe(26);
    expect(result.stage).toBe('warm');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/brain/choiceEngine.test.ts
```

Expected: FAIL because `choiceEngine` does not exist.

- [ ] **Step 3: Implement relationship helpers**

Create `apps/galpet-mvp/src/brain/relationshipEngine.ts`:

```ts
import type { RelationshipStage, RelationshipState } from '../domain/types';
import { clampRelationshipValue } from '../domain/ids';

export function stageFromAffection(affection: number): RelationshipStage {
  if (affection >= 75) return 'close';
  if (affection >= 55) return 'warm';
  if (affection >= 25) return 'familiar';
  return 'stranger';
}

export function applyRelationshipDelta(
  state: RelationshipState,
  delta: { affection: number; mood: number; trust: number }
): RelationshipState {
  const affection = clampRelationshipValue(state.affection + delta.affection);
  const mood = clampRelationshipValue(state.mood + delta.mood);
  const trust = clampRelationshipValue(state.trust + delta.trust);
  return {
    ...state,
    affection,
    mood,
    trust,
    stage: stageFromAffection(affection)
  };
}
```

Create `apps/galpet-mvp/src/brain/choiceEngine.ts`:

```ts
import type { ChoiceOption, RelationshipState } from '../domain/types';
import { applyRelationshipDelta } from './relationshipEngine';

export const SWEET_SHOP_CHOICES: ChoiceOption[] = [
  { id: 'care', label: '现在好点了吗？', affectionDelta: 4, moodDelta: 8, trustDelta: 2, replyHint: 'user_cares' },
  { id: 'tease', label: '看来我的建议很有用嘛', affectionDelta: 2, moodDelta: 4, trustDelta: 0, replyHint: 'user_teases' },
  { id: 'free', label: '自己输入', affectionDelta: 1, moodDelta: 2, trustDelta: 0, replyHint: 'free_input' }
];

export function applyChoiceToRelationship(state: RelationshipState, choice: ChoiceOption): RelationshipState {
  return applyRelationshipDelta(state, {
    affection: choice.affectionDelta,
    mood: choice.moodDelta,
    trust: choice.trustDelta
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/brain/choiceEngine.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/galpet-mvp/src/brain/relationshipEngine.ts apps/galpet-mvp/src/brain/choiceEngine.ts apps/galpet-mvp/tests/brain/choiceEngine.test.ts
git commit -m "feat: add galpet relationship choices"
```

---

### Task 6: Proactive Engine Requires Real Anchors

**Files:**
- Create: `apps/galpet-mvp/src/brain/proactiveEngine.ts`
- Create: `apps/galpet-mvp/tests/brain/proactiveEngine.test.ts`

- [ ] **Step 1: Write failing proactive tests**

Create `apps/galpet-mvp/tests/brain/proactiveEngine.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildProactiveCandidate } from '../../src/brain/proactiveEngine';
import { fixedNow } from '../../src/domain/time';
import { makeMemory } from '../../src/test/testFactories';

describe('proactiveEngine', () => {
  it('creates a lockscreen candidate when memory and her-day anchors exist', () => {
    const candidate = buildProactiveCandidate({
      memory: makeMemory(),
      herDayEvent: {
        id: 'day_dessert_shop',
        date: '2026-06-10',
        timeRange: '15:00-16:00',
        type: 'dessert_shop',
        summary: '她去了甜品店。',
        relatedMemoryIds: ['mem_sweet_advice'],
        mediaAssetIds: ['asset_dessert_photo'],
        visibleToUser: false
      },
      now: fixedNow(),
      draftText: '猜猜我现在在哪里？'
    });

    expect(candidate).toMatchObject({
      memoryAnchorId: 'mem_sweet_advice',
      herDayEventId: 'day_dessert_shop',
      channel: 'in_app_lockscreen',
      draftText: '猜猜我现在在哪里？'
    });
    expect(candidate.score).toBeGreaterThan(80);
  });

  it('rejects strong proactive candidates without anchors', () => {
    const candidate = buildProactiveCandidate({
      now: fixedNow(),
      draftText: '我刚刚想到你了。'
    });

    expect(candidate).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/brain/proactiveEngine.test.ts
```

Expected: FAIL because `proactiveEngine` does not exist.

- [ ] **Step 3: Implement proactive candidate builder**

Create `apps/galpet-mvp/src/brain/proactiveEngine.ts`:

```ts
import type { HerDayEvent, Memory, ProactiveCandidate } from '../domain/types';
import { createId } from '../domain/ids';

export type BuildProactiveCandidateInput = {
  memory?: Memory;
  herDayEvent?: HerDayEvent;
  now: string;
  draftText: string;
};

export function buildProactiveCandidate(input: BuildProactiveCandidateInput): ProactiveCandidate | null {
  if (!input.memory?.id && !input.herDayEvent?.id) return null;

  const hasBothAnchors = Boolean(input.memory?.id && input.herDayEvent?.id);
  const score = hasBothAnchors ? 92 : 64;
  const interruptionRisk = hasBothAnchors ? 16 : 34;

  if (score < 70) return null;

  return {
    id: createId('proactive', `${input.herDayEvent?.id ?? 'event'}_${input.memory?.id ?? 'memory'}`),
    reason: hasBothAnchors
      ? '她的一天被用户建议影响，适合用低打扰锁屏模拟主动出现。'
      : '只有一个锚点，不能触发强主动。',
    memoryAnchorId: input.memory?.id,
    herDayEventId: input.herDayEvent?.id,
    channel: 'in_app_lockscreen',
    score,
    interruptionRisk,
    draftText: input.draftText,
    createdAt: input.now
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/brain/proactiveEngine.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/galpet-mvp/src/brain/proactiveEngine.ts apps/galpet-mvp/tests/brain/proactiveEngine.test.ts
git commit -m "feat: add anchored proactive engine"
```

---

### Task 7: Feed Loop and Backflow Trigger

**Files:**
- Create: `apps/galpet-mvp/src/brain/feedLoop.ts`
- Create: `apps/galpet-mvp/tests/brain/feedLoop.test.ts`

- [ ] **Step 1: Write failing feed test**

Create `apps/galpet-mvp/tests/brain/feedLoop.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createSweetShopFeedPost, likePostAndCreateBackflowMessage } from '../../src/brain/feedLoop';
import { fixedNow } from '../../src/domain/time';

describe('feedLoop', () => {
  it('creates a feed post from sweet shop event', () => {
    const post = createSweetShopFeedPost({
      eventId: 'day_dessert_shop',
      memoryIds: ['mem_sweet_advice'],
      now: fixedNow()
    });

    expect(post.text).toContain('甜品');
    expect(post.relatedEventId).toBe('day_dessert_shop');
    expect(post.likedByUser).toBe(false);
  });

  it('liking a post creates a heroine backflow message', () => {
    const post = createSweetShopFeedPost({
      eventId: 'day_dessert_shop',
      memoryIds: ['mem_sweet_advice'],
      now: fixedNow()
    });
    const result = likePostAndCreateBackflowMessage(post, '你刚刚点赞了吧……我看到了。', fixedNow());

    expect(result.post.likedByUser).toBe(true);
    expect(result.message.source).toBe('feed_backflow');
    expect(result.message.role).toBe('heroine');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/brain/feedLoop.test.ts
```

Expected: FAIL because `feedLoop` does not exist.

- [ ] **Step 3: Implement feed loop**

Create `apps/galpet-mvp/src/brain/feedLoop.ts`:

```ts
import type { FeedPost, Message } from '../domain/types';
import { createId } from '../domain/ids';

export function createSweetShopFeedPost(input: { eventId: string; memoryIds: string[]; now: string }): FeedPost {
  return {
    id: 'feed_sweet_shop',
    text: '今天去试了一家甜品店。原来心里乱的时候，甜一点的东西真的会让人慢下来。',
    mediaAssetIds: ['asset_dessert_photo'],
    relatedEventId: input.eventId,
    relatedMemoryIds: input.memoryIds,
    likedByUser: false,
    createdAt: input.now
  };
}

export function likePostAndCreateBackflowMessage(post: FeedPost, text: string, now: string): { post: FeedPost; message: Message } {
  const likedPost = { ...post, likedByUser: true };
  return {
    post: likedPost,
    message: {
      id: createId('msg', `backflow_${post.id}`),
      role: 'heroine',
      text,
      createdAt: now,
      source: 'feed_backflow'
    }
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/brain/feedLoop.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/galpet-mvp/src/brain/feedLoop.ts apps/galpet-mvp/tests/brain/feedLoop.test.ts
git commit -m "feat: add feed backflow loop"
```

---

### Task 8: LocalBrain Orchestrates the Full Mock Loop

**Files:**
- Create: `apps/galpet-mvp/src/brain/seed.ts`
- Create: `apps/galpet-mvp/src/brain/localBrain.ts`
- Create: `apps/galpet-mvp/tests/integration/sweetShopLoop.test.ts`

- [ ] **Step 1: Write failing integration test**

Create `apps/galpet-mvp/tests/integration/sweetShopLoop.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { MockAIClient } from '../../src/ai/mockAIClient';
import { LocalBrain } from '../../src/brain/localBrain';
import { InMemoryStorageAdapter } from '../../src/storage/inMemoryStorageAdapter';

describe('sweet shop core loop', () => {
  it('turns user advice into memory, her day, proactive message, choice, feed, and backflow', async () => {
    const storage = new InMemoryStorageAdapter();
    const brain = await LocalBrain.create({ storage, ai: new MockAIClient() });

    await brain.handleUserMessage('焦虑的时候可以吃点甜的。');
    await brain.planHerDay('2026-06-10');
    const candidate = await brain.runProactiveTick('2026-06-10T15:10:00.000Z');
    await brain.openProactiveCandidate(candidate!.id);
    await brain.applyChoice('care');
    const feedPost = await brain.publishSweetShopFeed();
    await brain.likeFeedPost(feedPost.id);

    const messages = await storage.listMessages();
    const memories = await storage.listMemories();
    const events = await storage.listHerDayEvents();
    const candidates = await storage.listProactiveCandidates();
    const posts = await storage.listFeedPosts();
    const relationship = await storage.getRelationshipState();
    const logs = await storage.listPromptLogs();

    expect(memories.map((memory) => memory.text)).toContain('用户建议焦虑时吃甜品。');
    expect(events[0].type).toBe('dessert_shop');
    expect(candidates[0].draftText).toBe('猜猜我现在在哪里？');
    expect(messages.some((message) => message.source === 'feed_backflow')).toBe(true);
    expect(posts[0].likedByUser).toBe(true);
    expect(relationship?.affection).toBeGreaterThan(42);
    expect(logs.map((log) => log.kind)).toEqual(
      expect.arrayContaining(['decider', 'generator', 'memory_extractor', 'her_day_planner', 'proactive_generator', 'feed_backflow_generator'])
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/integration/sweetShopLoop.test.ts
```

Expected: FAIL because `LocalBrain` does not exist.

- [ ] **Step 3: Add seed state**

Create `apps/galpet-mvp/src/brain/seed.ts`:

```ts
import type { Persona, RelationshipState } from '../domain/types';

export const DEFAULT_PERSONA: Persona = {
  id: 'single_main_girl',
  name: '小凪',
  background: '住在手机里的 Galgame 女主，有自己的日程、记忆和轻微害羞的边界感。',
  speechStyle: '具体、轻声、不要像客服，不要解释自己是 AI。',
  preferences: ['甜品', '傍晚散步', '安静的房间'],
  taboos: ['自称 AI', '过度查户口', '任务式催促用户'],
  relationshipRules: '关键选择和剧情节点改变好感、心情、信任；自由输入主要影响局部语气。',
  storyPremise: '用户和她已经熟悉，正在形成真实时间里的私人关系。'
};

export const DEFAULT_RELATIONSHIP: RelationshipState = {
  affection: 42,
  mood: 58,
  trust: 20,
  stage: 'familiar'
};
```

- [ ] **Step 4: Implement LocalBrain**

Create `apps/galpet-mvp/src/brain/localBrain.ts`:

```ts
import type { AIClient } from '../ai/aiClient';
import type { FeedPost, Message, ProactiveCandidate } from '../domain/types';
import { createId } from '../domain/ids';
import { isoDate, nowIso } from '../domain/time';
import type { StorageAdapter } from '../storage/storageAdapter';
import { applyChoiceToRelationship, SWEET_SHOP_CHOICES } from './choiceEngine';
import { createSweetShopFeedPost, likePostAndCreateBackflowMessage } from './feedLoop';
import { buildProactiveCandidate } from './proactiveEngine';
import { DEFAULT_PERSONA, DEFAULT_RELATIONSHIP } from './seed';

export type LocalBrainDeps = {
  storage: StorageAdapter;
  ai: AIClient;
};

export class LocalBrain {
  private constructor(private readonly deps: LocalBrainDeps) {}

  static async create(deps: LocalBrainDeps): Promise<LocalBrain> {
    const existingRelationship = await deps.storage.getRelationshipState();
    if (!existingRelationship) {
      await deps.storage.saveRelationshipState(DEFAULT_RELATIONSHIP);
    }
    return new LocalBrain(deps);
  }

  async handleUserMessage(text: string): Promise<void> {
    const userMessage: Message = {
      id: createId('msg', 'user_sweet'),
      role: 'user',
      text,
      createdAt: nowIso(),
      source: 'chat'
    };
    await this.deps.storage.saveMessage(userMessage);

    const relationshipState = (await this.deps.storage.getRelationshipState()) ?? DEFAULT_RELATIONSHIP;
    const relevantMemories = await this.deps.storage.listMemories();
    const recentMessages = await this.deps.storage.listMessages();
    const decider = await this.deps.ai.decideReply({
      persona: DEFAULT_PERSONA,
      relationshipState,
      recentMessages,
      relevantMemories,
      userMessage
    });
    await this.log('decider', { text }, decider);

    const reply = await this.deps.ai.generateReply({
      persona: DEFAULT_PERSONA,
      relationshipState,
      recentMessages,
      relevantMemories,
      userMessage,
      decider
    });
    await this.log('generator', { decider }, reply);

    await this.deps.storage.saveMessage({
      id: createId('msg', 'heroine_reply_sweet'),
      role: 'heroine',
      text: reply.text,
      createdAt: nowIso(),
      source: 'chat'
    });

    const extracted = await this.deps.ai.extractMemories({ persona: DEFAULT_PERSONA, message: userMessage });
    await this.log('memory_extractor', { message: userMessage }, extracted);
    for (const memory of extracted.memories) {
      await this.deps.storage.saveMemory(memory);
    }
  }

  async planHerDay(date: string): Promise<void> {
    const relationshipState = (await this.deps.storage.getRelationshipState()) ?? DEFAULT_RELATIONSHIP;
    const memories = await this.deps.storage.listMemories();
    const output = await this.deps.ai.planHerDay({
      persona: DEFAULT_PERSONA,
      relationshipState,
      memories,
      date
    });
    await this.log('her_day_planner', { date, memories }, output);
    for (const event of output.events) {
      await this.deps.storage.saveHerDayEvent(event);
    }
  }

  async runProactiveTick(now: string): Promise<ProactiveCandidate | null> {
    const memories = await this.deps.storage.listMemories();
    const events = await this.deps.storage.listHerDayEvents();
    const memory = memories.find((item) => item.id === 'mem_sweet_advice');
    const event = events.find((item) => item.type === 'dessert_shop' && item.date === isoDate(now));
    const relationshipState = (await this.deps.storage.getRelationshipState()) ?? DEFAULT_RELATIONSHIP;
    const draft = await this.deps.ai.generateProactive({
      persona: DEFAULT_PERSONA,
      relationshipState,
      memory,
      herDayEvent: event
    });
    await this.log('proactive_generator', { memory, event }, draft);
    const candidate = buildProactiveCandidate({
      memory,
      herDayEvent: event,
      now,
      draftText: draft.text
    });
    if (candidate) await this.deps.storage.saveProactiveCandidate(candidate);
    return candidate;
  }

  async openProactiveCandidate(candidateId: string): Promise<void> {
    const candidate = (await this.deps.storage.listProactiveCandidates()).find((item) => item.id === candidateId);
    if (!candidate?.draftText) return;
    await this.deps.storage.saveMessage({
      id: createId('msg', `proactive_${candidate.id}`),
      role: 'heroine',
      text: candidate.draftText,
      createdAt: nowIso(),
      source: 'proactive'
    });
    await this.deps.storage.saveMessage({
      id: createId('msg', 'dessert_context'),
      role: 'heroine',
      text: '你昨晚不是说，焦虑的时候可以吃点甜的吗？我现在在甜品店哦。',
      createdAt: nowIso(),
      source: 'proactive'
    });
  }

  async applyChoice(choiceId: string): Promise<void> {
    const choice = SWEET_SHOP_CHOICES.find((item) => item.id === choiceId) ?? SWEET_SHOP_CHOICES[0];
    const relationshipState = (await this.deps.storage.getRelationshipState()) ?? DEFAULT_RELATIONSHIP;
    await this.deps.storage.saveRelationshipState(applyChoiceToRelationship(relationshipState, choice));
    await this.deps.storage.saveMessage({
      id: createId('msg', `choice_${choice.id}`),
      role: 'user',
      text: choice.label,
      createdAt: nowIso(),
      source: 'choice'
    });
  }

  async publishSweetShopFeed(): Promise<FeedPost> {
    const memories = await this.deps.storage.listMemories();
    const event = (await this.deps.storage.listHerDayEvents()).find((item) => item.type === 'dessert_shop');
    const post = createSweetShopFeedPost({
      eventId: event?.id ?? 'day_dessert_shop',
      memoryIds: memories.map((memory) => memory.id),
      now: nowIso()
    });
    await this.deps.storage.saveFeedPost(post);
    return post;
  }

  async likeFeedPost(postId: string): Promise<void> {
    const post = (await this.deps.storage.listFeedPosts()).find((item) => item.id === postId);
    if (!post) return;
    const relationshipState = (await this.deps.storage.getRelationshipState()) ?? DEFAULT_RELATIONSHIP;
    const backflow = await this.deps.ai.generateFeedBackflow({
      persona: DEFAULT_PERSONA,
      relationshipState,
      postText: post.text
    });
    await this.log('feed_backflow_generator', { post }, backflow);
    const result = likePostAndCreateBackflowMessage(post, backflow.text, nowIso());
    await this.deps.storage.updateFeedPost(result.post);
    await this.deps.storage.saveMessage(result.message);
  }

  private async log(kind: Parameters<StorageAdapter['savePromptLog']>[0]['kind'], input: unknown, output: unknown): Promise<void> {
    await this.deps.storage.savePromptLog({
      id: createId('log', `${kind}_${Date.now()}`),
      kind,
      input,
      output,
      model: 'mock-or-deepseek',
      durationMs: 1,
      createdAt: nowIso()
    });
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/integration/sweetShopLoop.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/galpet-mvp/src/brain/seed.ts apps/galpet-mvp/src/brain/localBrain.ts apps/galpet-mvp/tests/integration/sweetShopLoop.test.ts
git commit -m "feat: orchestrate galpet core loop"
```

---

### Task 9: DeepSeek Client With JSON Validation and Prompt Logs

**Files:**
- Create: `apps/galpet-mvp/src/ai/prompts.ts`
- Create: `apps/galpet-mvp/src/ai/deepSeekClient.ts`
- Create: `apps/galpet-mvp/tests/ai/deepSeekClient.test.ts`

- [ ] **Step 1: Write failing client tests**

Create `apps/galpet-mvp/tests/ai/deepSeekClient.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { DeepSeekClient } from '../../src/ai/deepSeekClient';
import { makePersona, makeUserMessage } from '../../src/test/testFactories';

describe('DeepSeekClient', () => {
  it('parses valid JSON from DeepSeek chat completion', async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                memories: [
                  {
                    id: 'mem_sweet_advice',
                    type: 'preference',
                    text: '用户建议焦虑时吃甜品。',
                    evidenceMessageId: 'msg_user_sweet',
                    confidence: 0.93,
                    importance: 0.82,
                    emotionalValence: 'positive',
                    createdAt: '2026-06-09T12:00:00.000Z'
                  }
                ]
              })
            }
          }
        ]
      })
    })) as unknown as typeof fetch;

    const client = new DeepSeekClient({ baseUrl: '/api/deepseek', model: 'deepseek-chat', fetcher });
    const output = await client.extractMemories({ persona: makePersona(), message: makeUserMessage() });
    expect(output.memories[0].text).toBe('用户建议焦虑时吃甜品。');
  });

  it('throws a schema error after invalid JSON response', async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '不是 JSON' } }] })
    })) as unknown as typeof fetch;

    const client = new DeepSeekClient({ baseUrl: '/api/deepseek', model: 'deepseek-chat', fetcher });
    await expect(client.extractMemories({ persona: makePersona(), message: makeUserMessage() })).rejects.toThrow('DeepSeek JSON parse failed');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/ai/deepSeekClient.test.ts
```

Expected: FAIL because `DeepSeekClient` does not exist.

- [ ] **Step 3: Add prompts**

Create `apps/galpet-mvp/src/ai/prompts.ts`:

```ts
export const SYSTEM_GUARDRAIL = [
  '你在为一个手机 Galgame 女主生成结构化 JSON。',
  '角色不能自称 AI，不能像客服，不能脱离给定人格。',
  '只输出 JSON，不输出 Markdown，不输出解释。'
].join('\n');

export function memoryExtractionPrompt(userText: string, evidenceMessageId: string, createdAt: string): string {
  return [
    '从用户消息中抽取稳定记忆。',
    '只抽取用户明确表达的事实、偏好、承诺、兴趣或关系事件。',
    '临时闲聊不要写入长期记忆。',
    `evidenceMessageId: ${evidenceMessageId}`,
    `createdAt: ${createdAt}`,
    `用户消息: ${userText}`,
    '输出格式: {"memories":[{"id":"mem_x","type":"preference","text":"...","evidenceMessageId":"...","confidence":0.9,"importance":0.8,"emotionalValence":"positive","createdAt":"..."}]}'
  ].join('\n');
}
```

- [ ] **Step 4: Implement DeepSeek client**

Create `apps/galpet-mvp/src/ai/deepSeekClient.ts`:

```ts
import type {
  AIClient,
  DeciderInput,
  DeciderOutput,
  FeedBackflowInput,
  FeedBackflowOutput,
  HerDayPlanInput,
  HerDayPlanOutput,
  MemoryExtractionInput,
  MemoryExtractionOutput,
  ProactiveDraftInput,
  ProactiveDraftOutput,
  ReplyInput,
  ReplyOutput
} from './aiClient';
import {
  DeciderOutputSchema,
  FeedBackflowOutputSchema,
  HerDayPlanOutputSchema,
  MemoryExtractionOutputSchema,
  ProactiveDraftOutputSchema,
  ReplyOutputSchema
} from './schemas';
import { memoryExtractionPrompt, SYSTEM_GUARDRAIL } from './prompts';

type DeepSeekClientOptions = {
  baseUrl: string;
  model: string;
  fetcher?: typeof fetch;
};

export class DeepSeekClient implements AIClient {
  private readonly fetcher: typeof fetch;

  constructor(private readonly options: DeepSeekClientOptions) {
    this.fetcher = options.fetcher ?? fetch;
  }

  async decideReply(input: DeciderInput): Promise<DeciderOutput> {
    return this.requestJson(
      'decide reply',
      `判断是否回复并输出 JSON。用户消息：${input.userMessage.text}`,
      DeciderOutputSchema
    );
  }

  async generateReply(input: ReplyInput): Promise<ReplyOutput> {
    return this.requestJson(
      'generate reply',
      `以角色口吻回复。意图：${input.decider.replyIntent}。用户消息：${input.userMessage.text}`,
      ReplyOutputSchema
    );
  }

  async extractMemories(input: MemoryExtractionInput): Promise<MemoryExtractionOutput> {
    return this.requestJson(
      'extract memories',
      memoryExtractionPrompt(input.message.text, input.message.id, input.message.createdAt),
      MemoryExtractionOutputSchema
    );
  }

  async planHerDay(input: HerDayPlanInput): Promise<HerDayPlanOutput> {
    return this.requestJson(
      'plan her day',
      `根据记忆生成她的一天事件。日期：${input.date}。记忆：${JSON.stringify(input.memories)}`,
      HerDayPlanOutputSchema
    );
  }

  async generateProactive(input: ProactiveDraftInput): Promise<ProactiveDraftOutput> {
    return this.requestJson(
      'generate proactive',
      `根据记忆和她的一天生成一句主动消息。记忆：${JSON.stringify(input.memory)}。事件：${JSON.stringify(input.herDayEvent)}`,
      ProactiveDraftOutputSchema
    );
  }

  async generateFeedBackflow(input: FeedBackflowInput): Promise<FeedBackflowOutput> {
    return this.requestJson(
      'generate feed backflow',
      `用户给动态点赞后，生成一句私聊回流。动态：${input.postText}`,
      FeedBackflowOutputSchema
    );
  }

  private async requestJson<T>(label: string, prompt: string, schema: { parse(value: unknown): T }): Promise<T> {
    const response = await this.fetcher(`${this.options.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.options.model,
        messages: [
          { role: 'system', content: SYSTEM_GUARDRAIL },
          { role: 'user', content: prompt }
        ],
        temperature: 0.7,
        stream: false
      })
    });

    if (!response.ok) {
      throw new Error(`DeepSeek request failed for ${label}`);
    }

    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
      throw new Error(`DeepSeek response missing content for ${label}`);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error(`DeepSeek JSON parse failed for ${label}`);
    }

    return schema.parse(parsed);
  }
}
```

- [ ] **Step 5: Run tests**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/ai/deepSeekClient.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/galpet-mvp/src/ai/prompts.ts apps/galpet-mvp/src/ai/deepSeekClient.ts apps/galpet-mvp/tests/ai/deepSeekClient.test.ts
git commit -m "feat: add deepseek json client"
```

---

### Task 10: Dexie Storage Adapter

**Files:**
- Create: `apps/galpet-mvp/src/storage/dexieStorageAdapter.ts`
- Create: `apps/galpet-mvp/tests/storage/dexieStorageAdapter.test.ts`

- [ ] **Step 1: Write failing Dexie test**

Create `apps/galpet-mvp/tests/storage/dexieStorageAdapter.test.ts`:

```ts
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { DexieStorageAdapter } from '../../src/storage/dexieStorageAdapter';
import { makeMemory, makeUserMessage } from '../../src/test/testFactories';

describe('DexieStorageAdapter', () => {
  it('persists and clears local IndexedDB state', async () => {
    const storage = new DexieStorageAdapter(`galpet-test-${crypto.randomUUID()}`);
    await storage.saveMessage(makeUserMessage());
    await storage.saveMemory(makeMemory());

    expect(await storage.listMessages()).toHaveLength(1);
    expect(await storage.listMemories()).toHaveLength(1);

    await storage.clearAll();
    expect(await storage.listMessages()).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Install fake IndexedDB**

Run:

```bash
cd apps/galpet-mvp
npm install -D fake-indexeddb
```

Expected: `package.json` and `package-lock.json` update.

- [ ] **Step 3: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/storage/dexieStorageAdapter.test.ts
```

Expected: FAIL because `DexieStorageAdapter` does not exist.

- [ ] **Step 4: Implement Dexie adapter**

Create `apps/galpet-mvp/src/storage/dexieStorageAdapter.ts`:

```ts
import Dexie, { type Table } from 'dexie';
import type { FeedPost, HerDayEvent, Memory, Message, PromptLog, ProactiveCandidate, RelationshipState } from '../domain/types';
import type { StorageAdapter } from './storageAdapter';

class GalPetDb extends Dexie {
  messages!: Table<Message, string>;
  memories!: Table<Memory, string>;
  relationship!: Table<RelationshipState & { id: string }, string>;
  herDayEvents!: Table<HerDayEvent, string>;
  proactiveCandidates!: Table<ProactiveCandidate, string>;
  feedPosts!: Table<FeedPost, string>;
  promptLogs!: Table<PromptLog, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      messages: 'id, createdAt, role, source',
      memories: 'id, type, evidenceMessageId, importance, createdAt',
      relationship: 'id',
      herDayEvents: 'id, date, type',
      proactiveCandidates: 'id, channel, score, createdAt',
      feedPosts: 'id, likedByUser, createdAt',
      promptLogs: 'id, kind, createdAt'
    });
  }
}

export class DexieStorageAdapter implements StorageAdapter {
  private readonly db: GalPetDb;

  constructor(name = 'galpet-mvp') {
    this.db = new GalPetDb(name);
  }

  async saveMessage(message: Message): Promise<void> {
    await this.db.messages.put(message);
  }

  async listMessages(): Promise<Message[]> {
    return this.db.messages.orderBy('createdAt').toArray();
  }

  async saveMemory(memory: Memory): Promise<void> {
    await this.db.memories.put(memory);
  }

  async listMemories(): Promise<Memory[]> {
    const memories = await this.db.memories.toArray();
    return memories.sort((a, b) => b.importance - a.importance);
  }

  async saveRelationshipState(state: RelationshipState): Promise<void> {
    await this.db.relationship.put({ id: 'current', ...state });
  }

  async getRelationshipState(): Promise<RelationshipState | undefined> {
    const row = await this.db.relationship.get('current');
    if (!row) return undefined;
    const { id: _id, ...state } = row;
    return state;
  }

  async saveHerDayEvent(event: HerDayEvent): Promise<void> {
    await this.db.herDayEvents.put(event);
  }

  async listHerDayEvents(): Promise<HerDayEvent[]> {
    return this.db.herDayEvents.toArray();
  }

  async saveProactiveCandidate(candidate: ProactiveCandidate): Promise<void> {
    await this.db.proactiveCandidates.put(candidate);
  }

  async listProactiveCandidates(): Promise<ProactiveCandidate[]> {
    return this.db.proactiveCandidates.toArray();
  }

  async saveFeedPost(post: FeedPost): Promise<void> {
    await this.db.feedPosts.put(post);
  }

  async updateFeedPost(post: FeedPost): Promise<void> {
    await this.db.feedPosts.put(post);
  }

  async listFeedPosts(): Promise<FeedPost[]> {
    const posts = await this.db.feedPosts.toArray();
    return posts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async savePromptLog(log: PromptLog): Promise<void> {
    await this.db.promptLogs.put(log);
  }

  async listPromptLogs(): Promise<PromptLog[]> {
    const logs = await this.db.promptLogs.toArray();
    return logs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async clearAll(): Promise<void> {
    await this.db.transaction('rw', this.db.tables, async () => {
      await Promise.all(this.db.tables.map((table) => table.clear()));
    });
  }
}
```

- [ ] **Step 5: Run storage tests**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/storage
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/galpet-mvp/package.json apps/galpet-mvp/package-lock.json apps/galpet-mvp/src/storage/dexieStorageAdapter.ts apps/galpet-mvp/tests/storage/dexieStorageAdapter.test.ts
git commit -m "feat: persist galpet state in indexeddb"
```

---

### Task 11: Platform and Live2D Fallback Interfaces

**Files:**
- Create: `apps/galpet-mvp/src/platform/platformAdapter.ts`
- Create: `apps/galpet-mvp/src/platform/webPlatformAdapter.ts`
- Create: `apps/galpet-mvp/src/live2d/live2DController.ts`
- Create: `apps/galpet-mvp/src/live2d/fallbackLive2DController.ts`
- Create: `apps/galpet-mvp/tests/brain/fallbackLive2DController.test.ts`

- [ ] **Step 1: Write failing Live2D fallback test**

Create `apps/galpet-mvp/tests/brain/fallbackLive2DController.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { FallbackLive2DController } from '../../src/live2d/fallbackLive2DController';

describe('FallbackLive2DController', () => {
  it('stores expression and motion state for UI rendering', () => {
    const controller = new FallbackLive2DController();
    controller.setExpression('shy');
    controller.playMotion('nod');

    expect(controller.getState()).toEqual({ expression: 'shy', motion: 'nod', lastRelationshipEffect: undefined });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/brain/fallbackLive2DController.test.ts
```

Expected: FAIL because `FallbackLive2DController` does not exist.

- [ ] **Step 3: Add interfaces and fallback**

Create `apps/galpet-mvp/src/platform/platformAdapter.ts`:

```ts
export interface PlatformAdapter {
  showInAppLockscreen(text: string): Promise<void>;
  saveImage(assetId: string): Promise<void>;
}
```

Create `apps/galpet-mvp/src/platform/webPlatformAdapter.ts`:

```ts
import type { PlatformAdapter } from './platformAdapter';

export class WebPlatformAdapter implements PlatformAdapter {
  private lockscreenText = '';

  async showInAppLockscreen(text: string): Promise<void> {
    this.lockscreenText = text;
  }

  async saveImage(assetId: string): Promise<void> {
    window.localStorage.setItem(`saved-image:${assetId}`, 'true');
  }

  getLockscreenText(): string {
    return this.lockscreenText;
  }
}
```

Create `apps/galpet-mvp/src/live2d/live2DController.ts`:

```ts
export type Live2DExpression = 'neutral' | 'smile' | 'shy' | 'concerned';
export type Live2DMotion = 'idle' | 'nod' | 'look_away' | 'lean_in';
export type RelationshipEffect = 'affection_up' | 'mood_up' | 'trust_up';

export interface Live2DController {
  setExpression(expression: Live2DExpression): void;
  playMotion(motion: Live2DMotion): void;
  applyRelationshipReaction(effect: RelationshipEffect): void;
}
```

Create `apps/galpet-mvp/src/live2d/fallbackLive2DController.ts`:

```ts
import type { Live2DController, Live2DExpression, Live2DMotion, RelationshipEffect } from './live2DController';

export class FallbackLive2DController implements Live2DController {
  private expression: Live2DExpression = 'neutral';
  private motion: Live2DMotion = 'idle';
  private lastRelationshipEffect?: RelationshipEffect;

  setExpression(expression: Live2DExpression): void {
    this.expression = expression;
  }

  playMotion(motion: Live2DMotion): void {
    this.motion = motion;
  }

  applyRelationshipReaction(effect: RelationshipEffect): void {
    this.lastRelationshipEffect = effect;
  }

  getState(): { expression: Live2DExpression; motion: Live2DMotion; lastRelationshipEffect?: RelationshipEffect } {
    return {
      expression: this.expression,
      motion: this.motion,
      lastRelationshipEffect: this.lastRelationshipEffect
    };
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/brain/fallbackLive2DController.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/galpet-mvp/src/platform apps/galpet-mvp/src/live2d apps/galpet-mvp/tests/brain/fallbackLive2DController.test.ts
git commit -m "feat: add platform and live2d fallback adapters"
```

---

### Task 12: App Store Provider for Brain State

**Files:**
- Create: `apps/galpet-mvp/src/app/appStore.tsx`
- Create: `apps/galpet-mvp/src/app/routes.ts`
- Create: `apps/galpet-mvp/src/test/renderWithApp.tsx`
- Create: `apps/galpet-mvp/tests/ui/appStore.test.tsx`

- [ ] **Step 1: Write failing store test**

Create `apps/galpet-mvp/tests/ui/appStore.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ChatPanel } from '../../src/ui/ChatPanel';
import { renderWithApp } from '../../src/test/renderWithApp';

describe('app store', () => {
  it('submits a user message through LocalBrain and renders heroine reply', async () => {
    renderWithApp(<ChatPanel />);
    await userEvent.type(screen.getByLabelText('输入消息'), '焦虑的时候可以吃点甜的。');
    await userEvent.click(screen.getByRole('button', { name: '发送' }));

    expect(await screen.findByText('嗯……我记住了。下次心里乱的时候，我试试看。')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/ui/appStore.test.tsx
```

Expected: FAIL because `ChatPanel` and `renderWithApp` do not exist.

- [ ] **Step 3: Add app store**

Create `apps/galpet-mvp/src/app/routes.ts`:

```ts
export type AppRoute = 'home' | 'feed' | 'admin';
```

Create `apps/galpet-mvp/src/app/appStore.tsx`:

```tsx
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { MockAIClient } from '../ai/mockAIClient';
import { LocalBrain } from '../brain/localBrain';
import type { FeedPost, HerDayEvent, Memory, Message, PromptLog, ProactiveCandidate, RelationshipState } from '../domain/types';
import { DEFAULT_RELATIONSHIP } from '../brain/seed';
import { InMemoryStorageAdapter } from '../storage/inMemoryStorageAdapter';
import type { StorageAdapter } from '../storage/storageAdapter';
import type { AIClient } from '../ai/aiClient';
import type { AppRoute } from './routes';

export type AppSnapshot = {
  route: AppRoute;
  messages: Message[];
  memories: Memory[];
  relationship: RelationshipState;
  herDayEvents: HerDayEvent[];
  proactiveCandidates: ProactiveCandidate[];
  feedPosts: FeedPost[];
  promptLogs: PromptLog[];
};

type AppStore = AppSnapshot & {
  sendMessage(text: string): Promise<void>;
  planAndProactivelyAppear(): Promise<void>;
  openLatestProactive(): Promise<void>;
  choose(choiceId: string): Promise<void>;
  publishFeed(): Promise<void>;
  likePost(postId: string): Promise<void>;
  setRoute(route: AppRoute): void;
  refresh(): Promise<void>;
};

const AppStoreContext = createContext<AppStore | undefined>(undefined);

export function AppStoreProvider({ children, storage = new InMemoryStorageAdapter(), ai = new MockAIClient() }: { children: ReactNode; storage?: StorageAdapter; ai?: AIClient }) {
  const [brain, setBrain] = useState<LocalBrain>();
  const [snapshot, setSnapshot] = useState<AppSnapshot>({
    route: 'home',
    messages: [],
    memories: [],
    relationship: DEFAULT_RELATIONSHIP,
    herDayEvents: [],
    proactiveCandidates: [],
    feedPosts: [],
    promptLogs: []
  });

  const refresh = useCallback(async () => {
    setSnapshot((current) => ({ ...current, route: current.route }));
    const relationship = (await storage.getRelationshipState()) ?? DEFAULT_RELATIONSHIP;
    setSnapshot((current) => ({
      ...current,
      messages: await storage.listMessages(),
      memories: await storage.listMemories(),
      relationship,
      herDayEvents: await storage.listHerDayEvents(),
      proactiveCandidates: await storage.listProactiveCandidates(),
      feedPosts: await storage.listFeedPosts(),
      promptLogs: await storage.listPromptLogs()
    }));
  }, [storage]);

  useEffect(() => {
    LocalBrain.create({ storage, ai }).then(async (created) => {
      setBrain(created);
      await refresh();
    });
  }, [ai, refresh, storage]);

  const value = useMemo<AppStore>(() => ({
    ...snapshot,
    async sendMessage(text: string) {
      if (!brain) return;
      await brain.handleUserMessage(text);
      await refresh();
    },
    async planAndProactivelyAppear() {
      if (!brain) return;
      await brain.planHerDay('2026-06-10');
      await brain.runProactiveTick('2026-06-10T15:10:00.000Z');
      await refresh();
    },
    async openLatestProactive() {
      if (!brain) return;
      const candidates = await storage.listProactiveCandidates();
      const latest = candidates[candidates.length - 1];
      if (latest) await brain.openProactiveCandidate(latest.id);
      await refresh();
    },
    async choose(choiceId: string) {
      if (!brain) return;
      await brain.applyChoice(choiceId);
      await refresh();
    },
    async publishFeed() {
      if (!brain) return;
      await brain.publishSweetShopFeed();
      await refresh();
    },
    async likePost(postId: string) {
      if (!brain) return;
      await brain.likeFeedPost(postId);
      await refresh();
    },
    setRoute(route: AppRoute) {
      setSnapshot((current) => ({ ...current, route }));
    },
    refresh
  }), [brain, refresh, snapshot, storage]);

  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
}

export function useAppStore(): AppStore {
  const store = useContext(AppStoreContext);
  if (!store) throw new Error('useAppStore must be used inside AppStoreProvider');
  return store;
}
```

Create `apps/galpet-mvp/src/test/renderWithApp.tsx`:

```tsx
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { AppStoreProvider } from '../app/appStore';

export function renderWithApp(ui: ReactElement) {
  return render(<AppStoreProvider>{ui}</AppStoreProvider>);
}
```

- [ ] **Step 4: Create minimal ChatPanel for store test**

Create `apps/galpet-mvp/src/ui/ChatPanel.tsx`:

```tsx
import { useState } from 'react';
import { useAppStore } from '../app/appStore';

export function ChatPanel() {
  const { messages, sendMessage } = useAppStore();
  const [text, setText] = useState('');

  async function submit() {
    if (!text.trim()) return;
    await sendMessage(text.trim());
    setText('');
  }

  return (
    <section className="chat-panel">
      <div className="message-list">
        {messages.map((message) => (
          <p key={message.id} className={`message message-${message.role}`}>{message.text}</p>
        ))}
      </div>
      <label>
        输入消息
        <input value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <button type="button" onClick={submit}>发送</button>
    </section>
  );
}
```

- [ ] **Step 5: Run test to verify it passes**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/ui/appStore.test.tsx
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/galpet-mvp/src/app apps/galpet-mvp/src/test/renderWithApp.tsx apps/galpet-mvp/src/ui/ChatPanel.tsx apps/galpet-mvp/tests/ui/appStore.test.tsx
git commit -m "feat: connect ui store to local brain"
```

---

### Task 13: Mobile Product Shell and Heroine Stage

**Files:**
- Modify: `apps/galpet-mvp/src/app/App.tsx`
- Modify: `apps/galpet-mvp/src/styles.css`
- Create: `apps/galpet-mvp/src/ui/Shell.tsx`
- Create: `apps/galpet-mvp/src/ui/HeroineStage.tsx`
- Create: `apps/galpet-mvp/tests/ui/shell.test.tsx`

- [ ] **Step 1: Write failing shell test**

Create `apps/galpet-mvp/tests/ui/shell.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/app/App';
import { renderWithApp } from '../../src/test/renderWithApp';

describe('Shell', () => {
  it('renders the mobile GalPet surface as the first screen', () => {
    renderWithApp(<App />);
    expect(screen.getByText('小凪')).toBeInTheDocument();
    expect(screen.getByText('熟悉中')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '动态' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '后台' })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/ui/shell.test.tsx
```

Expected: FAIL because shell components do not exist.

- [ ] **Step 3: Add shell and stage**

Create `apps/galpet-mvp/src/ui/HeroineStage.tsx`:

```tsx
import { useAppStore } from '../app/appStore';

export function HeroineStage() {
  const { relationship } = useAppStore();
  return (
    <section className="heroine-stage" aria-label="角色舞台">
      <div className="room-bg" />
      <div className="heroine-standee" data-mood={relationship.mood >= 60 ? 'soft' : 'quiet'}>
        <div className="heroine-face" />
        <div className="heroine-body" />
      </div>
      <p className="stage-status">今天的心情 {relationship.mood}</p>
    </section>
  );
}
```

Create `apps/galpet-mvp/src/ui/Shell.tsx`:

```tsx
import { MessageCircle, Settings, Sparkles } from 'lucide-react';
import { useAppStore } from '../app/appStore';
import { ChatPanel } from './ChatPanel';
import { HeroineStage } from './HeroineStage';

const stageLabel = {
  stranger: '初识',
  familiar: '熟悉中',
  warm: '靠近中',
  close: '亲密'
};

export function Shell() {
  const { relationship, setRoute } = useAppStore();
  return (
    <main className="phone-shell">
      <header className="top-bar">
        <div>
          <h1>小凪</h1>
          <span>{stageLabel[relationship.stage]}</span>
        </div>
        <div className="top-actions">
          <button type="button" onClick={() => setRoute('feed')} aria-label="动态"><Sparkles /></button>
          <button type="button" onClick={() => setRoute('admin')} aria-label="后台"><Settings /></button>
        </div>
      </header>
      <HeroineStage />
      <section className="conversation-surface">
        <div className="conversation-title"><MessageCircle size={16} /> 私聊</div>
        <ChatPanel />
      </section>
    </main>
  );
}
```

Modify `apps/galpet-mvp/src/app/App.tsx`:

```tsx
import { AppStoreProvider } from './appStore';
import { Shell } from '../ui/Shell';

export function App() {
  return (
    <AppStoreProvider>
      <Shell />
    </AppStoreProvider>
  );
}
```

Modify `apps/galpet-mvp/src/styles.css` with mobile shell styles:

```css
* {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: #e8ece4;
  color: #1b1b1f;
}

button, input {
  font: inherit;
}

.phone-shell {
  width: min(100vw, 430px);
  min-height: 100vh;
  margin: 0 auto;
  background: #fbf7f1;
  display: grid;
  grid-template-rows: auto minmax(260px, 42vh) minmax(280px, 1fr);
}

.top-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 18px 18px 10px;
}

.top-bar h1 {
  margin: 0;
  font-size: 24px;
}

.top-bar span {
  color: #6d6a61;
  font-size: 13px;
}

.top-actions {
  display: flex;
  gap: 8px;
}

.top-actions button {
  width: 38px;
  height: 38px;
  border: 1px solid #ded6c8;
  background: #fffaf3;
  border-radius: 8px;
  display: grid;
  place-items: center;
}

.heroine-stage {
  position: relative;
  overflow: hidden;
  background: linear-gradient(#dfe7e9, #f6e9dd);
}

.room-bg {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(90deg, transparent 49%, rgba(255,255,255,.45) 50%, transparent 51%),
    linear-gradient(#c8d6d7 0 46%, #d6c8b7 46% 100%);
}

.heroine-standee {
  position: absolute;
  left: 50%;
  bottom: 0;
  width: 150px;
  height: 230px;
  transform: translateX(-50%);
}

.heroine-face {
  width: 74px;
  height: 74px;
  margin: 10px auto 0;
  border-radius: 50%;
  background: #f3c6b8;
  box-shadow: inset 18px 0 #3d3140;
}

.heroine-body {
  width: 118px;
  height: 150px;
  margin: -2px auto 0;
  border-radius: 44px 44px 12px 12px;
  background: #6f8795;
}

.stage-status {
  position: absolute;
  left: 16px;
  bottom: 12px;
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(255, 250, 243, .86);
  font-size: 13px;
}

.conversation-surface {
  padding: 14px;
  display: grid;
  grid-template-rows: auto 1fr;
  gap: 10px;
}

.conversation-title {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #5b5a55;
  font-size: 13px;
}

.message-list {
  display: grid;
  gap: 8px;
  align-content: start;
  min-height: 130px;
  max-height: 260px;
  overflow: auto;
}

.message {
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  line-height: 1.45;
}

.message-user {
  justify-self: end;
  background: #ddebd4;
}

.message-heroine {
  justify-self: start;
  background: #ffffff;
}

.chat-panel label {
  display: grid;
  gap: 6px;
  color: #5b5a55;
  font-size: 13px;
}

.chat-panel input {
  width: 100%;
  border: 1px solid #ded6c8;
  border-radius: 8px;
  padding: 10px 12px;
  background: #fff;
}

.chat-panel button {
  margin-top: 8px;
  width: 100%;
  border: 0;
  border-radius: 8px;
  padding: 11px 12px;
  background: #2f4d54;
  color: #fff;
}
```

- [ ] **Step 4: Run shell test**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/ui/shell.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/galpet-mvp/src/app/App.tsx apps/galpet-mvp/src/styles.css apps/galpet-mvp/src/ui/Shell.tsx apps/galpet-mvp/src/ui/HeroineStage.tsx apps/galpet-mvp/tests/ui/shell.test.tsx
git commit -m "feat: add galpet mobile shell"
```

---

### Task 14: Lock Screen Simulation, Photo Modal, and Choices

**Files:**
- Create: `apps/galpet-mvp/src/ui/LockScreenSim.tsx`
- Create: `apps/galpet-mvp/src/ui/PhotoModal.tsx`
- Create: `apps/galpet-mvp/src/ui/ChoiceBar.tsx`
- Modify: `apps/galpet-mvp/src/ui/Shell.tsx`
- Modify: `apps/galpet-mvp/src/styles.css`
- Create: `apps/galpet-mvp/tests/ui/proactiveRoute.test.tsx`

- [ ] **Step 1: Write failing route test**

Create `apps/galpet-mvp/tests/ui/proactiveRoute.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/app/App';
import { renderWithApp } from '../../src/test/renderWithApp';

describe('proactive route UI', () => {
  it('shows proactive lockscreen, opens chat, closes dessert photo, and applies choice', async () => {
    renderWithApp(<App />);
    await userEvent.type(screen.getByLabelText('输入消息'), '焦虑的时候可以吃点甜的。');
    await userEvent.click(screen.getByRole('button', { name: '发送' }));
    await userEvent.click(screen.getByRole('button', { name: '生成她的一天' }));

    expect(await screen.findByText('猜猜我现在在哪里？')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '打开主动消息' }));
    expect(await screen.findByText('甜品店')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '关闭照片' }));
    await userEvent.click(screen.getByRole('button', { name: '现在好点了吗？' }));

    expect(await screen.findByText(/今天的心情/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/ui/proactiveRoute.test.tsx
```

Expected: FAIL because components and buttons are missing.

- [ ] **Step 3: Add route components**

Create `apps/galpet-mvp/src/ui/LockScreenSim.tsx`:

```tsx
import { useAppStore } from '../app/appStore';

export function LockScreenSim() {
  const { proactiveCandidates, planAndProactivelyAppear, openLatestProactive } = useAppStore();
  const latest = proactiveCandidates[proactiveCandidates.length - 1];

  return (
    <section className="lockscreen-sim" aria-label="锁屏模拟">
      <button type="button" onClick={planAndProactivelyAppear}>生成她的一天</button>
      {latest ? (
        <div className="notification">
          <p>{latest.draftText}</p>
          <small>{latest.reason}</small>
          <button type="button" onClick={openLatestProactive}>打开主动消息</button>
        </div>
      ) : null}
    </section>
  );
}
```

Create `apps/galpet-mvp/src/ui/PhotoModal.tsx`:

```tsx
export function PhotoModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="photo-modal" role="dialog" aria-label="甜品照片">
      <div className="dessert-photo">
        <span>甜品店</span>
      </div>
      <button type="button" onClick={onClose}>关闭照片</button>
    </div>
  );
}
```

Create `apps/galpet-mvp/src/ui/ChoiceBar.tsx`:

```tsx
import { SWEET_SHOP_CHOICES } from '../brain/choiceEngine';
import { useAppStore } from '../app/appStore';

export function ChoiceBar() {
  const { choose } = useAppStore();
  return (
    <div className="choice-bar">
      {SWEET_SHOP_CHOICES.map((choice) => (
        <button key={choice.id} type="button" onClick={() => choose(choice.id)}>
          {choice.label}
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Wire route components into Shell**

Modify `apps/galpet-mvp/src/ui/Shell.tsx`:

```tsx
import { useState } from 'react';
import { MessageCircle, Settings, Sparkles } from 'lucide-react';
import { useAppStore } from '../app/appStore';
import { ChatPanel } from './ChatPanel';
import { ChoiceBar } from './ChoiceBar';
import { HeroineStage } from './HeroineStage';
import { LockScreenSim } from './LockScreenSim';
import { PhotoModal } from './PhotoModal';

const stageLabel = {
  stranger: '初识',
  familiar: '熟悉中',
  warm: '靠近中',
  close: '亲密'
};

export function Shell() {
  const { relationship, messages, setRoute } = useAppStore();
  const [photoOpen, setPhotoOpen] = useState(false);
  const hasDessertContext = messages.some((message) => message.text.includes('甜品店'));

  return (
    <main className="phone-shell">
      <header className="top-bar">
        <div>
          <h1>小凪</h1>
          <span>{stageLabel[relationship.stage]}</span>
        </div>
        <div className="top-actions">
          <button type="button" onClick={() => setRoute('feed')} aria-label="动态"><Sparkles /></button>
          <button type="button" onClick={() => setRoute('admin')} aria-label="后台"><Settings /></button>
        </div>
      </header>
      <HeroineStage />
      <LockScreenSim />
      <section className="conversation-surface">
        <div className="conversation-title"><MessageCircle size={16} /> 私聊</div>
        <ChatPanel />
        {hasDessertContext ? (
          <>
            <button type="button" className="photo-entry" onClick={() => setPhotoOpen(true)}>查看甜品照片</button>
            <ChoiceBar />
          </>
        ) : null}
      </section>
      <PhotoModal open={photoOpen || hasDessertContext} onClose={() => setPhotoOpen(false)} />
    </main>
  );
}
```

Modify `apps/galpet-mvp/src/styles.css` by appending:

```css
.lockscreen-sim {
  padding: 0 14px;
}

.lockscreen-sim > button,
.notification button,
.choice-bar button,
.photo-entry {
  border: 0;
  border-radius: 8px;
  padding: 10px 12px;
  background: #2f4d54;
  color: #fff;
}

.notification {
  margin-top: 8px;
  padding: 12px;
  border-radius: 8px;
  background: #1f2933;
  color: #fff;
}

.notification p {
  margin: 0 0 6px;
}

.notification small {
  display: block;
  margin-bottom: 10px;
  color: #cbd5df;
}

.photo-modal {
  position: fixed;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(0,0,0,.36);
}

.dessert-photo {
  width: min(82vw, 340px);
  aspect-ratio: 4 / 3;
  border-radius: 8px;
  display: grid;
  place-items: center;
  background: radial-gradient(circle at 50% 45%, #ffd8a8 0 24%, #bf7b62 25% 36%, #fff7e6 37% 100%);
  color: #5a2f23;
  font-weight: 700;
}

.photo-modal button {
  margin-top: 12px;
  border: 0;
  border-radius: 8px;
  padding: 10px 12px;
}

.choice-bar {
  display: grid;
  gap: 8px;
}
```

- [ ] **Step 5: Run route test**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/ui/proactiveRoute.test.tsx
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/galpet-mvp/src/ui/LockScreenSim.tsx apps/galpet-mvp/src/ui/PhotoModal.tsx apps/galpet-mvp/src/ui/ChoiceBar.tsx apps/galpet-mvp/src/ui/Shell.tsx apps/galpet-mvp/src/styles.css apps/galpet-mvp/tests/ui/proactiveRoute.test.tsx
git commit -m "feat: add proactive route ui"
```

---

### Task 15: Feed Page and Admin Debug Panel

**Files:**
- Create: `apps/galpet-mvp/src/ui/FeedPanel.tsx`
- Create: `apps/galpet-mvp/src/ui/AdminPanel.tsx`
- Modify: `apps/galpet-mvp/src/ui/Shell.tsx`
- Modify: `apps/galpet-mvp/src/styles.css`
- Create: `apps/galpet-mvp/tests/ui/feedAndAdmin.test.tsx`

- [ ] **Step 1: Write failing UI test**

Create `apps/galpet-mvp/tests/ui/feedAndAdmin.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/app/App';
import { renderWithApp } from '../../src/test/renderWithApp';

describe('feed and admin panels', () => {
  it('publishes feed, likes it, and exposes prompt logs in admin', async () => {
    renderWithApp(<App />);
    await userEvent.type(screen.getByLabelText('输入消息'), '焦虑的时候可以吃点甜的。');
    await userEvent.click(screen.getByRole('button', { name: '发送' }));
    await userEvent.click(screen.getByRole('button', { name: '生成她的一天' }));
    await userEvent.click(screen.getByRole('button', { name: '打开主动消息' }));
    await userEvent.click(screen.getByRole('button', { name: '关闭照片' }));
    await userEvent.click(screen.getByRole('button', { name: '现在好点了吗？' }));
    await userEvent.click(screen.getByRole('button', { name: '动态' }));
    await userEvent.click(screen.getByRole('button', { name: '发布甜品动态' }));
    await userEvent.click(screen.getByRole('button', { name: '点赞' }));
    expect(await screen.findByText(/你刚刚给那条动态点赞了吧/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '后台' }));
    expect(await screen.findByText('Prompt Log')).toBeInTheDocument();
    expect(screen.getByText('memory_extractor')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/ui/feedAndAdmin.test.tsx
```

Expected: FAIL because FeedPanel and AdminPanel do not exist.

- [ ] **Step 3: Add FeedPanel**

Create `apps/galpet-mvp/src/ui/FeedPanel.tsx`:

```tsx
import { useAppStore } from '../app/appStore';

export function FeedPanel() {
  const { feedPosts, publishFeed, likePost } = useAppStore();
  return (
    <section className="feed-panel">
      <button type="button" onClick={publishFeed}>发布甜品动态</button>
      {feedPosts.map((post) => (
        <article key={post.id} className="feed-post">
          <p>{post.text}</p>
          <button type="button" onClick={() => likePost(post.id)} disabled={post.likedByUser}>
            {post.likedByUser ? '已点赞' : '点赞'}
          </button>
        </article>
      ))}
    </section>
  );
}
```

- [ ] **Step 4: Add AdminPanel**

Create `apps/galpet-mvp/src/ui/AdminPanel.tsx`:

```tsx
import { useAppStore } from '../app/appStore';

export function AdminPanel() {
  const { memories, relationship, herDayEvents, proactiveCandidates, promptLogs } = useAppStore();
  return (
    <section className="admin-panel">
      <h2>Debug</h2>
      <h3>Relationship</h3>
      <pre>{JSON.stringify(relationship, null, 2)}</pre>
      <h3>Memory</h3>
      <ul>{memories.map((memory) => <li key={memory.id}>{memory.type}: {memory.text}</li>)}</ul>
      <h3>Her Day</h3>
      <ul>{herDayEvents.map((event) => <li key={event.id}>{event.type}: {event.summary}</li>)}</ul>
      <h3>Proactive Candidate</h3>
      <ul>{proactiveCandidates.map((candidate) => <li key={candidate.id}>{candidate.reason}</li>)}</ul>
      <h3>Prompt Log</h3>
      <ul>{promptLogs.map((log) => <li key={log.id}>{log.kind}</li>)}</ul>
    </section>
  );
}
```

- [ ] **Step 5: Wire route rendering**

Modify `apps/galpet-mvp/src/ui/Shell.tsx` to import `FeedPanel` and `AdminPanel`, then render by route inside `.conversation-surface`:

```tsx
import { FeedPanel } from './FeedPanel';
import { AdminPanel } from './AdminPanel';
```

Replace the current `.conversation-surface` contents with:

```tsx
<section className="conversation-surface">
  {route === 'home' ? (
    <>
      <div className="conversation-title"><MessageCircle size={16} /> 私聊</div>
      <ChatPanel />
      {hasDessertContext ? (
        <>
          <button type="button" className="photo-entry" onClick={() => setPhotoOpen(true)}>查看甜品照片</button>
          <ChoiceBar />
        </>
      ) : null}
    </>
  ) : null}
  {route === 'feed' ? <FeedPanel /> : null}
  {route === 'admin' ? <AdminPanel /> : null}
</section>
```

Also change the store destructuring to include `route`:

```tsx
const { route, relationship, messages, setRoute } = useAppStore();
```

Modify `apps/galpet-mvp/src/styles.css` by appending:

```css
.feed-panel,
.admin-panel {
  display: grid;
  gap: 10px;
  align-content: start;
}

.feed-post,
.admin-panel pre,
.admin-panel li {
  border-radius: 8px;
  background: #fff;
  padding: 10px 12px;
}

.feed-post p {
  margin-top: 0;
}

.admin-panel {
  max-height: 360px;
  overflow: auto;
}

.admin-panel h2,
.admin-panel h3 {
  margin: 0;
}
```

- [ ] **Step 6: Run UI test**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/ui/feedAndAdmin.test.tsx
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/galpet-mvp/src/ui/FeedPanel.tsx apps/galpet-mvp/src/ui/AdminPanel.tsx apps/galpet-mvp/src/ui/Shell.tsx apps/galpet-mvp/src/styles.css apps/galpet-mvp/tests/ui/feedAndAdmin.test.tsx
git commit -m "feat: add feed and debug panels"
```

---

### Task 16: Runtime AI Mode Switch

**Files:**
- Create: `apps/galpet-mvp/src/ai/createAIClient.ts`
- Modify: `apps/galpet-mvp/src/app/App.tsx`
- Create: `apps/galpet-mvp/tests/ai/createAIClient.test.ts`

- [ ] **Step 1: Write failing factory test**

Create `apps/galpet-mvp/tests/ai/createAIClient.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createAIClient } from '../../src/ai/createAIClient';
import { DeepSeekClient } from '../../src/ai/deepSeekClient';
import { MockAIClient } from '../../src/ai/mockAIClient';

describe('createAIClient', () => {
  it('uses mock mode by default', () => {
    expect(createAIClient({ mode: 'mock' })).toBeInstanceOf(MockAIClient);
  });

  it('uses DeepSeek when mode is deepseek', () => {
    expect(createAIClient({ mode: 'deepseek', baseUrl: '/api/deepseek', model: 'deepseek-chat' })).toBeInstanceOf(DeepSeekClient);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/ai/createAIClient.test.ts
```

Expected: FAIL because `createAIClient` does not exist.

- [ ] **Step 3: Add AI factory**

Create `apps/galpet-mvp/src/ai/createAIClient.ts`:

```ts
import type { AIClient } from './aiClient';
import { DeepSeekClient } from './deepSeekClient';
import { MockAIClient } from './mockAIClient';

export type CreateAIClientOptions =
  | { mode: 'mock' }
  | { mode: 'deepseek'; baseUrl: string; model: string };

export function createAIClient(options: CreateAIClientOptions): AIClient {
  if (options.mode === 'deepseek') {
    return new DeepSeekClient({ baseUrl: options.baseUrl, model: options.model });
  }
  return new MockAIClient();
}
```

- [ ] **Step 4: Wire App to env**

Modify `apps/galpet-mvp/src/app/App.tsx`:

```tsx
import { createAIClient } from '../ai/createAIClient';
import { DexieStorageAdapter } from '../storage/dexieStorageAdapter';
import { AppStoreProvider } from './appStore';
import { Shell } from '../ui/Shell';

const ai = createAIClient(
  import.meta.env.VITE_AI_MODE === 'deepseek'
    ? {
        mode: 'deepseek',
        baseUrl: import.meta.env.VITE_DEEPSEEK_BASE_URL ?? '/api/deepseek',
        model: import.meta.env.VITE_DEEPSEEK_MODEL ?? 'deepseek-chat'
      }
    : { mode: 'mock' }
);

const storage = new DexieStorageAdapter();

export function App() {
  return (
    <AppStoreProvider ai={ai} storage={storage}>
      <Shell />
    </AppStoreProvider>
  );
}
```

Modify `apps/galpet-mvp/.env.example`:

```bash
DEEPSEEK_API_KEY=
VITE_AI_MODE=mock
VITE_DEEPSEEK_MODEL=deepseek-chat
VITE_DEEPSEEK_BASE_URL=/api/deepseek
```

- [ ] **Step 5: Run tests**

Run:

```bash
cd apps/galpet-mvp
npm run test -- tests/ai/createAIClient.test.ts tests/ui/shell.test.tsx
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/galpet-mvp/src/ai/createAIClient.ts apps/galpet-mvp/src/app/App.tsx apps/galpet-mvp/.env.example apps/galpet-mvp/tests/ai/createAIClient.test.ts
git commit -m "feat: add runtime ai mode switch"
```

---

### Task 17: Real DeepSeek Smoke Test

**Files:**
- Create: `apps/galpet-mvp/tests/integration/deepseekSmoke.test.ts`
- Modify: `apps/galpet-mvp/package.json`

- [ ] **Step 1: Write gated smoke test**

Create `apps/galpet-mvp/tests/integration/deepseekSmoke.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { DeepSeekClient } from '../../src/ai/deepSeekClient';
import { LocalBrain } from '../../src/brain/localBrain';
import { InMemoryStorageAdapter } from '../../src/storage/inMemoryStorageAdapter';

const apiKey = process.env.DEEPSEEK_API_KEY;

describe.skipIf(!apiKey)('real DeepSeek core loop smoke', () => {
  it('runs the real AI chain through memory, her day, and proactive copy', async () => {
    const fetcher = async (url: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      headers.set('Authorization', `Bearer ${apiKey}`);
      return fetch(`https://api.deepseek.com${String(url).replace('/api/deepseek', '')}`, {
        ...init,
        headers
      });
    };

    const storage = new InMemoryStorageAdapter();
    const ai = new DeepSeekClient({ baseUrl: '/api/deepseek', model: process.env.VITE_DEEPSEEK_MODEL ?? 'deepseek-chat', fetcher });
    const brain = await LocalBrain.create({ storage, ai });

    await brain.handleUserMessage('焦虑的时候可以吃点甜的。');
    await brain.planHerDay('2026-06-10');
    const candidate = await brain.runProactiveTick('2026-06-10T15:10:00.000Z');

    expect((await storage.listMemories()).length).toBeGreaterThan(0);
    expect((await storage.listHerDayEvents()).length).toBeGreaterThan(0);
    expect(candidate?.draftText?.length).toBeGreaterThan(0);
  }, 60000);
});
```

- [ ] **Step 2: Run smoke test without key**

Run:

```bash
cd apps/galpet-mvp
unset DEEPSEEK_API_KEY
npm run test -- tests/integration/deepseekSmoke.test.ts
```

Expected: test is skipped because no API key is present.

- [ ] **Step 3: Run smoke test with key**

Run:

```bash
cd apps/galpet-mvp
DEEPSEEK_API_KEY=your_local_key npm run test -- tests/integration/deepseekSmoke.test.ts
```

Expected: PASS, with real DeepSeek calls. If DeepSeek returns non-JSON, strengthen `SYSTEM_GUARDRAIL` and prompts in `src/ai/prompts.ts`, then rerun this exact command.

- [ ] **Step 4: Confirm no key was written**

Run:

```bash
cd /Users/yunshan/Documents/AiNakojo
rg -n "sk-|DEEPSEEK_API_KEY=.*[A-Za-z0-9]" apps/galpet-mvp docs
```

Expected: no real key appears. `.env.example` may contain `DEEPSEEK_API_KEY=` with an empty value.

- [ ] **Step 5: Commit**

```bash
git add apps/galpet-mvp/tests/integration/deepseekSmoke.test.ts apps/galpet-mvp/package.json
git commit -m "test: add real deepseek smoke coverage"
```

---

### Task 18: End-to-End Verification and Handoff Docs

**Files:**
- Create: `apps/galpet-mvp/README.md`
- Modify: `docs/galpet/README.md`

- [ ] **Step 1: Add app README**

Create `apps/galpet-mvp/README.md`:

```md
# GalPet MVP

真实核心闭环：

用户消息 -> AI 记忆抽取 -> 她的一天 -> 主动候选 -> 主动消息 -> Galgame 选择 -> 关系变化 -> QQ 空间动态 -> 点赞回流私聊。

## Run

```bash
npm install
npm run dev
```

默认使用 mock AI：

```bash
VITE_AI_MODE=mock npm run dev
```

真实 DeepSeek：

```bash
cp .env.example .env.local
```

把 `.env.local` 改成：

```bash
DEEPSEEK_API_KEY=你的本地 key
VITE_AI_MODE=deepseek
VITE_DEEPSEEK_MODEL=deepseek-chat
VITE_DEEPSEEK_BASE_URL=/api/deepseek
```

不要提交 `.env.local`。

## Verify

```bash
npm run test
npm run build
DEEPSEEK_API_KEY=你的本地 key npm run test -- tests/integration/deepseekSmoke.test.ts
```
```

- [ ] **Step 2: Link the app plan from GalPet docs**

Modify `docs/galpet/README.md` and add under "入口文件":

```md
- [../superpowers/plans/2026-06-09-galpet-core-loop-mvp.md](../superpowers/plans/2026-06-09-galpet-core-loop-mvp.md)：真实核心闭环开发计划。
```

- [ ] **Step 3: Run full verification**

Run:

```bash
cd apps/galpet-mvp
npm run test
npm run build
```

Expected: both commands exit with code 0.

- [ ] **Step 4: Run repository key scan**

Run:

```bash
cd /Users/yunshan/Documents/AiNakojo
rg -n "sk-|DEEPSEEK_API_KEY=.*[A-Za-z0-9]" .
```

Expected: no committed secret values.

- [ ] **Step 5: Commit**

```bash
git add apps/galpet-mvp/README.md docs/galpet/README.md
git commit -m "docs: document galpet mvp runtime"
```

---

## Final Acceptance Checklist

- [ ] `cd apps/galpet-mvp && npm run test` passes.
- [ ] `cd apps/galpet-mvp && npm run build` passes.
- [ ] Mock UI can run the sweet-shop loop from user advice to feed backflow.
- [ ] With `VITE_AI_MODE=deepseek`, runtime calls DeepSeek for the core AI links.
- [ ] `DEEPSEEK_API_KEY=... npm run test -- tests/integration/deepseekSmoke.test.ts` passes once with a real local key.
- [ ] Prompt Log contains `decider`, `generator`, `memory_extractor`, `her_day_planner`, `proactive_generator`, and `feed_backflow_generator`.
- [ ] Admin panel shows memories, relationship state, her-day events, proactive candidates, and prompt logs.
- [ ] Strong proactive message has `memoryAnchorId` or `herDayEventId`.
- [ ] Feed like creates a heroine private message with source `feed_backflow`.
- [ ] Repository scan finds no committed API key.

## Self-Review

Spec coverage:

- Real AI core chain: Tasks 4, 8, 9, 16, 17.
- Local-first state: Tasks 3, 8, 10.
- Sweet-shop product loop: Tasks 5, 6, 7, 8, 14, 15.
- UI shell without landing page: Tasks 13, 14, 15.
- Debug backend panels: Task 15.
- No real widget/camera/server/account/payment/vector search: enforced by scope and no tasks create them.

Placeholder scan:

- No placeholder markers or open-ended handling steps are present.

Type consistency:

- `AIClient`, `StorageAdapter`, `LocalBrain`, domain types, and UI store names match across tasks.
