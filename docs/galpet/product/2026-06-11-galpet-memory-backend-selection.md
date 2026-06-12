# GalPet 长期记忆后端选型结论：Mem0 / Letta / Graphiti / 自研

日期：2026-06-11

## 0. 本版结论

不要把 Mem0、Letta 或 Graphiti 任何一个直接当成 GalPet 的产品大脑。

GalPet 的核心不是普通聊天记忆，而是“关系连续性”。记忆需要回答的不只是“用户喜欢什么”，还包括：

- 她为什么今天主动找用户。
- 用户哪句话改变了她的一天。
- 某个承诺、争执、和好、纪念日来自哪段证据。
- 过去和现在的偏好是否发生过变化。
- 这条记忆是否会影响好感、信任、心情、剧情变量和主动联系时机。

因此，产品权威层必须继续由我们自己的 typed memory / relationship / proactive runtime 承担。外部记忆框架只作为可插拔基础设施。

推荐路线：

1. 短期继续以自研 `Memory`、`RelationshipState`、`HerDayEvent`、`ProactiveCandidate`、`ProactiveSession` 为 source of truth。
2. Mem0 可作为语义召回和候选记忆抽取层，但不能直接写入最终长期记忆。
3. Letta 暂时作为 stateful agent 参考，不作为当前主运行时。
4. Graphiti 或自研 temporal graph 适合中长期处理关系时间线、承诺、偏好变化和证据链。
5. Memory Lab / Agentic Lab Runtime 继续作为记忆、关系和主动消息链路的审计台。

一句话：

> Mem0 帮我们“想起来”，Graphiti 帮我们“理清关系历史”，Letta 帮我们参考“有状态 agent”设计；但她是谁、她记得什么、她为什么主动联系你，必须由我们的 Agentic Lab Runtime 决定。

## 1. Open LLM Vtuber 为什么没选 Mem0

Open LLM Vtuber 的 Agent 文档里，`Mem0 Agent` 已被标记为 experimental / removed，只保留代码作参考。文档给出的主要原因是：

- Mem0 比 MemGPT/Letta 简单、也更快，但仍会消耗较多 LLM token。
- 旧集成里主要记住用户偏好和想法，不稳定地写入长期记忆。
- 可能生成错误记忆。
- 依赖很强的 function calling，对小模型和本地模型不友好。
- 因此不建议生产使用。

Open LLM Vtuber 后续新增 Letta Agent，原因是 Letta 更像一个有长期状态和自管理记忆的 agent 容器。但它也带来额外运行时、模型配置和集成复杂度；文档还提到 Letta 集成当前不支持发送图片/多模态信息。

这个判断对 Open LLM Vtuber 的实时语音 / Live2D / 本地模型场景是合理的。它要低延迟、低配置门槛、实时响应，因此不能让记忆层过多拖慢每一轮对话。

但 GalPet 的核心不同：我们有大量异步链路。记忆抽取、她的一天、主动消息、动态回流、关系复盘都可以在后台发生，不必全部塞进实时语音 turn latency 里。

参考：

- [Open LLM Vtuber Agent 文档](https://docs.llmvtuber.com/docs/user-guide/backend/agent/)
- [Open LLM Vtuber GitHub](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber)

## 2. 我们和 Open LLM Vtuber 的场景差异

| 维度 | Open LLM Vtuber | GalPet |
| --- | --- | --- |
| 核心心智 | 会说话、会表演的 VTuber / Live2D 角色 | 有自己生活、会主动联系你的 AI 网恋对象 |
| 主要压力 | 实时语音延迟、本地模型兼容、Live2D 表演链路 | 关系连续性、主动联系理由、长期记忆可信度 |
| 记忆用途 | 对话上下文增强 | 关系资产、剧情变量、主动消息依据、她的一天依据 |
| 错误记忆后果 | 回复不准或人设漂移 | 关系破裂感、失忆感、背叛感 |
| 适合策略 | 简单稳定优先 | 可解释、可审计、可迁移、可修正优先 |

所以不能直接照搬它对 Mem0 的否定。更准确的判断是：

> Mem0 不适合直接做我们的权威长期记忆，但适合做召回和候选抽取基础设施。

## 3. 选型对比

| 方案 | 适合做什么 | 不适合做什么 | 对我们的判断 |
| --- | --- | --- | --- |
| 自研 typed memory | 产品权威层、关系状态、证据链、主动消息依据、Memory Lab 审计 | 纯语义搜索能力需要补 | 必须保留为主干 |
| Mem0 | 语义记忆召回、用户偏好/事实候选、快速接入长期记忆能力 | 直接决定关系事实、承诺、剧情变量、主动联系理由 | 可接，但只做候选层/索引层 |
| Letta | 参考 stateful agent、core memory / archival memory、agent 运行时设计 | 直接接管我们的角色大脑、模型链路和产品记忆策略 | 研究参考，不做默认核心依赖 |
| Graphiti | 时间图谱、事实变更、证据来源、关系历史查询 | 轻量 MVP、低工程成本集成 | 中长期适合，用在后台融合阶段 |
| 纯向量库 | 相关内容召回 | 关系语义、时间有效性、证据和冲突处理 | 只能做底层索引，不是记忆系统 |

参考：

- [Mem0 GitHub](https://github.com/mem0ai/mem0)
- [Mem0 Platform Docs](https://docs.mem0.ai/platform/overview)
- [Letta GitHub](https://github.com/letta-ai/letta)
- [Letta Stateful Agents](https://docs.letta.com/guides/core-concepts/stateful-agents)
- [Graphiti GitHub](https://github.com/getzep/graphiti)

## 4. 推荐架构

### 4.1 分层

```mermaid
flowchart TD
  MSG["消息 / 主动会话 / 动态 / 选择肢"] --> EXTRACT["候选记忆抽取"]
  EXTRACT --> REVIEW["Memory Lab 审计与规则门禁"]
  REVIEW --> TRUTH["产品权威记忆层<br/>Typed Memory / Relationship / HerDay / Proactive"]

  TRUTH --> CTX["ContextBuilder<br/>回复与主动消息上下文"]
  MEM0["Mem0 可选语义召回层"] --> CTX
  GRAPH["Graphiti / Temporal Graph<br/>中长期关系时间线"] --> CTX

  TRUTH --> MEM0
  TRUTH --> GRAPH

  CTX --> LLM["LLM 生成回复 / 主动开场 / 选择肢"]
```

### 4.2 权威层必须自研

权威层至少包括：

- `Memory`：偏好、习惯、事实、关系、承诺。
- `RelationshipState`：好感、信任、熟悉度、心情、阶段。
- `HerDayEvent`：她的一天、状态、情绪、联系欲望、打扰风险、媒体意图。
- `ProactiveCandidate`：主动联系候选、理由、冷却、优先级。
- `ProactiveSession`：用户点开后的主动会话、开场、选择肢、关系变化。
- Evidence：证据消息、触发事件、创建时间、最近使用时间、置信度。

原因很简单：这些字段就是“网恋对象感”的底层结构。通用记忆库不知道什么叫“她今天为什么想你”，也不知道一次点赞动态为什么应该二次回流私聊。

### 4.3 Mem0 的正确接法

Mem0 可以做三件事：

1. 把历史消息和关系事件索引起来，提供语义召回。
2. 从对话中生成候选偏好/事实。
3. 帮 ContextBuilder 找到相关记忆，再由我们自己的规则决定是否注入 prompt。

Mem0 不应该做三件事：

1. 不直接改 `RelationshipState`。
2. 不直接生成 `HerDayEvent`。
3. 不直接写入最终长期记忆，必须经过我们的 MemoryExtractor / validator / Memory Lab。

推荐接口：

```ts
interface MemoryProvider {
  extractCandidates(input: MemoryExtractionInput): Promise<MemoryCandidate[]>;
  indexEvent(event: MemoryIndexEvent): Promise<void>;
  retrieve(query: MemoryQuery): Promise<MemoryHit[]>;
  explain(hitId: string): Promise<MemoryEvidence>;
}
```

第一批实现：

- `LocalTypedMemoryProvider`：当前自研 typed memory。
- `Mem0MemoryProvider`：可选召回/候选层。

第二批实现：

- `TemporalGraphMemoryProvider`：Graphiti 或自研关系时间图谱。

### 4.4 Letta 的正确学习方式

Letta 值得学：

- Core Memory / Archival Memory 的分层。
- Agent state 可视化和可编辑。
- 长期运行 agent 的状态管理思路。

但当前不建议接管主链路：

- 它会把 agent identity 和 memory policy 放到外部运行时里。
- 我们正在做 Memory Lab / Agentic Lab Runtime，需要掌握每一次记忆写入和主动联系理由。
- 未来涉及 Live2D、动态、选择肢、主动消息、TTS、图片时，直接让 Letta 做核心会增加适配成本。

## 5. 分阶段落地

### Phase 1：当前 MVP

目标：不引入外部记忆框架，先把关系记忆闭环跑稳。

- 自研 typed memory 继续作为 source of truth。
- Memory Lab 展示记忆、证据、关系变化、主动候选和 prompt log。
- ContextBuilder 用规则、标签、时间和 LLM rerank 做召回。
- 不做云同步，不做向量检索，不做 Graphiti。

验收标准：

- 用户一句话能被抽取为可追溯记忆。
- 这条记忆能进入她的一天。
- 她能基于这条记忆主动找用户。
- Memory Lab 能解释为什么记住、为什么主动。

### Phase 2：后台融合前

目标：接入可替换的 memory provider，不破坏当前产品脑。

- 抽象 `MemoryProvider`。
- 将消息、主动会话、动态、选择肢统一变成 `MemoryIndexEvent`。
- 接一个 `Mem0MemoryProvider` 做语义召回实验。
- Mem0 产出的候选记忆必须带 source、confidence、evidence，再进入我们的 validator。

验收标准：

- 关掉 Mem0，产品核心闭环仍能运行。
- 打开 Mem0，只增强召回，不改变权威状态。
- Memory Lab 能标注某条候选来自 Mem0。

### Phase 3：后台融合阶段

目标：把关系历史、承诺、偏好变化做成可查询的时间图谱。

- 评估 Graphiti 或自研 temporal graph。
- 将 `Memory`、`RelationshipEvent`、`ProactiveSession`、`FeedPost` 写入图谱。
- 支持查询：
  - 用户现在喜欢什么，过去是否变过。
  - 她答应过用户什么。
  - 最近一次争执/和好是什么。
  - 今天主动联系用户能引用哪些真实关系事件。

验收标准：

- 能区分“过去喜欢”和“现在喜欢”。
- 能解释一条主动消息引用了哪段关系历史。
- 用户修正记忆后，后续回复不再引用旧事实。

## 6. 不做什么

当前不要做：

- 不把 Mem0 当生产权威记忆数据库。
- 不为了接 Letta 重写主 agent runtime。
- 不把向量库包装成“长期记忆系统”。
- 不让 LLM 每轮自由决定关系状态。
- 不让没有证据的记忆进入长期关系层。
- 不把主动消息做成单纯 notification scheduler。

尤其要避免：

> 记忆层看起来很智能，但产品层无法解释她为什么这么说。

对 AI 恋人产品来说，不能解释的记忆就是风险资产。

## 7. 当前工程映射

现有代码方向基本正确：

- `LocalBrain`：当前本地产品脑。
- `MemoryExtractor`：候选记忆抽取。
- `RelationshipPolicy`：关系变化约束。
- `HerDayPlanner`：她的一天。
- `ProactiveEngine` / `ProactiveSessionBuilder`：主动消息和点开后的会话。
- `ContextBuilder`：回复和主动消息上下文。
- `memory-lab/labRuntime`：调试、审计和链路观测。

接下来最应该做的是把“记忆后端”变成接口，而不是替换这些产品模块。

## 8. 最终建议

推荐产品架构口径：

> GalPet 的长期记忆采用自研关系记忆作为权威层，Mem0 作为可选语义召回层，Graphiti/时间图谱作为中长期关系历史层，Letta 作为 stateful agent 设计参考。我们不把任何通用记忆框架直接作为 AI 恋人的灵魂。

这条路线比“直接上某个记忆框架”慢一点，但更适合网恋对象产品。因为用户最终在意的不是她背后用了什么 memory library，而是：

- 她是不是真的记得我。
- 她有没有把我说过的话放进她的生活。
- 她主动找我是不是有理由。
- 她有没有在关系里持续成长。
- 我能不能信任她不会乱记、乱忘、乱编。

