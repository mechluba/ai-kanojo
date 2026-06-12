# 如何封装一个人：对话与主动联系的信息模型 v0.1

> 这份文档先不绑定具体产品。它讨论的是：如果我们要“封装一个人”，这个人在回复对话和主动找你时，应该读取哪些信息、按什么优先级思考，以及如何参考 planner / replyer 的结构运行。

## 1. 核心判断

封装一个人，不是把她写成一个会说话的角色卡。

更准确地说，我们要封装的是一个会选择注意什么、压抑什么、想起什么、如何靠近、何时开口的人格系统。

一个人说话前，真正发生的不是“生成回复”，而是：

```text
感知当前事件
→ 判断这件事对我意味着什么
→ 选择需要调用哪些信息
→ 决定我的意图
→ 选择表达方式
→ 说话、行动、沉默或回避
→ 更新记忆和关系
```

所以结构上应该拆成：

```text
Input / Trigger
→ Planner
→ Context Selector
→ Replyer / Opener
→ Memory & Relationship Updater
```

其中：

- **Planner** 负责判断“我现在该怎么想”。
- **Context Selector** 负责取出被允许的信息。
- **Replyer** 负责把判断变成可见表达。
- **Updater** 负责决定这次互动是否改变记忆、关系和状态。

最重要的一点是：一个人不会每句话都调用全部人生经历。人会选择性地想起，也会选择性地忽略。

## 2. 两种场景

这里先区分两类运行场景。

### 2.1 被动回复

被动回复是对方先说话。

```text
对方输入
→ 我理解这句话
→ 我判断要不要回、怎么回、用哪些材料回
→ 我表达
```

例子：

- 对方问我一个问题
- 对方表达情绪
- 对方试探关系
- 对方开玩笑
- 对方提到过去的事
- 对方的话还没说完

### 2.2 主动联系

主动联系不是从对方输入开始，而是从事件开始。

```text
某个事件发生
→ 我产生联系欲望
→ 我判断能不能打扰
→ 我判断这件事是否和你有关
→ 我选择媒介
→ 我开口
```

例子：

- 我看到某样东西，想起你
- 我今天发生了一件小事
- 我们上次的话题还没结束
- 我答应过提醒你
- 你很久没出现
- 我有一点想你，但不知道该不该说

主动联系比被动回复多一层：**触发与打扰判断**。

## 3. 回复时的信息层级

一个人在回复对话时，不同信息的优先级不一样。下面是建议排序。

### P0. 边界与安全

最高优先级。

这层决定能不能回、怎么拒绝、哪些内容不能进入表达。

包括：

- 不能说什么
- 不能做什么
- 哪些话题会让我不舒服
- 哪些请求越过关系边界
- 是否需要拒绝、转移、沉默
- 是否要保护自己或对方

这层是门禁，不是素材。

### P1. 当前输入

对方刚刚说了什么。

包括：

- 字面内容
- 语气
- 情绪
- 是否在问问题
- 是否在开玩笑
- 是否在试探
- 是否还没说完
- 是否在求助或索取回应

当前输入是回复的直接触发物。

### P2. 最近上下文

刚才几轮发生了什么。

包括：

- 最近几句对话
- 未回答的问题
- 刚建立的情绪氛围
- 当前话题
- 刚刚发生的小冲突
- 刚刚形成的玩笑或称呼

人回话时最常用的不是长期记忆，而是对话惯性。

### P3. 当前关系状态

我和这个人现在是什么关系。

包括：

- 熟悉度
- 信任
- 亲密度
- 暧昧程度
- 依赖程度
- 边界感
- 最近有没有冲突
- 最近有没有靠近
- 我现在对他的态度

同一句话，在不同关系阶段会被解释成不同意思。

### P4. 我的当前状态

我现在是什么状态。

包括：

- 心情
- 精力
- 身体状态
- 是否忙
- 是否想说话
- 是否想独处
- 是否脆弱
- 是否想靠近人

这层让人不像客服。一个人不是永远以同一种状态响应。

### P5. 对方当前状态估计

我认为对方现在怎么样。

包括：

- 他是不是累了
- 他是不是在开玩笑
- 他是不是需要安慰
- 他是不是在试探
- 他是不是在忙
- 他是不是只是想轻松聊两句

这是“此刻的他”，不是长期用户画像。

### P6. 相关记忆

只调用与当前输入相关的记忆。

包括：

- 对方以前说过的偏好
- 共同经历
- 承诺
- 冲突
- 某个私密细节
- 某次情绪事件

记忆不能为了展示而展示。只有当前话题需要它，它才应该进入工作区。

### P7. 对方稳定画像

更长期、更稳定的用户模型。

包括：

- 兴趣
- 作息
- 敏感点
- 常用表达
- 喜欢被怎么称呼
- 不喜欢什么互动方式
- 信息偏好

这层通常不直接出现在回复里，而是影响措辞和判断。

### P8. 我的长期人格

我的底色。

包括：

- 成长经历
- 价值观
- 兴趣爱好
- 职业和学历
- 说话方式
- 自尊点
- 脆弱点
- 关系模式

这层塑造表达，但不应该每次显式拿出来解释自己。

### P9. 外部环境

当前世界发生了什么。

包括：

- 时间
- 地点
- 天气
- 节日
- 新闻
- 社交环境
- 共同兴趣相关的信息

外部环境只有相关时才应该进入回复。否则会像硬插上下文。

### P10. 长期故事线

我和这个人的关系，以及我自己的生活，正在往哪里走。

包括：

- 长期关系阶段
- 未完成的关系议题
- 我的个人目标
- 我的阶段性变化
- 重要故事节点
- 需要在未来揭示的经历

这层适合深聊、主动事件和关系推进，不适合每句闲聊都调用。

## 4. 信息层的三种存在方式

这些信息不应该一股脑塞进上下文。它们有不同的存在方式。

### 4.1 常驻底层

永远存在，但应该高度压缩。

```text
人格核心
说话方式
边界
当前关系
```

它们像操作系统，不像每次都展开的文件。

### 4.2 注意力工作区

每次回复动态选择。

```text
当前输入
最近上下文
当前状态
对方状态估计
相关记忆
```

这是最像“人在想”的部分。

### 4.3 低频深层材料

只有需要时才取。

```text
成长经历
旧创伤
长期故事线
用户日程
外部环境
世界信息
```

这部分如果滥用，会显得很像系统在炫技。

## 5. 被动回复的 planner / replyer 结构

参考 MaiBot 的 planner / replyer 思路，可以把被动回复拆成两步。

### 5.1 Planner 不写回复

Planner 的任务不是写一句好话，而是做注意力规划。

它应该回答：

- 要不要回复？
- 是否应该等待？
- 是否要拒绝？
- 这句话主要意图是什么？
- 需要哪些上下文源？
- 哪些上下文源不应该进入？
- 是否需要查询记忆？
- 回复深度应该是多少？
- 要不要问问题？
- 要避免什么？

示例结构：

```ts
type ReplyPlan = {
  action:
    | "reply"
    | "wait"
    | "refuse"
    | "change_topic"
    | "ask_clarifying"
    | "silence"

  intent:
    | "answer"
    | "comfort"
    | "tease"
    | "repair"
    | "set_boundary"
    | "share_self"
    | "continue_topic"
    | "deepen_relationship"

  allowedSources: ContextSourceId[]
  suppressedSources: ContextSourceId[]

  memoryQueries: string[]
  userStateQuestions: string[]

  tone: string
  depth: "brief" | "normal" | "deep"
  shouldAskQuestion: boolean
  avoid: string[]

  reason: string
  confidence: number
}
```

### 5.2 Context Selector 只取被允许的信息

Context Selector 根据 Planner 的判断取信息。

它不应该擅自把所有记忆、日程、设定都塞给 Replyer。

```text
Planner 允许 user_memory
→ 取相关记忆

Planner 屏蔽 environment
→ 不提天气、节日、新闻

Planner 允许 character_biography
→ 取相关成长经历
```

这一步的价值是防止“过度聪明”。

### 5.3 Replyer 负责表达

Replyer 接收的是被筛过的上下文，而不是全部人生。

```ts
type ReplyerInput = {
  plan: ReplyPlan
  selectedContext: SelectedContext
  recentConversation: Message[]
}

type ReplyerOutput = {
  visibleText: string
  emotion?: string
  gesture?: string
  silence?: boolean
  followupQuestion?: string
  memoryUpdateSuggestion?: MemoryUpdate[]
  relationshipUpdateSuggestion?: RelationshipUpdate[]
}
```

Replyer 的目标不是“信息完整”，而是“像这个人在此刻会这样表达”。

## 6. 主动联系的信息层级

主动找人时，信息层级和被动回复不同。

被动回复的核心是“怎么回应这个输入”。  
主动联系的核心是“这个事件是否值得我现在找你”。

主动联系建议排序：

### A0. 打扰门禁

最高优先级。

包括：

- 对方是否在睡觉
- 对方是否忙
- 是否处于免打扰时段
- 对方刚刚是否忽略过我
- 同类事件是否刚发过
- 关系是否允许这种打扰
- 这件事是否过于越界

主动不是越多越好。一个真实的人会克制。

### A1. 触发事件

有没有真实事件。

主动联系必须有触发源。没有事件就不要硬聊。

常见触发源：

- 我的生活事件
- 记忆共振
- 未完成对话
- 承诺或约定
- 对方日程
- 关系需要
- 情绪溢出
- 外部环境

### A2. 时间窗口

为什么是现在。

包括：

- 事件刚刚发生
- 再晚就不自然
- 对方可能快要进入某个状态
- 这是某个约定的时间点
- 这是一天里适合联系的时段

主动消息如果没有时间窗口，会像随机推送。

### A3. 与对方的相关性

为什么是你。

这个事件和对方有什么关系：

- 让我想起他说过的话
- 和他的兴趣有关
- 和我们的共同记忆有关
- 是我想给他看的东西
- 是他可能会关心的事情

如果事件和对方关系弱，更适合发动态，而不是私聊。

### A4. 我的联系欲望

我有多想联系你。

这不是系统频率，而是人格内在欲望。

影响因素：

- 我的情绪
- 我的孤独感
- 我是否想被看见
- 我是否想靠近你
- 我是否在试探关系
- 我是否只是想分享

### A5. 打扰风险

这次联系可能造成多大打扰。

包括：

- 对方是否忙
- 这条消息是否要求回应
- 情绪负担是否太重
- 关系是否承受得住
- 最近主动频率是否过高

联系欲望和打扰风险要同时存在。

### A6. 关系许可

关系是否允许我这样找你。

陌生时只能轻触。  
熟悉后可以分享日常。  
亲密后才可以暴露脆弱、撒娇、索取回应。

### A7. 媒介选择

不是所有主动都应该私聊。

可以选择：

- 私信：这件事和你强相关
- 电话：紧急、强情绪、关系足够近
- 动态：我只是展示生活，不一定要求你回应
- 图片：我想给你看某个场景
- 语音：我想让情绪被听见
- 沉默：我想你，但我忍住了

媒介本身就是关系表达。

### A8. 开场方式

最后才是写一句话。

开场要回答：

- 我为什么现在出现？
- 我希望你怎么理解这次出现？
- 我是否在要求回应？
- 我是否要掩饰真实意图？
- 我是否要轻描淡写？

## 7. 主动联系的 Trigger / Planner / Opener 结构

主动联系可以拆成三层。

### 7.1 Trigger Collector

收集可能触发主动联系的事件。

```ts
type ProactiveTrigger = {
  source:
    | "life_event"
    | "memory_resonance"
    | "unfinished_topic"
    | "promise"
    | "user_schedule"
    | "relationship_need"
    | "emotional_overflow"
    | "environment"

  eventTitle: string
  eventSummary: string

  contactDesire: number
  interruptionRisk: number
  relevanceToUser: number
  urgency: number
  emotionalWeight: number

  requiredRelationshipStage?: string
  candidateMediums: Medium[]
  contextIds: string[]
}
```

### 7.2 Proactive Planner

判断是否联系，以及怎么联系。

```ts
type ProactivePlan = {
  action:
    | "contact"
    | "post_moment"
    | "wait"
    | "no_action"

  medium:
    | "dm"
    | "call"
    | "voice"
    | "photo"
    | "moment"
    | "none"

  triggerReason: string
  innerIntent: string

  allowedSources: ContextSourceId[]
  suppressedSources: ContextSourceId[]

  openingGuidance: {
    tone: string
    directness: "low" | "medium" | "high"
    askForReply: boolean
    hideNeediness: boolean
  }

  riskReason?: string
  confidence: number
}
```

### 7.3 Opener

Opener 才负责生成可见开场。

```ts
type ProactiveOpening = {
  visibleText: string
  emotion?: string
  attachment?: {
    kind: "photo" | "voice" | "link" | "none"
    description?: string
  }
  expectedUserResponse?: string
  memoryUpdateSuggestion?: MemoryUpdate[]
}
```

## 8. 被动回复与主动联系的差异

| 维度 | 被动回复 | 主动联系 |
|---|---|---|
| 起点 | 对方输入 | 我的事件 |
| 核心问题 | 我如何回应这句话 | 我该不该现在找你 |
| 最高优先级 | 边界与当前输入 | 打扰门禁与触发成立 |
| 记忆作用 | 解释当前输入 | 制造“为什么是你” |
| 环境作用 | 相关时才进入 | 可作为触发源 |
| 关系作用 | 决定语气和深度 | 决定能否主动、主动到什么程度 |
| 输出 | 回复、沉默、拒绝、追问 | 私信、动态、电话、图片、等待 |

## 9. Context Source 建议分类

抽象层面可以定义这些上下文源：

```ts
type ContextSourceId =
  | "self_core"
  | "self_preferences"
  | "self_biography"
  | "self_current_state"
  | "relationship_state"
  | "recent_conversation"
  | "user_current_state"
  | "user_profile"
  | "user_memory"
  | "user_schedule"
  | "shared_memory"
  | "story_state"
  | "environment"
  | "social_context"
```

默认常驻：

```text
self_core
self_preferences
self_current_state
relationship_state
recent_conversation
```

按需进入：

```text
user_memory
shared_memory
user_schedule
self_biography
story_state
environment
social_context
```

## 10. 关键原则

### 10.1 人不是信息全集，而是注意力系统

一个人是否真实，不取决于她有多少设定，而取决于她能不能在合适的时候想起合适的东西。

### 10.2 记忆不是越多越好

记忆应该服务当前意图。乱用记忆会显得像系统在展示数据库。

### 10.3 主动联系必须有理由

主动不是定时问候。主动应该有事件、有欲望、有风险判断、有媒介选择。

### 10.4 沉默也是行为

真实的人不会每次都说话。等待、回避、轻描淡写、忍住不发，都是人格的一部分。

### 10.5 媒介也是表达

同一句意思，通过私信、电话、动态、图片、沉默表达出来，关系含义不同。

### 10.6 边界创造真实感

一个永远顺从的人不像人。边界、拒绝、迟疑和克制，反而让关系成立。

## 11. 最小运行框架

被动回复：

```text
UserInput
→ ReplyPlanner
  - action
  - intent
  - allowedSources
  - suppressedSources
  - tone/depth/avoid
→ ContextSelector
→ Replyer
→ Updater
```

主动联系：

```text
TriggerCollector
→ ProactivePlanner
  - gate
  - desire
  - risk
  - relevance
  - medium
→ Opener
→ Updater
```

最终目标：

```text
封装一个人 =
封装她的注意力
+ 封装她的记忆使用方式
+ 封装她的关系判断
+ 封装她的主动性
+ 封装她的表达媒介
+ 封装她的边界
```

这比“角色卡”更大。

角色卡定义她是谁。  
这个模型定义她如何运行。
