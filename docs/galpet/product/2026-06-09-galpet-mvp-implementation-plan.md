# GalPet 真产品核心闭环 MVP 开发计划

日期：2026-06-09

> **状态更新：已被更新计划取代。** 本文件保留为 2026-06-09 15:09 的历史方案和范围参考。当前执行以 [../../superpowers/plans/2026-06-09-galpet-real-core-loop-mvp.md](../../superpowers/plans/2026-06-09-galpet-real-core-loop-mvp.md) 为准。固定展示主题不能作为产品控制流；真实版本必须由 AI 日程、主动引擎和本地状态决定她何时开口、说什么、如何呈现。

## 0. 一句话结论

本计划不是继续做点击式假 demo，而是新建独立工程 `apps/galpet-mvp`，实现一个真实 AI、local-first、Web 先跑、Capacitor-ready 的移动端 App。

运行时必须真实调用 DeepSeek 的链路：

- 对话回复。
- 判断器。
- 记忆抽取。
- 她的一天生成。
- 主动发言文案。
- 动态回流私聊。

允许先用产品内模拟或占位的链路：

- 系统级锁屏通知。
- Live2D 资产不足时的角色表现。
- 甜品照片素材。

关键原则：

> UI 外壳可以先模拟，认知链路不能假。

## 1. MVP 核心闭环

目标闭环：

```text
用户聊天
-> AI 抽取记忆
-> 她的一天被记忆影响
-> 主动引擎决定来找用户
-> AI 生成人格化主动消息
-> 用户进入 Galgame 对话/照片/选择肢
-> 好感/心情/信任变化
-> 她发动态
-> 用户点赞
-> 二次私聊回流
-> 后续自由聊天继续受记忆和关系影响
```

历史说明中的示例主题：

1. 用户说：“焦虑的时候可以吃点甜的。”
2. `MemoryExtractor` 真实调用 AI，抽取记忆：“用户建议焦虑时吃甜品。”
3. `HerDayPlanner` 真实调用 AI，把这条记忆转为她的一天事件：“明天下午去甜品店试试。”
4. `ProactiveEngine` 根据记忆锚点、她的一天、关系状态和打扰风险打分。
5. 候选通过后，AI 生成主动消息：“猜猜我现在在哪里？”
6. 用户点开后进入私聊。
7. 她说：“你昨晚不是说，焦虑的时候可以吃点甜的吗？我现在在甜品店哦。”
8. 图片蒙层出现，有保存按钮；再次点击关闭。
9. 她说：“看着还不错吧？”
10. 出现 3 个选择肢，最后一个是自由输入。
11. 选择后立刻改变好感、心情、信任，并影响角色表情和后续回复。
12. 对话结束后出现自由输入框和 QQ 空间入口。
13. 她发布甜品店动态。
14. 用户点赞动态。
15. `FeedLoop` 触发二次私聊回流。
16. 后续自由聊天继续带入这段记忆、她的一天事件和选择结果。

## 2. 本版范围

### 2.1 必做

- 新建独立 App，不修改现有 `工作台`。
- 单一女主，不做角色卡市场。
- Web 先跑，竖屏移动端 UI。
- local-first 本地状态。
- 真实 DeepSeek 调用。
- 人格后台。
- 记忆后台。
- 关系状态后台。
- 她的一天后台。
- 主动候选后台。
- Prompt Log 后台。
- Galgame 选择肢。
- QQ 空间式动态。
- 点赞回流私聊。
- Live2D Controller 接口。
- 角色表现 fallback。

### 2.2 暂不做

- 不做热梗。
- 不做真实互联网热点。
- 不做小组件。
- 不做摄像头。
- 不做读屏。
- 不做电话。
- 不做多角色。
- 不做自建服务端。
- 不做账号系统。
- 不做支付。
- 不做向量检索。
- 不做记忆包导入导出。

这些不是永远不做，而是不能阻塞第一条真产品闭环。

## 3. 开源项目参考

### 3.1 MaiBot

项目：[Mai-with-u/MaiBot](https://github.com/Mai-with-u/MaiBot)

参考点：

- 像人一样说话。
- 知道什么时候开口、什么时候不说。
- 人格、回复风格、记忆与上下文的组合。
- 长期记忆与用户信息的抽取思路。

使用边界：

- 只学习设计，不复制代码。
- MaiBot 是 GPL-3.0，不能把代码直接搬进本项目。
- MaiBot 偏群聊/机器人语境，我们要改造成 Galgame 关系产品。

### 3.2 AIRI

项目：[moeru-ai/airi](https://github.com/moeru-ai/airi)

参考点：

- 虚拟角色容器。
- Web/桌面角色运行时。
- Live2D/具身角色的工程组织。
- 移动端/多端 stage 的思路。

使用边界：

- AIRI 不是恋爱关系闭环产品。
- 我们只参考角色身体和运行时，不照搬产品结构。

### 3.3 SillyTavern / World Info

项目：

- [SillyTavern](https://github.com/SillyTavern/SillyTavern)
- [World Info 文档](https://docs.sillytavern.app/usage/core-concepts/worldinfo/)

参考点：

- 角色设定。
- 世界资料。
- 可编辑人格/知识注入后台。
- Prompt 上下文组装。

使用边界：

- 本版不做角色卡市场。
- 只做单女主的人格后台和世界资料后台。

### 3.4 pixi-live2d-display

项目：[guansss/pixi-live2d-display](https://github.com/guansss/pixi-live2d-display)

参考点：

- PixiJS 中展示 Live2D 模型。
- 表情、动作、hit testing 等后续能力。

使用边界：

- MVP 先实现 `Live2DController` 接口。
- 如果没有可用 Live2D 模型，先用立绘/CSS fallback，不阻塞 AI 和关系链路。

### 3.5 Capacitor SQLite

项目：[capacitor-community/sqlite](https://github.com/capacitor-community/sqlite)

参考点：

- 后续移动端本地 SQLite。
- 可替换的 local-first 存储接口。

使用边界：

- MVP 先用 IndexedDB/Dexie。
- 存储层必须封装 `StorageAdapter`，避免后续迁移重写业务逻辑。

### 3.6 DeepSeek API

参考：

- [DeepSeek Chat Completion API](https://api-docs.deepseek.com/api/create-chat-completion)
- [DeepSeek Awesome Integrations](https://github.com/DeepSeek-AI/awesome-deepseek-integration)

参考点：

- `/chat/completions` 调用方式。
- JSON 输出。
- streaming / non-streaming。
- 客户端集成方式。

使用边界：

- API Key 不能写入仓库。
- Web 开发期如遇 CORS，只使用本地 Vite dev proxy。
- 本地 dev proxy 不是产品服务端。
- 模型名做成配置，不在业务逻辑里写死。

## 4. 工程形态

### 4.1 目录

```text
apps/
└── galpet-mvp/
    ├── package.json
    ├── vite.config.ts
    ├── index.html
    ├── src/
    │   ├── app/
    │   ├── brain/
    │   ├── ai/
    │   ├── storage/
    │   ├── platform/
    │   ├── live2d/
    │   ├── ui/
    │   ├── test/
    │   └── main.tsx
    └── tests/
```

### 4.2 技术选择

- React。
- Vite。
- TypeScript。
- Vitest。
- Testing Library。
- Dexie / IndexedDB。
- Zod。
- lucide-react。
- PixiJS / pixi-live2d-display 预留。

### 4.3 运行方式

```bash
cd apps/galpet-mvp
npm install
npm run dev
npm run test
npm run build
```

## 5. 核心模块

### 5.1 LocalBrain

`LocalBrain` 是产品核心，不是 Chat UI 的附属模块。

职责：

- 收到用户消息。
- 保存消息。
- 检索相关记忆。
- 调用判断器。
- 调用回复器。
- 调用记忆抽取器。
- 更新关系状态。
- 触发她的一天。
- 触发主动候选。
- 写 Prompt Log。

公开接口：

```ts
interface LocalBrain {
  handleUserMessage(text: string): Promise<void>
  runMemoryExtraction(messageId: string): Promise<void>
  planHerDay(date: string): Promise<void>
  runProactiveTick(now: string): Promise<ProactiveCandidate | null>
  applyChoice(choiceId: string, freeText?: string): Promise<void>
  likeFeedPost(postId: string): Promise<void>
}
```

### 5.2 AIClient

职责：

- 封装 DeepSeek。
- 超时。
- 重试。
- JSON 解析。
- Zod 校验。
- Prompt Log。
- fallback。

公开接口：

```ts
interface AIClient {
  decideReply(input: DeciderInput): Promise<DeciderOutput>
  generateReply(input: ReplyInput): Promise<ReplyOutput>
  extractMemories(input: MemoryExtractionInput): Promise<MemoryExtractionOutput>
  planHerDay(input: HerDayPlanInput): Promise<HerDayPlanOutput>
  generateProactive(input: ProactiveDraftInput): Promise<ProactiveDraftOutput>
}
```

### 5.3 StorageAdapter

职责：

- 本地读写。
- 导入默认种子数据。
- 清空状态。
- 后续替换 SQLite。

MVP 用 IndexedDB/Dexie。

### 5.4 PlatformAdapter

职责：

- 通知。
- deep link。
- 保存图片。
- 未来 Capacitor 能力。

MVP 的 Web 实现：

- 锁屏模拟。
- 可选 Browser Notification。
- 图片保存模拟。

### 5.5 Live2DController

职责：

- 表情。
- 动作。
- 关系反应。
- 场景状态。

公开接口：

```ts
interface Live2DController {
  setExpression(expression: Live2DExpression): void
  playMotion(motion: Live2DMotion): void
  applyRelationshipReaction(effect: RelationshipEffect): void
}
```

MVP fallback：

- CSS 立绘。
- 表情标签。
- 轻动效。

## 6. 数据模型

### 6.1 Persona

```ts
type Persona = {
  id: string
  name: string
  background: string
  speechStyle: string
  preferences: string[]
  taboos: string[]
  relationshipRules: string
  storyPremise: string
}
```

### 6.2 Message

```ts
type Message = {
  id: string
  role: 'user' | 'heroine' | 'system'
  text: string
  createdAt: string
  source: 'chat' | 'proactive' | 'feed_backflow' | 'choice'
}
```

### 6.3 Memory

```ts
type Memory = {
  id: string
  type: 'fact' | 'preference' | 'promise' | 'interest' | 'relationship_event'
  text: string
  evidenceMessageId: string
  confidence: number
  importance: number
  emotionalValence: 'positive' | 'neutral' | 'negative'
  createdAt: string
  lastUsedAt?: string
}
```

### 6.4 RelationshipState

```ts
type RelationshipState = {
  affection: number
  mood: number
  trust: number
  stage: 'stranger' | 'familiar' | 'warm' | 'close'
  lastContactAt?: string
}
```

### 6.5 HerDayEvent

```ts
type HerDayEvent = {
  id: string
  date: string
  timeRange: string
  type: 'dessert_shop' | 'room' | 'school' | 'street' | 'story'
  summary: string
  relatedMemoryIds: string[]
  mediaAssetIds: string[]
  visibleToUser: boolean
}
```

### 6.6 ProactiveCandidate

```ts
type ProactiveCandidate = {
  id: string
  reason: string
  memoryAnchorId?: string
  herDayEventId?: string
  channel: 'in_app_lockscreen' | 'in_app_bubble' | 'feed'
  score: number
  interruptionRisk: number
  draftText?: string
  createdAt: string
}
```

### 6.7 FeedPost

```ts
type FeedPost = {
  id: string
  text: string
  mediaAssetIds: string[]
  relatedEventId?: string
  relatedMemoryIds: string[]
  likedByUser: boolean
  createdAt: string
}
```

### 6.8 PromptLog

```ts
type PromptLog = {
  id: string
  kind: 'decider' | 'generator' | 'memory_extractor' | 'her_day_planner' | 'proactive_generator'
  input: unknown
  output?: unknown
  error?: string
  model: string
  durationMs: number
  createdAt: string
}
```

## 7. AI 链路

### 7.1 判断器和回复器

关键节点拆两步：

1. `Decider`：判断要不要回复、该用什么关系姿态、使用哪些记忆、是否影响关系。
2. `Generator`：生成角色台词、关系变化建议、Live2D 状态。

普通自由聊天可以走 fast path，但仍然必须经过真实 AI。

### 7.2 记忆抽取

规则：

- 只抽取用户明确表达的稳定事实、偏好、承诺和关系事件。
- 每条记忆必须有 `evidenceMessageId`。
- 低置信度不进入长期记忆。
- 临时闲聊不写长期记忆。

### 7.3 她的一天

输入：

- 人格。
- 关系状态。
- 高置信记忆。
- 当前日期。
- 最近互动。

输出：

- 可触发的 `HerDayEvent`。
- 每个事件必须能追溯到记忆或剧情原因。

### 7.4 主动发言

主动引擎的评分可以本地规则完成：

- 记忆相关度。
- 她的一天相关度。
- 关系推进价值。
- 当前时间是否合适。
- 打扰风险。
- 重复惩罚。

但主动消息文案必须由 AI 生成。

强主动要求：

- 必须有 `memoryAnchorId` 或 `herDayEventId`。
- 必须写入 `PromptLog`。
- 用户能在后台看到 reason。

## 8. UI 页面

### 8.1 App 主界面

第一屏就是产品体验：

- 顶部：角色名、关系阶段、状态。
- 中部：角色房间/立绘/Live2D 区域。
- 下部：聊天消息、选择肢、输入框。
- 右上角：QQ 空间入口。
- 隐藏入口：后台/调试。

不做 landing page。

### 8.2 锁屏模拟

Web MVP 使用产品内锁屏模拟：

- 消息样式接近手机通知。
- 点击进入私聊。
- 后续 Capacitor 再接本地通知。

### 8.3 照片蒙层

要求：

- 进入私聊后自动弹出甜品照片。
- 有保存按钮。
- 点击照片外或再次点击图片后关闭。
- 关闭后继续台词：“看着还不错吧？”

### 8.4 QQ 空间动态

要求：

- 展示甜品店动态。
- 可点赞。
- 点赞后触发二次私聊。
- 私聊回流不是系统提示，而是角色主动发来。

### 8.5 后台

后台只给团队看：

- Persona 编辑。
- Memory 列表。
- Relationship 状态。
- Her Day 事件。
- Proactive Candidate。
- Prompt Log。
- Reset State。

## 9. 测试计划

### 9.1 Unit Tests

- 记忆抽取结果必须带证据消息。
- 主动候选无记忆锚点/她的一天锚点时不能强主动。
- 选择肢正确修改好感、心情、信任。
- 动态点赞触发二次私聊候选。
- AI JSON 输出失败时重试一次并写 Prompt Log。
- StorageAdapter 能保存和读取核心对象。

### 9.2 Integration Tests

用 mocked AI 跑通：

```text
甜品建议
-> 记忆
-> 她的一天
-> 主动消息
-> 选择肢
-> 动态
-> 点赞回流
```

要求：

- 每一步都写真实本地状态。
- 不是只改 UI 文案。
- Prompt Log 有记录。

### 9.3 Manual QA

- 手机视口完整走通核心路线。
- 用真实 DeepSeek smoke test 一次。
- 自由聊天能引用甜品事件和用户选择。
- 后台能解释她为什么主动找用户。
- DeepSeek 失败/超时时不崩溃。
- 仓库搜索不到真实 API Key。
- `npm run test` 通过。
- `npm run build` 通过。

## 10. 开发阶段

### Phase 1：工程骨架与类型

- 新建 `apps/galpet-mvp`。
- 配置 React/Vite/TypeScript/Vitest。
- 定义核心 types。
- 定义接口：`AIClient`、`LocalBrain`、`StorageAdapter`、`PlatformAdapter`、`Live2DController`。
- 写第一组单测。

### Phase 2：本地状态与 LocalBrain

- 实现 IndexedDB/Dexie 存储。
- 实现默认 Persona、RelationshipState。
- 实现 Message/Memory/HerDay/Feed/PromptLog 写入读取。
- 实现 `LocalBrain` 核心编排。

### Phase 3：DeepSeek 接入

- 实现 `DeepSeekClient`。
- 实现 JSON 输出校验。
- 实现超时、重试、错误日志。
- 实现 Decider、Generator、MemoryExtractor、HerDayPlanner、ProactiveGenerator。

### Phase 4：核心路线 UI

- 移动端主界面。
- 锁屏模拟。
- 私聊流程。
- 图片蒙层。
- 选择肢。
- 关系变化。
- QQ 空间动态。
- 点赞回流。
- 自由聊天。

### Phase 5：后台与验证

- Persona 编辑。
- Memory 列表。
- Relationship 状态。
- Her Day 事件。
- Proactive Candidate。
- Prompt Log。
- Reset State。
- 跑通测试和 build。

## 11. 验收标准

必须满足：

- 不是静态点击 demo。
- 运行时真实调用 DeepSeek。
- 用户输入能真实写入记忆。
- 记忆能真实影响她的一天。
- 她的一天能真实触发主动候选。
- 主动文案由 AI 生成人格化台词。
- 选择肢能真实改变关系状态。
- 关系状态能影响后续回复。
- 动态点赞能真实触发私聊回流。
- 后台能查看完整链路。
- 测试和 build 通过。

失败标准：

- 只写死某一条固定路线。
- 只改 UI，不写本地状态。
- AI 调用只用于自由聊天，不参与记忆/主动。
- 主动消息没有 reason 或 anchor。
- 好感/心情变化不影响后续回复。
- API Key 出现在仓库中。

## 12. 重要边界

- 本版是真产品 MVP，不是假 demo。
- 测试可以 mock AI，运行时核心链路不能假 AI。
- Web 阶段锁屏是产品内模拟，不等于最终通知能力。
- 无自建服务端是当前产品原则。
- 开发期本地 proxy 只为解决 CORS，不承担业务脑。
- 所有 GPL/AGPL 项目只做架构参考，不复制代码。
- 热梗/真实互联网热点先不做，避免稀释主闭环。
