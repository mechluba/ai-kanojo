# ChatGPT Dreaming 记忆系统调研报告

日期：2026-06-12  
项目语境：AiNakojo / GalPet  
结论版本：v0.1

## 0. 摘要

OpenAI 在 2026-06-04 发布的 ChatGPT `Dreaming` 不是“生成梦境”，而是一套后台记忆综合架构：系统在对话之外整理历史聊天、保存记忆、文件与连接应用中的可用上下文，把它们综合成更当前、更相关、更可控的用户记忆状态。它解决的是旧版 `saved memories` 的三个问题：只靠显式“记住”、容易过期、在大规模用户和多年时间线上成本过高。

公开资料能确认的机制是：

1. 旧版记忆从 2024-04 的 `saved memories` 开始，主要像可编辑便签。
2. 2025-04 ChatGPT 引入第一版 `dreaming`，开始在保存记忆之外引用历史聊天。
3. 2026-06 发布的 `Dreaming V3` 把后台记忆综合变成更核心的架构，目标是 freshness、continuity、relevance。
4. 用户能通过 `memory summary`、`memory sources`、设置、临时聊天、删除源聊天/文件/连接应用来审查和控制记忆。
5. OpenAI 没公开内部代码、prompt 或完整算法；所以“具体怎么做”只能分成“官方确认”和“产品/工程层面的合理推断”。

对 GalPet 的直接参考价值很高。它验证了我们当前路线是对的：长期记忆不应只是向量检索或聊天摘要，而应该是一个后台综合系统，能自动更新、能处理时间变化、能给出来源、能被用户纠正。GalPet 可以做一个本地优先的 `DreamConsolidator`：在空闲、跨天、会话结束后整理用户话语、关系事件、她的一天、主动会话和动态互动，产出候选记忆、过期/冲突标记、用户画像补丁、日程状态变化和下一次主动联系素材，但最终写入仍由我们的 typed memory / relationship / proactive runtime 审核。

一句话：

> ChatGPT Dreaming 的本质不是“让模型记性更好”，而是把记忆从同步对话里的便签，升级成异步、可审计、可纠错、带时间感的用户状态综合系统。

## 1. 公开事实

OpenAI 官方发布页说明，ChatGPT 记忆系统的演进大致是：

- 2024-04：推出 `saved memories`，用户可以让 ChatGPT 记住信息，并在未来聊天中带入。
- 2025-04：在保存记忆之外，开始让 ChatGPT 引用历史聊天上下文；OpenAI 称这引入了第一版 `dreaming`。
- 2026-06-04：发布更强、更省算力的 dreaming-based memory architecture，也就是官方文中的 `2026: Dreaming V3`。

OpenAI 对 dreaming 的公开描述是：后台进程参考多轮、多次历史聊天，自动整理和综合 ChatGPT 的记忆状态，让未来对话使用更新、更相关的上下文，而不是只依赖用户明确说“记住这个”。发布同时说明，这一版让 Free 用户版本成为可服务的规模化产品，近期改进把服务 dreaming 的算力需求降低了约 5 倍，并会提升 Plus/Pro 的记忆容量。

功能与控制面方面，OpenAI Help Center 在 2026-06-10 前后更新的 Memory FAQ 说明：

- 记忆可来自聊天、文件、连接应用等有用上下文。
- `memory summary` 会自动更新，但它不是完整记忆清单，只是高层摘要。
- 用户可以修改 summary、对具体内容说“不要再提”、关闭记忆、使用 Temporary Chat，或删除源聊天/文件/连接应用来彻底移除某些信息。
- `memory sources` 会展示某次个性化回复使用了哪些来源，例如 past chats、saved memories、custom instructions、文件、Gmail 等，但也不保证列出所有影响因素。
- ChatGPT 不会每次都搜索历史；它会在判断个性化有帮助时再使用相关上下文。

所以，“Dreaming 生成用户记忆”更准确的说法是：

> ChatGPT 在后台把历史上下文综合为一个持续更新的 memory state；在生成回复时，再按相关性和产品策略选择其中一部分作为个性化上下文。

## 2. 它大概怎么做

以下是结合官方描述与现有 agent memory 工程范式的推断。OpenAI 没公布内部实现，所以不要把它理解成官方架构图。

```mermaid
flowchart TD
  A["历史聊天 / 保存记忆 / 文件 / Gmail / 自定义指令"] --> B["后台 Dreaming 作业"]
  B --> C["抽取候选事实、偏好、约束、项目、时间事件"]
  C --> D["合并、去重、冲突处理、时间更新"]
  D --> E["Memory State"]
  E --> F["Memory Summary<br/>用户可审查和纠正"]
  E --> G["Runtime Retrieval<br/>按当前问题选择相关上下文"]
  G --> H["回复生成"]
  G --> I["Memory Sources<br/>展示部分来源和可控操作"]
```

### 2.1 输入层

Dreaming 不再只看“用户明确保存的记忆”，而是综合多类来源：

- 显式保存记忆：用户直接要求记住的事实、偏好、约束。
- 历史聊天：用户没有显式要求记住，但反复出现或对未来有用的信息。
- 文件库：Plus/Pro 在支持地区可用。
- 连接应用：例如 Gmail，能提供旅行、项目邮件、日程上下文。
- Custom Instructions：仍然用于明确的长期偏好和回答方式。

### 2.2 后台综合层

Dreaming 这个名字最像“睡眠整理记忆”：不等用户发下一条消息时才临时搜索全历史，而是在后台把长期上下文预处理成更可用的表达。

工程上可能包含几类任务：

- **抽取**：从聊天和文件中提取稳定事实、偏好、项目、约束、近期目标、时间事件。
- **综合**：把多条证据合并成一个更干净的记忆表述。
- **更新**：把“我要去新加坡”改成“我去过新加坡”，或把“正在训练马拉松”和“脚踝受伤”这类上下文重新排序。
- **降权/隐藏**：不再重要或不适合展示的内容可能仍在系统可用范围内，但不进入 summary。
- **容量管理**：保留更重要、更常被使用、更近期的记忆，避免旧版 saved memories 的容量和过期问题。

这和 Letta 的 `sleep-time compute` 很接近：模型在空闲时处理已有上下文，预先形成更适合未来查询的表示，而不是把所有推理成本留到用户提问时。

### 2.3 运行时选择层

Dreaming 不是把所有记忆塞进每次 prompt。OpenAI FAQ 明确说 ChatGPT 会在它认为个性化有帮助时才查找相关上下文。也就是说运行时仍需要一个 admission gate：

- 当前问题是否需要个性化？
- 哪些记忆与当前任务相关？
- 哪些记忆虽然相似但不该注入？
- 这个记忆是否过期、冲突、敏感或跨域泄漏？
- 用户是否说过不要再提？

这一点很重要。2026-06 的一篇 memory security 论文也指出，长期记忆不是简单工具层，而会成为影响 agent 行为的控制通道；单纯按语义相似度召回可能带来跨域泄漏、过度迎合、工具调用偏移和 memory-induced jailbreak。

### 2.4 可控性和审计层

OpenAI 这次最值得产品学习的不是“后台会整理”，而是它把记忆控制面前置出来：

- `Memory Summary`：用户看到系统认为“它知道我什么”。
- `Memory Sources`：某次个性化回复用了哪些记忆/历史/文件。
- 局部纠错：用户能改 summary、标记不要再提。
- 删除路径：真正删除需要清理每个来源，包括聊天、文件、连接应用等。
- Temporary Chat：会话不读、不写个性化记忆。

这说明未来记忆系统的产品标准会从“能记住”升级为“能解释为什么记住、为什么这次想起、怎么纠正”。

## 3. 和其他记忆实现方式的关系

### 3.1 显式保存记忆

这是旧版 saved memories 的路线。优点是用户控制明确，缺点是自然聊天里很多重要信息不会被保存，且容易过期。

适合 GalPet 的用法：保留“用户钉住的记忆”，例如称呼、雷区、纪念日、明确承诺。它应该高于自动推断记忆。

### 3.2 会话摘要 + 向量召回

最常见的工程方案是：把历史对话切块、摘要、embedding，然后按当前问题召回。它便宜、易做，但缺点也明显：

- 不理解关系事件的时间有效性。
- 容易把“相似”误当“应该使用”。
- 证据链和用户纠错成本高。
- 很难解释“为什么她今天主动找我”。

适合 GalPet 的用法：只能做候选召回层，不应做权威记忆。

### 3.3 结构化 typed memory

把记忆写成有类型、有证据、有置信度的记录，例如：

- `preference`
- `habit`
- `fact`
- `relationship`
- `promise`
- `schedule`
- `sensitivity`

这是 GalPet 当前正在走的路线，也是最适合 AI 恋人/陪伴产品的基础。因为关系记忆必须回答“证据在哪、现在是否还有效、是否影响关系状态、是否能用于主动联系”。

### 3.4 时间图谱 / Temporal Knowledge Graph

Graphiti / Zep 的代表思路是把记忆做成时间感很强的图：

- Entity：人、物、项目、地点、概念。
- Relationship：关系边，并带时间有效窗口。
- Episode：原始证据流，作为可追溯来源。
- Ontology：可自定义实体和关系类型。

这很适合 GalPet 的中长期问题：承诺、争执、和好、偏好变化、纪念日、阶段变化，以及“她今天想起你的哪一段历史”。

### 3.5 Stateful agent / 自编辑记忆

MemGPT / Letta 的核心是把 LLM 看成一个有内存层级的系统：上下文窗口像 RAM，外部存储像硬盘，agent 可以用工具把信息移入/移出工作上下文。Letta 后续还提出 sleep-time compute 和 context repositories，允许 agent 在空闲时重写自己的 memory state，甚至用 git 版本化上下文。

适合 GalPet 的用法：学习它的“状态可编辑、记忆分层、后台整理”思想，但不建议让 Letta 接管主运行时。GalPet 的角色身份、关系变量、主动联系理由和用户可控性，必须留在我们自己的产品脑里。

### 3.6 Procedural memory

LangMem 把记忆分为语义、情节和程序性记忆。程序性记忆不是“用户喜欢什么”，而是“agent 应该怎样做事”：系统指令、行为偏好、从反馈中优化过的 prompt。

适合 GalPet 的用法：让她逐步学会“这个用户喜欢短句/不喜欢太客服/不想每次被安慰”等表达方式。但这类记忆风险更高，因为它会改变角色行为策略，必须可审计、可回滚。

### 3.7 Event-sourced memory / Memory-as-Governance

PROJECTMEM 是一个偏 coding agent 的新项目，但它对 GalPet 有启发：记忆不是只供 agent 查询，还可以在行动前拦截错误行为。例如它用 append-only typed event log 记录失败尝试、修复、决策，再生成摘要，并在 agent 重复错误操作前给出 deterministic warning。

这对 GalPet 的对应物是：

- 不要让她重复提用户明确讨厌的话题。
- 不要让她在关系阶段不足时发过亲密的主动消息。
- 不要让已删除/已过期记忆继续进入主动联系。
- 不要让“曾经计划”被误当成“现在正在发生”。

这就是关系产品里的 memory-as-governance。

## 4. 开源项目对比

| 项目 | 核心做法 | 适合借鉴 | 对 GalPet 的风险 |
| --- | --- | --- | --- |
| [Mem0](https://github.com/mem0ai/mem0) | 从对话中动态抽取、合并、检索长期记忆；支持多层 memory；有托管服务和开源库 | 快速做语义召回、候选记忆抽取、用户偏好记忆 | 不应直接写入关系权威层；语义相似不等于关系上应该使用 |
| [OpenMemory MCP](https://mem0.ai/blog/introducing-openmemory-mcp) | 基于 Mem0 的本地 MCP 记忆服务，可跨 Cursor、Claude Desktop、Windsurf 等工具共享记忆 | 本地优先、跨客户端记忆、可视化控制台 | 仍偏通用记忆层；不理解 GalPet 的关系/剧情语义 |
| [Letta / MemGPT](https://github.com/letta-ai/letta) | Stateful agent、虚拟上下文管理、core/archival memory、agent 自编辑记忆 | 长期运行 agent 的状态模型、后台整理、记忆可视化 | 接管主运行时会稀释我们对角色人格和关系逻辑的控制 |
| [Graphiti](https://github.com/getzep/graphiti) | Zep 的开源 temporal context graph engine，事实边带时间有效性，episode 作为来源 | 承诺、偏好变化、关系事件、证据链、时间线查询 | MVP 集成成本高；需要我们定义关系 ontology |
| [LangMem](https://github.com/langchain-ai/langmem) | 抽取对话信息、优化 prompt、维护语义/情节/程序性长期记忆；和 LangGraph 集成 | 程序性记忆、行为策略优化、记忆类型划分 | 生态偏 Python/LangGraph；程序性记忆需要严格审计 |
| [Cognee](https://github.com/topoteretes/cognee) | 开源 AI memory platform，自建知识图谱，结合向量、图推理和 ontology | 文档/知识/外部资料变成可查图谱 | 更像知识管理，不是关系连续性系统 |
| [PROJECTMEM](https://arxiv.org/abs/2606.12329) | local-first、append-only event log、deterministic projection、MCP、pre-action gate | 记忆作为行动前治理层；本地、可审计、可版本化 | 领域是 coding agent，需要改造成关系事件模型 |

## 5. 对 GalPet 的参考价值

GalPet 当前定义是“一个会记住你、会过自己的一天、会带着理由主动来找你的 Galgame 女主”。这和 ChatGPT Dreaming 的方向高度相关，但目标更细：ChatGPT 追求通用个性化，GalPet 追求关系连续性和主动联系的可信理由。

项目里现有结构已经接近正确底座：

- `MemoryExtractor` 已经从回复或结构化抽取中生成 evidence-backed memory。
- `Memory` 已有 `kind`、`summary`、`evidenceMessageIds`、`confidence`、`lastUsedAt`、`createdAt`。
- `ContextBuilder` 已经分层注入 persona、relationship、memory、user profile、schedule、story arcs、environment、heroine life state、day events、recent messages。
- `HerDayPlanner`、`ProactiveEngine`、`ProactiveSessionBuilder` 已经把记忆和她的一天接到主动链路。
- Memory Lab / observability 计划已经强调运行日志、工具调用、状态变化、prompt payload 和 suppressed fallback。
- 2026-06-11 的长期记忆后端选型结论已经明确：自研 typed memory / relationship / proactive runtime 是 source of truth，Mem0/Letta/Graphiti 只能做基础设施或参考。

Dreaming 给我们的新增判断是：下一步不该急着接一个外部记忆库，而应该先做“异步记忆综合层”。

## 6. 建议架构：GalPet Dreaming

```mermaid
flowchart TD
  RAW["Raw Evidence<br/>Message / ProactiveSession / Feed / Choice / PromptLog"] --> LOG["Append-only Interaction Event Log"]
  LOG --> DREAM["DreamConsolidator<br/>idle / nightly / after session"]
  DREAM --> CAND["Memory & State Candidates"]
  CAND --> GATE["Memory Admission Gate<br/>grounding / sensitivity / time / relationship"]
  GATE --> TRUTH["Typed Product Memory<br/>Memory / UserProfile / Schedule / Relationship / HerDay"]
  TRUTH --> SUMMARY["Memory Summary UI"]
  TRUTH --> CTX["ContextBuilder Runtime Selection"]
  CTX --> REPLY["Reply / Proactive / Feed / TTS"]
  REPLY --> RAW
```

### 6.1 DreamConsolidator

新增一个后台服务，触发时机：

- 用户结束一轮对话后。
- App 跨天启动时。
- 长时间未打开后。
- 主动会话结束后。
- Memory Lab 手动触发。

输入：

- 新增消息与回复。
- 现有 `Memory[]`。
- `RelationshipSignal[]` 和 `RelationshipState`。
- `HerDayEvent[]`。
- `ProactiveCandidate` / `ProactiveSession`。
- `FeedPost` 与点赞回流。
- `PromptLog` / `RunSnapshot`。

输出不要直接写库，而是候选补丁：

```ts
type DreamRunOutput = {
  memoryPatches: MemoryPatch[]
  profilePatches: UserProfilePatch[]
  schedulePatches: UserSchedulePatch[]
  relationshipSignals: RelationshipSignal[]
  herDayRefreshHints: HerDayRefreshHint[]
  staleMemoryFlags: StaleMemoryFlag[]
  conflictFlags: MemoryConflictFlag[]
  dontMentionCandidates: DontMentionCandidate[]
  summaryPatch: MemorySummaryPatch
}
```

这些候选必须经过本地规则门禁和 Memory Lab 审计，才能进入权威层。

### 6.2 记忆字段升级

建议给 `Memory` 增加时间和状态字段：

```ts
type MemoryStatus = 'active' | 'background' | 'stale' | 'superseded' | 'deleted'

type Memory = {
  id: string
  kind: MemoryKind
  summary: string
  evidenceMessageIds: string[]
  confidence: number
  createdAt: IsoDateTime
  updatedAt?: IsoDateTime
  lastUsedAt?: IsoDateTime
  validFrom?: IsoDateTime
  validTo?: IsoDateTime
  status?: MemoryStatus
  supersedesMemoryIds?: string[]
  contradictedByMemoryIds?: string[]
  sensitivity?: 'normal' | 'private' | 'sensitive'
  userPinned?: boolean
  dontMention?: boolean
}
```

这能解决 Dreaming 官方重点强调的“staying current over time”。例如：

- “用户明天面试”过期后变成“用户在 2026-06-13 有过一次面试”。
- “用户去新加坡旅行中”过期后变成“用户 2026 年 7 月去过新加坡”。
- “用户最近很晚睡”如果长期未出现，可以从 `active` 降为 `background`。
- “不要再提 Stan”不是删除事实，而是设置 `dontMention`。

### 6.3 Memory Summary

GalPet 应该有一个用户可见的“她记得什么”页面，但不要只是列 `Memory[]`。建议分四块：

- 她确定知道的：高置信、可用于主动联系的记忆。
- 她隐约记得的：低置信或后台记忆，只轻微影响措辞。
- 她不会主动提的：用户标记 `dontMention` 的内容。
- 已过期/已更正：保留审计但不进入上下文。

每一条都显示：

- 摘要。
- 来源消息/事件。
- 最后使用时间。
- 为什么被用于某次回复或主动消息。
- 删除、修正、不要再提、置顶。

### 6.4 Memory Sources

ContextBuilder 当前已经有 `ContextLayerTrace`，这是很好的基础。下一步应该把它从 Debug 能力变成产品可解释能力：

- 某条回复用了哪些记忆。
- 某个主动候选为什么被触发。
- 哪条记忆被 planner 允许/拒绝注入 prompt。
- 用户删除记忆后，哪些 day event / proactive session / message references 被清理。

这对应 OpenAI 的 `Memory Sources`。

### 6.5 运行时门禁

不要把 dream summary 全量塞进 prompt。建议 ContextBuilder 前增加 `MemoryAdmissionGate`：

```ts
type MemoryAdmissionDecision = {
  memoryId: string
  action: 'include' | 'exclude' | 'background_only'
  reason:
    | 'directly_relevant'
    | 'relationship_stage_blocked'
    | 'stale'
    | 'dont_mention'
    | 'sensitive_without_user_intent'
    | 'insufficient_evidence'
    | 'conflicts_with_newer_memory'
}
```

这比单纯相似度召回更像 Dreaming 的真实产品价值：不是“想起来”，而是“知道此刻该不该想起来”。

## 7. 分阶段落地建议

### Phase 0：不接外部库，做本地 Dream Run

目标：先把 Dreaming 的产品形态跑起来。

- 新建 `DreamConsolidator`。
- 输入现有消息、记忆、她的一天、主动会话和 feed。
- 输出候选补丁，不直接写权威状态。
- Memory Lab 展示 dream run：输入证据、候选、门禁结果、最终写入。
- 增加 stale/conflict/dontMention 处理。

验收：

- 一条带时间的记忆会在过期后自动降权或改写。
- 用户纠正记忆后，后续回复和主动消息不再引用旧事实。
- 每条新增/更新记忆都有来源和 run id。

### Phase 1：Memory Summary + Sources

目标：让用户看得见、改得动。

- 产品页加入 Memory Summary。
- 每条消息或主动候选显示“她想起了什么”。
- 支持删除、修正、不要再提、置顶。
- 删除时同步清理 `relatedMemoryIds`、`HerDayEvent.memoryAnchors`、`ProactiveSession` 副本。

验收：

- 用户能从一条主动消息追溯到来源记忆和原始消息。
- 用户点“不要再提”后，记忆仍可存在，但不会主动提。

### Phase 2：Temporal Graph 实验

目标：处理关系时间线。

- 先自研轻量 temporal graph，或实验 Graphiti。
- 把 `Memory`、`RelationshipSignal`、`HerDayEvent`、`ProactiveSession`、`FeedPost` 写成 episode。
- 支持查询承诺、偏好变化、最近冲突、和好节点。

验收：

- 能回答“用户现在喜欢什么，过去是否变过”。
- 能解释“今天主动联系引用了哪段关系历史”。

### Phase 3：Mem0 / OpenMemory / LangMem 作为可插拔层

目标：增强召回，而不是替代产品脑。

- `MemoryProvider` 接口保留。
- Mem0 做语义候选召回。
- OpenMemory MCP 可作为本地跨工具记忆实验。
- LangMem 可参考程序性记忆，但先只做离线实验，不自动改角色 prompt。

验收：

- 关闭外部 provider，GalPet 核心闭环仍完整。
- 打开 provider，只增强召回，不改变权威关系状态。
- Memory Lab 能标注候选来自哪个 provider。

## 8. 关键风险

### 8.1 记忆越多，不一定越亲密

AI 恋人产品很容易过度展示记忆，让用户觉得被监视。OpenAI 也把“不要再提”和 Temporary Chat 放在控制面里。GalPet 应该把记忆分为：

- 可主动提。
- 只影响措辞。
- 仅用于避免踩雷。
- 完全不使用。

### 8.2 错误记忆比失忆更伤关系

普通助手记错偏好只是答错；GalPet 记错承诺、关系事件或敏感点，会直接破坏角色可信度。所有关系型记忆必须有证据、有置信度、有纠错入口。

### 8.3 语义相似不是注入许可

类似“用户曾经提过前任”和“现在该不该提前任”不是一个问题。记忆召回必须经过任务、关系阶段、敏感度和用户意图门禁。

### 8.4 后台 dream 不能偷偷改人格

Procedural memory 很诱人，但它会改变角色行为方式。GalPet 可以让后台提出“用户更喜欢短句、少解释”的候选，但不能让 LLM 自由重写角色圣经。

### 8.5 删除不是只删一行

OpenAI FAQ 强调，彻底删除需要清理所有来源。GalPet 也一样：删除一条记忆时，需要清理消息关联、她的一天锚点、主动会话副本、动态回流、图谱边和 summary。

## 9. 最终建议

短期不要把“ChatGPT Dreaming”理解成要接 Mem0、Letta 或 Graphiti。它最重要的启发是架构形态：

1. 对话中快速响应，记忆整理异步发生。
2. 原始证据永远保留，权威记忆是被审核后的投影。
3. 记忆有时间状态，会自动过期、降权、更新和冲突处理。
4. 运行时只注入当下该用的记忆。
5. 用户能看到、纠正、删除和阻止提及。

GalPet 应该做的是本地优先的 `GalPet Dreaming`：

> 她在后台整理你们的相处，把“你说过的话”变成“她今天如何想起你、为什么靠近你、哪些事不该再提”的可审计关系状态。

这条路线比直接接一个通用记忆框架慢，但更适合 AiNakojo 的核心目标：不是做一个记性更好的 chatbot，而是做一个关系连续、主动可信、可被用户信任的角色生命系统。

## 10. 参考资料

- OpenAI, [Dreaming: Better memory for a more helpful ChatGPT](https://openai.com/index/chatgpt-memory-dreaming/), 2026-06-04.
- OpenAI Help Center, [Memory FAQ](https://help.openai.com/en/articles/8590148-memory-faq), updated 2026-06.
- OpenAI Help Center, [ChatGPT Release Notes](https://help.openai.com/en/articles/6825453-chatgpt-release-notes), 2026-06-04 memory update.
- OpenAI, [Memory and new controls for ChatGPT](https://openai.com/index/memory-and-new-controls-for-chatgpt/), 2024-02-13, later updated.
- Packer et al., [MemGPT: Towards LLMs as Operating Systems](https://arxiv.org/abs/2310.08560), arXiv 2023.
- Letta, [Sleep-time Compute](https://www.letta.com/blog/sleep-time-compute/), 2025.
- Lin et al., [Sleep-time Compute: Beyond Inference Scaling at Test-time](https://arxiv.org/html/2504.13171v1), arXiv 2025.
- Letta, [Introducing Context Repositories: Git-based Memory for Coding Agents](https://www.letta.com/blog/context-repositories/), 2026.
- Mem0, [GitHub: mem0ai/mem0](https://github.com/mem0ai/mem0).
- Chhikara et al., [Mem0: Building Production-Ready AI Agents with Scalable Long-Term Memory](https://arxiv.org/abs/2504.19413), arXiv 2025.
- Mem0, [Introducing OpenMemory MCP](https://mem0.ai/blog/introducing-openmemory-mcp), 2025.
- Zep, [GitHub: getzep/graphiti](https://github.com/getzep/graphiti).
- LangChain, [LangMem SDK for agent long-term memory](https://www.langchain.com/blog/langmem-sdk-launch), 2025.
- LangChain, [LangMem long-term memory concepts](https://langchain-ai.github.io/langmem/concepts/conceptual_guide/).
- Cognee, [GitHub: topoteretes/cognee](https://github.com/topoteretes/cognee).
- Dash et al., [The Algorithmic Self-Portrait: Deconstructing Memory in ChatGPT](https://arxiv.org/abs/2602.01450), arXiv 2026.
- Zhang et al., [Beyond Similarity: Trustworthy Memory Search for Personal AI Agents](https://arxiv.org/abs/2606.06054), arXiv 2026.
- Malo and Qiu, [PROJECTMEM: A Local-First, Event-Sourced Memory and Judgment Layer for AI Coding Agents](https://arxiv.org/abs/2606.12329), arXiv 2026.
