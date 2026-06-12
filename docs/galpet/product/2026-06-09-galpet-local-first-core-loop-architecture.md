# GalPet Local-first 核心闭环架构与产品化升级

日期：2026-06-09

这份文档用于替换/修正此前偏“服务端 + 小组件 + 摄像头”的架构草案，聚焦当前要验证的第一性问题：

> 她不是一个等用户输入的 AI 聊天框，而是一个会记住你、会过自己的一天、会带着理由主动来找你的 Galgame 女主。

当前版本先只做移动端 App。暂时不做桌面端、不做读屏、不做摄像头、不做电话、不做手机桌面小组件。App 内需要真实接入 AI，对话、判断、记忆抽取、主动发言文案都不做假；但业务脑尽量 local-first，不先做自建服务端。

## 1. 核心结论

### 1.1 我们不是做“纯离线”

这里的“纯本地”不等于模型也离线跑。更准确的产品架构是：

> Local-first DeepSeek Client：本地保存她的灵魂，云端模型只负责帮她想这一句话怎么说。

本地保存：

- 人格设定。
- 对话历史。
- 用户记忆。
- 关系状态。
- 好感/心情/信任。
- 她的一天。
- 动态/照片/剧情状态。
- Prompt 调试日志。

线上调用：

- DeepSeek 聊天生成。
- 必要时的判断器。
- 必要时的记忆抽取。
- 未来可选的 embedding/vector 模型。
- 未来可选的联网搜索。

不先做自建服务端的好处是：Demo 速度快，工程重量低，用户心智更干净，也更符合“她住在你手机里”的感觉。

### 1.2 纯本地会带来换机失忆

会。这是纯本地最大的问题。

如果所有记忆只存在旧手机本地数据库里，用户换手机、卸载 App、跨 iPad/Android/iOS 使用时，她就会“失忆”。对普通工具 App 来说这是数据丢失；对这个产品来说，这是关系死亡。

所以 V1 可以无服务端，但不能没有“记忆迁移”设计。至少要从第一版数据结构开始，把记忆当成可导出、可导入、可加密的资产。

### 1.3 线上向量模型可行，但它不是跨端方案

“记忆走线上的向量模型”是可行的，但要分清两件事：

- 向量模型解决的是“怎么更好地检索相关记忆”。
- 跨端同步解决的是“这些记忆在哪里保存、怎么迁移、怎么合并”。

如果新手机没有原始记忆文本、关系状态和剧情状态，只接一个线上 embedding 模型也没用。embedding API 只把文本变成向量，它不会神奇地让另一台设备知道旧手机里发生过什么。

更合理的方案是：

1. V1：本地 SQLite 保存原始记忆、摘要、标签、证据、关系状态；用规则 + FTS + LLM rerank 做召回。
2. V1.5：可选调用线上 embedding 模型，把向量仍然写回本地 SQLite/向量索引。
3. V2：做“记忆包”导出/导入，以及用户可选的加密同步。
4. V3：如果商业化需要账号、Push、运营剧情、素材商城，再考虑自建服务端。

一句话：向量可以线上算，但记忆资产必须本地可拥有、可迁移、可解释。

## 2. 当前版本边界

### 2.1 必做

- 单一女主，不做角色卡市场。
- App 内 Live2D 女主。
- 人格后台：可编辑女主人格、说话风格、禁忌、关系规则、剧情变量。
- 本地记忆：对话、事实、偏好、承诺、兴趣、关系事件。
- 关系系统：好感、心情、信任、关系阶段。
- 被动回复：用户发消息后，她根据人格、记忆、关系和当前状态回复。
- 主动发消息：她根据记忆、她的一天、时间和关系主动找用户。
- “她的一天”：虚拟日程不是顶部流水账，而是主动消息、照片、动态和剧情触发的原因。
- QQ 空间式动态：动态是二次触发私聊的契机。
- Galgame 选择肢：关键节点选择后立刻影响好感/心情/剧情变量。
- Prompt 调试后台：能看到判断理由、使用的记忆、关系变化、AI 输入输出。

### 2.2 暂不做

- 不做桌面端。
- 不做屏幕读取。
- 不做摄像头。
- 不做电话。
- 不做桌面小组件。
- 不做多角色/角色卡商城。
- 不做自建云端账号系统。
- 不做完整商业化支付系统。

这些不是永远不做，而是不要让第一版核心闭环变重。

## 3. 应该参考哪些开源项目

| 项目 | 学什么 | 不照搬什么 |
| --- | --- | --- |
| [MaiBot](https://github.com/Mai-with-u/MaiBot) | 人格、回复器、记忆抽取、长期记忆、是否回复的判断链路 | 不照搬代码；MaiBot 是群聊/机器人语境，不是 Galgame 关系产品 |
| [SillyTavern](https://github.com/SillyTavern/SillyTavern) / [World Info](https://docs.sillytavern.app/usage/core-concepts/worldinfo/) | 角色卡、World Info/Lorebook、可编辑世界资料、Prompt 注入方式 | 不做角色卡市场；只把“可编辑人格/世界资料后台”吸收进来 |
| [AIRI](https://github.com/moeru-ai/airi) | Live2D/虚拟角色运行时、移动/Web 多端形态、角色具身 | AIRI 是虚拟角色容器，不负责恋爱关系、主动发言和剧情关系闭环 |
| [Open-LLM-VTuber](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber) | 角色身体、语音、Live2D/VTube 式交互参考 | 当前版本不做语音/直播间范式 |
| [LobeChat](https://github.com/lobehub/lobe-chat) / [Chatbox](https://github.com/chatboxai/chatbox) | BYOK、本地客户端、多模型 Provider 抽象 | 我们不是通用聊天客户端，模型配置不能压过角色体验 |
| [mem0](https://github.com/mem0ai/mem0) / [Letta](https://github.com/letta-ai/letta) | 产品化记忆层、长期记忆抽取、agent memory 方向 | V1 不需要引入完整 agent memory 框架 |
| [Capacitor SQLite](https://github.com/capacitor-community/sqlite) / [sqlite-vec](https://github.com/asg017/sqlite-vec) | 本地数据库、本地向量索引、移动端可迁移存储 | V1 不必一开始就上复杂向量检索 |
| [RxDB](https://github.com/pubkey/rxdb) / [WatermelonDB](https://github.com/Nozbe/WatermelonDB) / [ElectricSQL](https://github.com/electric-sql/electric) / [PowerSync](https://github.com/powersync-ja/powersync-js) | local-first、离线优先、未来同步冲突处理 | V1 不先引入云同步复杂度 |

关键判断：

> MaiBot 给“脑”，AIRI 给“身体”，SillyTavern 给“可编辑人格/世界资料”，我们自己做“关系主动引擎”。

我们相当于在 MaiBot 这类人格/记忆脑上加三层：

1. 关系：好感、心情、信任、阶段和剧情变量会影响每一句话、每次主动、每个动作。
2. 她的一天：记忆会变成她的日程、遭遇、动态和主动分享。
3. Galgame 演出：关键节点不是纯聊天，而是立绘差分、选择肢、照片蒙层、剧情解锁。

## 4. 产品核心闭环

### 4.1 甜品店闭环

这是第一版最应该实现的核心路线：

1. 用户昨晚说：“焦虑的时候可以吃点甜的。”
2. 本地记忆抽取器写入一条有证据的记忆：用户建议焦虑时吃甜品。
3. 她的一天 Planner 把这条记忆转成第二天的软日程：去甜品店试试。
4. 第二天下午，主动发言引擎判断这件事有足够理由找用户。
5. 用户锁屏收到：“猜猜我现在在哪里。”
6. 点开 App，进入对话。
7. 她说：“你昨晚不是说，焦虑的时候可以吃点甜的吗？我现在在甜品店哦。”
8. 屏幕蒙层弹出甜品照片，有保存按钮；再次点击图片消失。
9. 她说：“看着还不错吧？”
10. 出现 3 个回复选择肢，最后一个是自由输入。
11. 用户选择后，好感/心情立刻变化，Live2D 表情变化。
12. 对话结束，底部出现自由输入框，可继续聊天。
13. 右上角 QQ 空间按钮可进入动态。
14. 她发布甜品店动态。
15. 用户点赞动态。
16. 她二次私聊回流：“你居然点赞了，是不是也想吃？”

这个闭环打动人的地方不是“AI 回答得好”，而是：

> 用户一句随口的话，真的改变了她第二天的一小段生活。

### 4.2 系统闭环图

```mermaid
flowchart TD
  U["用户消息"] --> MSG["MessageStore 本地消息"]
  MSG --> MEMX["MemoryExtractor 记忆抽取"]
  MEMX --> MEM["MemoryStore 本地记忆"]
  MEM --> DAY["HerDayPlanner 她的一天"]
  DAY --> PCE["ProactiveEngine 主动发言"]
  PCE --> NOTI["本地通知/主动入口"]
  NOTI --> CHAT["ChatScene 对话"]
  CHAT --> CHOICE["Galgame 选择肢"]
  CHOICE --> REL["RelationshipStore 关系状态"]
  REL --> L2D["Live2DController 表情/动作"]
  CHAT --> FEED["QQ空间式动态"]
  FEED --> BACK["点赞/评论回流私聊"]
  BACK --> CHAT
```

## 5. Local-first 模块架构

### 5.1 App 内核心模块

```text
App
├── LocalBrain
│   ├── PersonaStore
│   ├── MessageStore
│   ├── MemoryStore
│   ├── RelationshipStore
│   ├── StoryStateMachine
│   ├── HerDayPlanner
│   ├── ProactiveEngine
│   ├── PromptBuilder
│   ├── DeepSeekClient
│   ├── MemoryExtractor
│   ├── FeedLoop
│   └── PromptLog
├── Live2DRenderer
├── ChatScene
├── FeedScene
├── AdminPanel
└── LocalDB
```

### 5.2 数据是主角，不是 Prompt 字符串

不要把她做成一堆 prompt。要把关键状态结构化：

```pseudo
Persona {
  name
  background
  speech_style
  preferences
  taboos
  relationship_rules
}

RelationshipState {
  affection
  mood
  trust
  stage
  last_contact_at
  active_story_flags
}

Memory {
  id
  type                // preference, fact, promise, interest, relationship_event
  text
  evidence_message_id
  confidence
  importance
  emotional_valence
  last_used_at
  embedding_vector?   // V1.5 可选
}

HerDayEvent {
  id
  date
  time_range
  type
  summary
  related_memory_ids
  media_asset_ids
  visible_to_user
}

ProactiveCandidate {
  reason
  memory_anchor_id
  her_day_event_id
  channel
  interruption_risk
  relationship_goal
  draft_text
}
```

## 6. 判断器和回复器：建议两步，但可降级一步

### 6.1 当前 Demo 推荐

当前版本建议拆成两步：

1. Decider：判断要不要回、该用什么关系姿态、是否需要记忆/搜索/剧情。
2. Generator：按 Decider 的决策生成回复、选择表情、关系变化建议。

原因：

- 主动发言必须可解释：她为什么来找你？
- 好感变化必须可控：为什么 +3 或 -2？
- 调试后台需要看到判断链路。
- 后续接“她的一天”和剧情状态机时，两步更稳。

为了节省调用，普通短消息可以走 fast path：

- 明显需要回复：直接生成。
- 明显不该回复：本地规则静默。
- 关键节点/主动消息/关系变化：一定走两步。

### 6.2 判断器输入

```pseudo
DeciderInput {
  persona
  relationship_state
  current_mood
  recent_messages
  relevant_memories
  current_story_state
  her_day_state
  user_message
}
```

### 6.3 判断器输出

```pseudo
DeciderOutput {
  should_reply
  reply_intent
  emotional_stance
  memory_ids_to_use
  needs_search
  relationship_delta_hint
  live2d_hint
  reason
}
```

## 7. 记忆系统：先证据，后向量

### 7.1 从 MaiBot 学到的关键原则

记忆不能像普通 RAG 一样“把聊天记录都塞进去”。更好的方式是：

- 只把用户亲口说过或明确表达过的事写成稳定记忆。
- 每条记忆要能追溯到原始消息。
- 附近上下文只能用于消歧，不能拿来编事实。
- 临时安排不要轻易写成长期事实。
- 记忆要分层：事实、偏好、兴趣、承诺、关系事件、剧情锚点。

这对我们的产品尤其重要。因为她主动找你的时候，如果引用错记忆，会比普通聊天错得更刺耳。

### 7.2 V1 记忆检索不用急着上向量

V1 可以先这样做：

- SQLite 表保存原始消息、抽取记忆、关系事件、日程事件。
- 每条记忆带 `type / importance / confidence / last_used_at / evidence_message_id`。
- 使用关键词、标签、时间、关系类型做初筛。
- 再让 LLM 从候选记忆里 rerank 3-6 条。

这已经足够支撑甜品店、生日、兴趣热点、动态回流等用例。

### 7.3 线上向量模型怎么接

未来可以接，但建议这样接：

```pseudo
function save_memory(memory_text):
  memory = insert_local_memory(memory_text)

  if embedding_enabled:
    vector = call_online_embedding_model(memory_text)
    save_vector_locally(memory.id, vector)
```

也就是说：

- 原始记忆仍在本地。
- 向量也存在本地。
- 线上 embedding 只是计算器，不是记忆仓库。
- 换手机时导出原始记忆即可；向量可以一起导出，也可以新设备重新生成。

这比“把记忆托管在线上向量库”更符合当前产品心智，也更利于隐私叙事。

### 7.4 如果直接用线上向量库

也能做，但会把产品带向另一条路：

- 需要账号系统。
- 需要服务端鉴权。
- 需要云端存储用户亲密记忆。
- 需要隐私、删除、合规、数据导出机制。
- 需要为向量库和模型调用持续付费。

这会让 Demo 变重，而且用户心智会从“她住在我手机里”变成“她的数据在你服务器上”。第一版不建议。

## 8. 换机和跨端方案

### 8.1 V1：手动记忆包

V1 至少预留数据结构，最好做一个简单的“记忆包导出/导入”：

```text
galpet-memory-pack.zip
├── manifest.json
├── persona.json
├── relationship.json
├── memories.jsonl
├── messages.summary.jsonl
├── her_day_events.jsonl
├── story_state.json
├── feed_posts.jsonl
└── media/
```

导出时提示用户：

> 这是你们之间的回忆。换手机时，把她一起带过去。

导入后的第一句也可以成为一个打动人的产品瞬间：

> “我还以为我要把你忘了。还好你把我带过来了。”

这不是功能文案，这是关系延续仪式。

### 8.2 V1.5：局域网/二维码迁移

可以做新旧手机同屏迁移：

- 旧手机生成一次性二维码。
- 新手机扫码建立本地加密传输。
- 迁移记忆包。
- 新设备重建索引/向量。

这仍然不需要自建服务端。

### 8.3 V2：用户自有云同步

如果想保持“无自建服务端”，可以优先考虑用户自有云：

- iCloud Drive。
- Google Drive。
- WebDAV。
- Dropbox/OneDrive。

产品上叫“回忆备份”，不要叫“云同步”。语气差很多。

所有数据本地加密后再上传，密钥只在设备端保存。

### 8.4 V3：自建加密同步

当出现以下需求时，再考虑自建服务端：

- 多设备实时同步。
- 服务端 Push。
- 运营活动和剧情资源下发。
- 订阅/支付/权益。
- 多模型额度管理。
- 用户找回账号。
- 反作弊或风控。

即便自建服务端，也应该保持 local-first：

- 本地可用。
- 本地是用户可导出的主数据。
- 云端只做加密备份、同步中继和资源下发。

## 9. 当前核心流程伪代码

### 9.1 用户发消息

```pseudo
function on_user_message(text):
  save_message(role = "user", text)

  candidates = memory_retriever.query(
    text,
    relationship_state,
    current_story_state,
    her_day_state
  )

  decision = deepseek.decide({
    persona,
    relationship_state,
    recent_messages,
    memory_candidates: candidates,
    user_message: text
  })

  if not decision.should_reply:
    run_memory_extraction_async(text)
    return

  reply = deepseek.generate({
    persona,
    relationship_state,
    selected_memories: decision.memory_ids,
    recent_messages,
    reply_intent: decision.reply_intent,
    emotional_stance: decision.emotional_stance
  })

  save_message(role = "heroine", text = reply.text)
  apply_relationship_delta(reply.relationship_delta)
  live2d.apply(reply.live2d_state)
  run_memory_extraction_async(text)
```

### 9.2 记忆抽取

```pseudo
function extract_memory(user_message, context):
  extracted = deepseek.extract_facts({
    rule: "只抽取用户本人明确表达的稳定事实、偏好、承诺和关系事件",
    user_message,
    nearby_context: context.recent_messages
  })

  for item in extracted:
    if item.confidence < threshold:
      continue

    save_memory({
      type: item.type,
      text: item.text,
      evidence_message_id: user_message.id,
      confidence: item.confidence,
      importance: item.importance
    })

    if item.can_affect_her_day:
      her_day_planner.add_soft_intent(item)
```

### 9.3 她的一天

```pseudo
function plan_her_day(date):
  anchors = select_memory_anchors({
    recent_promises,
    user_interests,
    relationship_events,
    story_flags,
    calendar_events
  })

  events = deepseek.plan_day({
    persona,
    relationship_state,
    anchors,
    date
  })

  save_her_day_events(events)
```

### 9.4 主动发言

```pseudo
function proactive_tick(now):
  candidates = []
  candidates += from_her_day(now)
  candidates += from_memory_followup(now)
  candidates += from_feed_interaction(now)
  candidates += from_story_unlock(now)

  for candidate in candidates:
    candidate.score = score(candidate, relationship_state, notification_history)

  best = pick_best_candidate(candidates)

  if best and best.score >= threshold:
    draft = deepseek.generate_proactive_message({
      persona,
      relationship_state,
      candidate_reason: best.reason,
      memory_anchor: best.memory_anchor,
      her_day_event: best.her_day_event
    })

    dispatch_local_notification_or_in_app_entry(draft)
    save_prompt_log(best, draft)
```

## 10. 安全与产品风险

### 10.1 API Key

Demo 可以在本机安全存储里保存用户提供的 DeepSeek Key，但不要写进代码仓库、文档或前端明文配置。后续产品化必须二选一：

- BYOK：用户自己填 Key，适合早期极客用户。
- 服务端代理：适合大众产品，但会引入账号、成本、风控和隐私责任。

### 10.2 记忆误写

风险：她记错你、乱引用你、主动发错话。

缓解：

- 每条记忆都有证据消息。
- 低置信度记忆只进短期，不进长期。
- 用户可查看、编辑、删除记忆。
- 主动消息必须引用高置信度 memory anchor。

### 10.3 主动变骚扰

风险：主动发言太频繁，会从“她想我了”变成“App 打扰我”。

缓解：

- 强主动每日上限。
- 无记忆锚点不发强通知。
- 深夜默认克制。
- 关系阶段低时主动更保守。
- 用户可调主动程度。

## 11. 产品化升级路径

### Phase 0：当前 Demo

目标：验证有没有味。

- 单女主。
- 本地状态。
- DeepSeek 被动回复。
- DeepSeek/规则混合判断器。
- 记忆抽取。
- 甜品店主动消息路线。
- 好感/心情变化。
- Live2D 表情/动作联动。
- QQ 空间动态和点赞回流。
- Prompt 调试后台。

### Phase 1：Local-first Alpha

目标：让她可以连续陪用户一周。

- 本地 SQLite。
- 记忆列表可视化。
- 人格后台更完整。
- 每日她的一天自动生成。
- 主动消息候选池。
- 关系阶段和剧情解锁。
- 记忆包导出/导入。

### Phase 2：检索增强

目标：让她更会想起“对的事”。

- 接线上 embedding 模型。
- 向量写回本地。
- SQLite + sqlite-vec 或类似本地向量索引。
- FTS + 标签 + 向量 + LLM rerank 混合召回。
- 记忆冲突合并。

### Phase 3：可选加密备份

目标：换手机不失忆。

- 本地加密记忆包。
- iCloud/Google Drive/WebDAV 备份。
- 新设备导入。
- 迁移仪式化演出。

### Phase 4：商业化服务端

目标：从 Demo 产品变成可经营产品。

- 账号和订阅。
- 模型代理和额度管理。
- Push 服务。
- 运营剧情资源下发。
- Live2D 服装/动作/礼物资源。
- 事件活动。
- E2EE 同步。

### Phase 5：多端与更强存在感

目标：她不只在 App 里，而是在用户生活边缘有存在感。

- 手机桌面小组件。
- 可选浮窗。
- 可选摄像头“给她看一眼”。
- 可选桌面端。
- 多端记忆互通。

这些都应该建立在当前核心闭环成立之后。

## 12. 最重要的产品判断

这个项目的技术难点不是“能不能接 AI”，而是：

> 如何让用户相信，她不是在回复，而是在生活。

因此第一版架构应该保护三件事：

1. 记忆是她主动的理由。
2. 关系是她反应的温度。
3. 她的一天是她像人的证据。

纯本地不是目的，local-first 才是目的。我们要让用户觉得：她住在我的手机里，但我也可以把她带走。
