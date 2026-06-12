# GalPet 真实产品闭环开发计划

日期：2026-06-10，Asia/Shanghai。

当前版本结论：本版要做的是一个真实 AI Galgame 桌宠产品闭环，不是固定剧情展示。冲突时，以本文件和 2026-06-09 晚间后的执行记录为准；更早的甜品店、锁屏路线、兴趣共振 Demo 只作为体验样例和验收素材，不能作为产品控制流。

## 0. 一句话目标

GalPet 要先落地这样一条真实闭环：

```text
用户和她日常聊天
-> AI 抽取可追溯记忆
-> AI 基于时间、记忆、关系和近期上下文生成她今天的事件池
-> 本地主动引擎决定她是否该联系用户
-> AI 生成主动提示、主动会话和普通回复
-> 本地保存消息、记忆、关系、日程、动态、PromptLog 和呈现结果
-> 文字、TTS、口型、Live2D 动作一起呈现
```

这里的关键不是“她能回复”，而是“用户说过的话会进入她的一天，并在合适的时间变成她主动来找用户的理由”。

## 1. 这版不是 Demo 的判定线

必须满足：

- 产品控制权在 `HerDayPlanner`、`ProactiveEngine`、`LocalBrain` 和本地状态机，不在 UI 路由。
- 甜品店、散步、生日、游戏新闻只是 AI 可能生成的 `HerDayEvent` 主题，不是固定路线。
- 普通回复、主动提示、主动会话、动态发布、点赞回流都要走 AI schema 和 PromptLog。
- Mock AI 只允许出现在测试和明确标注的开发模式；正式运行路径必须可配置真实 AI provider。
- TTS 未配置时必须明确显示 `voice: skipped`，不能把无语音伪装成上线语音。
- 每一次主动联系都要能解释：来源事件、记忆锚点、分数、冷却、静默时段、忽略历史和模型输出。
- Live2D 真模型可以后置，但 `Live2DController`、TTS、口型和 fallback 必须先跑通。

失败形态：

- 点击按钮后按固定脚本走完某段展示内容。
- 主动消息由 UI 或手写路由直接决定。
- AI 只用于自由聊天，记忆、日程、主动和动态仍是硬编码。
- 关系数值只在 UI 上变化，不影响后续 prompt 和主动判断。
- TTS、Live2D、PromptLog 没有进入回复最终呈现链路。

## 2. 当前范围

本版做：

- 单一女主，先验证一段稳定关系，不做角色广场。
- Web 先跑，移动端竖屏体验，保留 Capacitor-ready 的接口边界。
- local-first：消息、记忆、关系、日程、主动候选、主动会话、动态、PromptLog 和 TTS 音频缓存都在本地。
- AI provider 支持 DeepSeek、Ark/豆包方舟和 custom OpenAI-compatible endpoint。
- TTS provider 先按用户提供的 API 接入，当前工程已预留 Volcengine/豆包 HTTP TTS adapter。
- App 内主动通知模拟器，后续替换成系统通知、小组件或深链。
- Live2D 先用 `Live2DController` + fallback，后续接真实 PixiJS/Live2D renderer。
- Debug Panel 必须能解释“她为什么说”和“为什么没说”。

本版不做：

- 真实系统级桌宠窗口。
- 真实小组件、锁屏 Live Activity 和 Push 服务。
- 摄像头、ASR、电话、全双工语音。
- 多角色、角色卡市场、账号、支付、云同步。
- 真实互联网热点抓取。
- 向量检索和记忆包导入导出。
- 自建服务端业务脑。

## 3. 开源项目参考与取舍

参考原则：先学产品和模块边界，再看许可是否允许复用；GPL/授权不清的项目只做理念和架构参考，不复制源码、素材、模型或音色。以下项目按 2026-06-10 核验到的公开仓库/官方文档整理，后续真正引入依赖前再逐项复核 license、资产授权和二次分发条件。

### 3.1 MaiBot：第一参考

链接：[Mai-with-u/MaiBot](https://github.com/Mai-with-u/MaiBot)

参考点：

- 数字生命式陪伴，不把 LLM 包成工具助手。
- 什么时候说、什么时候不说，以及说话频率控制。
- 长期记忆、用户画像、人物信息和关系理解。
- 回复风格要像具体的人，而不是客服或 ChatGPT。

落地到 GalPet：

- 影响 `ProactiveEngine` 的冷却、打扰风险、重复惩罚和主动理由解释。
- 影响 `MemoryExtractor`、`RelationshipPolicy`、`ContextBuilder` 的数据边界。
- 影响 persona prompt，不让女主自称 AI 助手。

边界：

- MaiBot 偏 bot/群聊语境，GalPet 是 App、Live2D、TTS、动态和主动会话闭环。
- 当前仓库标注 GPL-3.0；只学习产品脑和模块思想，不复制源码进本项目。

### 3.2 Project AIRI：角色运行容器参考

链接：[moeru-ai/airi](https://github.com/moeru-ai/airi)

参考点：

- LLM virtual character 的多端 stage 组织方式。
- 角色 runtime、舞台 UI、Live2D、TTS、记忆等模块边界。
- Web 技术承载具身角色，再向桌面或移动容器扩展。

落地到 GalPet：

- 影响 `src/platform`、`src/live2d`、`src/presentation` 的分层。
- 后续 Capacitor App 可以复用 Web runtime，而不是重写核心脑。

边界：

- AIRI 是通用角色容器，不负责 Galgame 关系、她的一天、QQ 空间动态和主动会话状态机。

### 3.3 Open-LLM-VTuber：语音和 Live2D 表现管线参考

链接：[Open-LLM-VTuber/Open-LLM-VTuber](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber)

参考点：

- LLM、TTS、音频播放、Live2D 表情和动作之间的管线拆分。
- 情绪到表情、动作、语气的映射。
- TTS 失败、播放失败、模型表现失败时的降级边界。

落地到 GalPet：

- 影响 `TTSAdapter`、`AudioPlayer`、`LipSyncController`、`PresentationOrchestrator`、`Live2DController`。
- 普通回复和主动回复都统一进入 presentation，不让聊天 UI 自己处理表演。

边界：

- 本版不做直播、ASR、摄像头和完整 VTuber 工作台。
- 示例模型、音色和 Live2D 资产需单独确认授权。

### 3.4 pixi-live2d-display 与 Live2D Web Samples：真实 Live2D renderer 参考

链接：

- [guansss/pixi-live2d-display](https://github.com/guansss/pixi-live2d-display)
- [Live2D/CubismWebSamples](https://github.com/Live2D/CubismWebSamples)

参考点：

- WebGL/PixiJS 下加载 Live2D 模型。
- motion、expression、hit testing、缩放和舞台适配。
- 官方 Cubism Web 的模型加载和动作约束。

落地到 GalPet：

- 本版先稳定 `Live2DController.perform()` 的产品接口。
- 二期将 `FallbackLive2DController` 替换成 PixiJS renderer。

边界：

- 不让真实模型资产阻塞一期闭环。
- Live2D SDK、示例模型和商用模型的授权分开处理。

### 3.5 SillyTavern / World Info：人格和上下文后台参考

链接：

- [SillyTavern/SillyTavern](https://github.com/SillyTavern/SillyTavern)
- [SillyTavern World Info docs](https://docs.sillytavern.app/usage/core-concepts/worldinfo/)

参考点：

- 角色设定、世界资料、上下文注入和可编辑 prompt 资料。
- 长期世界观资料和短期聊天上下文的组合方式。

落地到 GalPet：

- 后台可以编辑 persona、关系规则、禁忌、世界资料和女主说话风格。
- `ContextBuilder` 负责把人格、记忆、日程、关系、最近消息组合成模型上下文。

边界：

- 不做角色卡市场，不做多角色 tavern。
- SillyTavern 许可证需复核；本项目只参考产品概念和后台组织，不搬源码。

### 3.6 Dexie 与 Capacitor SQLite：本地优先存储参考

链接：

- [Dexie.js](https://dexie.org/docs/Dexie.js)
- [capacitor-community/sqlite](https://github.com/capacitor-community/sqlite)

参考点：

- Web MVP 用 IndexedDB/Dexie 快速落地。
- 后续移动端可用 SQLite 继承同一套 `StorageAdapter` 契约。

落地到 GalPet：

- `brain/`、`ai/`、`presentation/` 只能依赖 `StorageAdapter`，不能直接依赖 Dexie。
- Web 版实现 `DexieStorageAdapter`，测试实现 `InMemoryStorageAdapter`，移动端后续新增 SQLite adapter。

### 3.7 VPet / Petto：桌宠壳与互动表现参考

链接：

- [LorisYounger/VPet](https://github.com/LorisYounger/VPet)
- [kamishiro-lab/Petto](https://github.com/kamishiro-lab/Petto)

参考点：

- 桌宠窗口、拖拽、点击、摸头、状态展示和角色待机反馈。
- Live2D 桌面助手的窗口层、语音/动作联动和本地设置体验。
- “她在屏幕上生活”的存在感，不只是聊天框。

落地到 GalPet：

- 本版不做系统级桌宠窗口，但 `PlatformAdapter`、`Live2DController` 和 presentation 状态要保留以后迁移到桌面壳的可能。
- 桌宠交互只作为后续平台层能力，不能反过来控制 AI 日程或主动发言。

边界：

- VPet 更偏传统桌宠/养成，不解决 AI 关系闭环。
- Petto 更接近 Live2D 桌面助手，但同样不能替代 GalPet 的 `HerDayPlanner`、`ProactiveEngine` 和本地关系/记忆状态机。
- 两者的代码和素材许可独立复核；一期只做产品形态参考。

## 4. 真实用户用例

### 用例 A：用户主动聊天

用户打开 App，说一句真实自然语言。系统保存用户消息，读取关系、记忆、她今天的事件、最近对话和当前时间，调用 AI 生成女主回复。回复不是单独文字，而是带有情绪、语音风格、动作 hint、关系建议和可抽取记忆的结构化结果。

用户应该看到：

- 聊天气泡出现。
- 女主表情和动作变化。
- 有 TTS key 时播放语音并驱动口型；没有 key 时明确显示未配置。
- 关系状态可能轻微变化。
- Debug Panel 能看到本次 reply prompt、模型、耗时、输出或错误。

### 用例 B：她根据自己的一天主动来找用户

系统在合适时刻运行 tick。AI 先根据当天、记忆、关系和近期对话生成或复用 `HerDayEvent[]`。本地主动引擎判断事件是否值得联系用户，并考虑静默时段、冷却、忽略历史、完成历史和打扰风险。候选通过后，AI 生成短主动提示。用户点开后，AI 生成主动会话开场、选择肢、媒体描述和表现提示。

用户应该感觉：

- 不是系统推送了一个任务，而是她有一件自己的事想告诉用户。
- 这件事能追溯到用户说过的话、关系变化或她今天的状态。
- 用户可以选择、自由输入或结束会话。
- 结束后同一事件不会立刻重复打扰。

### 用例 C：她的动态和私聊回流

她基于已经发生且可发布的 `HerDayEvent` 生成动态。用户点赞后，不是只改一个 like 状态，而是触发一次私聊回流。AI 会把“公开动态里的互动”转回“只有你们两个人知道的对话”。

验收重点：

- 未来未开始的事件不能提前发布动态。
- 已 dismiss 的事件不能发布动态。
- 同一个动态重复点赞不重复生成私聊。
- 回流回复进入同一套记忆抽取、关系更新、TTS 和 Live2D 呈现。

### 用例 D：配置、错误和调试

用户可以在设置页配置 AI/TTS key、model、baseUrl、TTS app id、token、voice type、cluster 和 endpoint，并分别测试连接。配置损坏、连接失败、provider 返回错误、TTS 解码失败、音频缓存失败、Live2D renderer 失败都不能让主体验崩掉。

验收重点：

- 错误文案必须脱敏。
- 连接检测结果会随草稿变化失效。
- 运行配置保存后显示真实生效配置。
- 无 key 状态不会伪装成正式产品。

## 5. 功能列表

### 5.1 产品脑

- `LocalBrain.receiveUserMessage()`：普通聊天入口。
- `LocalBrain.tick()`：时间推进、AI 日程、主动评估入口。
- `LocalBrain.openProactiveCandidate()`：打开主动消息，生成主动会话。
- `LocalBrain.chooseProactiveChoice()`：处理主动会话选择肢。
- `LocalBrain.receiveProactiveMessage()`：处理主动会话自由输入。
- `LocalBrain.publishFeedFromEvent()`：基于已发生事件发布动态。
- `LocalBrain.likeFeedPost()`：点赞动态并触发私聊回流。

### 5.2 AI 模块

- OpenAI-compatible `AIClient`。
- `generateReply`：普通回复、主动会话续聊、动态回流。
- `planHerDay`：生成她今天的事件池。
- `generateProactiveTeaser`：生成短主动提示。
- `generateProactiveSession`：生成主动会话开场、选择肢、媒体和表现。
- `generateFeedPost`：生成动态。
- `generateFeedBackflow`：生成点赞后的私聊回流。
- `extractMemories`：独立记忆抽取。
- 所有输出经过 Zod schema 校验。

### 5.3 本地状态

- `Message`：用户、女主、系统消息。
- `Memory`：事实、偏好、承诺、兴趣、关系事件。
- `RelationshipState`：affection、trust、familiarity、stage。
- `HerDayEvent`：她今天发生的事。
- `ProactiveCandidate`：主动候选和生命周期。
- `ProactiveSession`：主动会话。
- `FeedPost`：动态。
- `PromptLog`：AI 调用日志。
- `ProactiveDecisionLog`：主动引擎决策日志。
- `ReplyPresentation` 和音频缓存：TTS、口型、Live2D 表现。

### 5.4 表现层

- `PresentationOrchestrator`：统一处理文字回复后的 TTS、口型、Live2D。
- `TTSAdapter`：语音合成 provider 抽象。
- `AudioAssetStore`：按 message id 缓存音频 bytes、duration、viseme。
- `AudioPlayer`：加载和播放音频。
- `LipSyncController`：把 provider viseme 或音频信息转为口型帧。
- `Live2DController`：表情、进入动作、说话动作、退出动作和 mouth 状态。
- `FallbackLive2DController`：真模型未接入时的可观察 fallback。

### 5.5 平台层与 UI

- `PlatformAdapter`：主动提示 envelope、deep link、解释信息。
- Web App 内通知模拟器。
- 移动端竖屏主界面。
- 聊天、主动通知、主动会话、选择肢、自由输入、动态流、设置页、Debug Panel。
- 后续系统通知、小组件、Capacitor 能力只替换平台层，不改产品脑。

## 6. 普通回复消息全流程

```text
用户输入
-> App trim 和空白校验
-> LocalBrain 保存 user Message
-> ensureRelationship
-> 读取 messages、memories、HerDayEvent
-> ContextBuilder 组装 persona、关系、记忆、今日事件、当前时间、近期对话
-> AIClient.generateReply
-> Zod schema 校验 AIReplyOutput
-> PromptLog 写入 success 或 error
-> RelationshipPolicy 限幅应用模型建议
-> 保存 heroine Message
-> PresentationOrchestrator.prepare
-> TTSAdapter.synthesize 或读取 AudioAssetStore 缓存
-> LipSyncController 构建 visemes
-> AudioAssetStore 保存音频和口型
-> Live2DController.perform 进入表情、动作、说话状态
-> AudioPlayer 播放音频
-> 播放结束后 Live2D 回到 idle
-> 保存 ReplyPresentation 并挂到 message.presentationId
-> AIClient.extractMemories 独立抽取记忆
-> MemoryExtractor 合并去重并写入 evidenceMessageIds
-> UI 刷新消息、关系、Debug Panel、Live2D fallback 状态
```

异常路径：

- AI 失败：保存 reply error PromptLog，返回明确 fallback 文本，并仍进入 presentation fallback。
- schema 失败：保存安全错误，不信任模型原始输出。
- TTS 未配置：`voice.status = skipped`，文字和 Live2D fallback 继续。
- TTS 失败：`voice.status = failed`，错误脱敏，文字和 Live2D fallback 继续。
- 音频缓存失败：语音标记 failed 或重新合成，不阻断文字。
- AudioPlayer 启动失败：Live2D 立即回 idle。
- Live2D renderer 抛错：吞掉 renderer 异常，不阻断消息落库。

## 7. 主动消息全流程

```text
自动 scheduler 或手动开发 tick
-> LocalBrain.maintainTemporalState
-> 过期事件归档，过期候选 expired
-> ensureRelationship
-> 读取 memories、messages、herDayEvents、candidates、decisionLogs
-> 同日有效日程存在则复用，否则 HerDayPlanner 调 AI 生成 HerDayEvent[]
-> 合并已落库 live 事件和新事件
-> ProactiveEngine.evaluate
-> 检查静默时段、冷却、无事件、无合格事件、最近 dismissed/completed、重复候选
-> 对候选计算 relevance、timeliness、relationshipWeight、interruptionRisk、repeatPenalty
-> 合格事件进入 AIClient.generateProactiveTeaser
-> 保存 ProactiveCandidate 和 ProactiveDecisionLog
-> PlatformAdapter.presentProactiveCandidate 生成 envelope、deepLink、explanation
-> UI 显示 App 内主动通知
```

用户点开主动通知：

```text
点击通知或 deep link
-> LocalBrain.openProactiveCandidate
-> 校验 candidate 仍可打开，dismissed/expired/completed 拒绝
-> 已 opened 且有 active session 时复用 session
-> ProactiveSessionBuilder 调 AI 生成开场、选择肢、媒体描述、表现提示
-> 保存 ProactiveSession，candidate 进入 opened
-> 保存 opening heroine Message
-> PresentationOrchestrator 走 TTS、口型、Live2D
-> UI 进入主动会话视图
```

用户继续互动：

```text
选择肢或自由输入
-> LocalBrain 校验 session active，空文本拒绝
-> 保存用户选择或用户输入
-> AIClient.generateReply 生成后续回复
-> RelationshipPolicy 应用关系变化
-> 保存 heroine Message 和 ReplyPresentation
-> extractMemories 独立抽取
-> 用户结束会话
-> LocalBrain.endProactiveSession
-> session 进入 ended，candidate 进入 completed
-> ProactiveEngine 近期内阻断同一事件重复主动
```

用户忽略主动通知：

```text
点击忽略
-> LocalBrain.dismissProactiveCandidate
-> candidate 或 shown 状态进入 dismissed
-> opened/completed/expired 的旧忽略动作不覆盖状态
-> 下次 tick 通过 recently_dismissed_event 阻断同一事件重复打扰
```

## 8. 里程碑计划

### Phase 1：核心类型、存储和测试边界

目标：让业务对象真实落库，后续 UI 和 AI 都围绕状态工作。

交付：

- `src/domain/types.ts` 定义所有核心对象。
- `StorageAdapter`、`InMemoryStorageAdapter`、`DexieStorageAdapter`。
- 关系默认值和本地 reset。
- 类型、存储、关系策略的单元测试。

验收：

- 刷新后能恢复消息、关系、日程、候选、动态、PromptLog 和 presentation。
- 测试不依赖浏览器真实 IndexedDB 之外的隐式全局状态。

### Phase 2：AI 接入和结构化输出

目标：把模型调用变成可验证、可替换、可诊断的 provider 层。

交付：

- DeepSeek、Ark、custom OpenAI-compatible 配置。
- `DeepSeekClient` 或通用 OpenAI-compatible client。
- AI schema：reply、her day、proactive teaser、proactive session、feed、backflow、memory extraction。
- PromptLog success/error。
- provider 错误脱敏。

验收：

- mock 测试覆盖 schema 失败、坏 JSON、HTTP 错误、provider 错误回显敏感字段。
- 真实 smoke 可以临时注入 key，不把 key 写入命令、文件或日志。

### Phase 3：AI 日程和主动引擎

目标：把“她主动说话”从固定剧情改成时间、记忆、关系和打扰风险控制。

交付：

- `HerDayPlanner`。
- `ProactiveEngine`。
- `ProactiveScheduler`。
- `ProactiveDecisionLog`。
- 静默时段、冷却、忽略、完成、重复候选阻断。
- 事件 tag 里的最低关系阶段门槛，例如 `stage:friend`、`stage:close`，由本地主动引擎裁决。
- 平台 envelope 和 explanation。

验收：

- 没有事件时不主动。
- 事件未到时间窗时不强主动。
- 用户忽略或完成后同事件不重复主动。
- Debug Panel 能解释 candidate-ready、quiet-hours、relationship-stage-blocked、no-event、no-eligible、recently-dismissed、recently-completed。

### Phase 4：普通聊天和主动会话

目标：用户主动消息和她主动来的消息都进入同一套关系、记忆和表现管线。

交付：

- `LocalBrain.receiveUserMessage`。
- `openProactiveCandidate`、`chooseProactiveChoice`、`receiveProactiveMessage`、`endProactiveSession`。
- 选择肢和自由输入。
- 空文本拒绝和 ended session 保护。
- 记忆抽取和合并策略。

验收：

- 普通回复和主动回复都能影响关系、记忆和后续上下文。
- ended session 不能继续调用 AI。
- dismissed/expired/completed candidate 不能被旧 deep link 打开。

### Phase 5：动态和点赞回流

目标：动态不是展示墙，而是她的一天和私聊之间的回流入口。

交付：

- `FeedEngine`。
- `publishFeedFromEvent`。
- `likeFeedPost`。
- feed post 幂等和 likedAt/backflowMessageId。
- 动态入口 UI。

验收：

- 未开始事件和 dismissed 事件不能发布动态。
- 同事件动态不会重复发布。
- 同动态重复点赞不会重复私聊。
- 私聊回流也进入 TTS、Live2D、记忆和关系链路。

### Phase 6：TTS、口型和 Live2D fallback

目标：每条女主回复都有一个可观察的 presentation，而不是单独文字。

交付：

- `TTSAdapter` 和用户提供 API 的实现。
- `AudioAssetStore` 和本地缓存。
- `LipSyncController`。
- `PresentationOrchestrator`。
- `Live2DController` 和 fallback UI 状态。
- TTS 连接测试。

验收：

- 真实 TTS 合成能得到可播放音频和 duration/viseme。
- 播放开始后 Live2D 进入 speaking，结束后回 idle。
- TTS、缓存、播放或 Live2D 失败时，文字和状态仍然落库。

### Phase 7：设置、Debug 和真实冒烟

目标：让产品能用真实 key 被安全验证。

交付：

- 设置页 AI/TTS 草稿配置。
- AI/TTS 连接自检。
- 本地配置来源和 warning。
- `test:smoke:local` 隐藏输入。
- 无密钥 smoke 报告，包含结构化 coverageItems、每项对应的测试证据和无密钥 runtimeSummary。
- `test:smoke:report` 验证 AI+TTS 必需覆盖项全部 passed、coverage item 指向预期测试证据、runtimeSummary 完整且报告不含密钥形态。
- `test:smoke:deepseek` 覆盖普通回复和主动链路。
- `test:smoke:tts` 覆盖 TTS、音频、口型、Live2D fallback。

验收：

- `npm run test`、`npm run lint`、`npm run build` 通过。
- 真实 AI key 跑完整普通回复流。
- 真实 AI key 跑完整主动消息流。
- 真实 TTS key 跑一次合成、播放、口型和 Live2D fallback。
- 仓库扫描没有真实 key、token、app id、voice id。

## 9. 当前工程映射

当前 App 位于 `apps/galpet-mvp`。

主要模块：

- `src/domain`：核心类型、ID、错误脱敏。
- `src/storage`：本地存储抽象和实现。
- `src/ai`：OpenAI-compatible AI client、mock client、schema。
- `src/brain`：`LocalBrain`、`HerDayPlanner`、`ProactiveEngine`、`ProactiveScheduler`、`FeedEngine`、`MemoryExtractor`、`RelationshipPolicy`。
- `src/presentation`：TTS、音频缓存、播放、口型、presentation 编排。
- `src/live2d`：Live2D controller 和 fallback。
- `src/platform`：平台提示 envelope。
- `src/runtime`：本地运行配置。
- `src/memory-lab`：隔离真实链路诊断台；固定 case 只作为测试夹具，不能反向控制产品主流程，也不能保留绕过 `LocalBrain` 的独立模型请求路径。
- `tests`：单元、集成、UI、真实 smoke 入口。

开发优先级：

1. 先保证 `LocalBrain` 状态机和 AI schema 真实。
2. 再保证主动引擎不会骚扰、不会重复、不会提前剧透未来事件。
3. 再保证 TTS/Live2D 表现失败时不破坏消息闭环。
4. 最后打磨 UI、真实移动端容器和系统级通知。

## 10. 验收清单

产品验收：

- 用户一句真实输入能进入记忆，并在后续日程或回复中被引用。
- 她的一天由 AI 生成或复用本地有效事件，不靠固定 UI 路由。
- 主动联系由 `ProactiveEngine` 评分决定。
- 主动通知有 explanation。
- 用户可打开、忽略、选择、自由输入、结束主动会话。
- 结束或忽略后同一事件近期不重复打扰。
- 动态只能基于已发生且可发布事件生成。
- 点赞动态能触发私聊回流，并且幂等。
- 每条女主消息都有 presentation 记录。

工程验收：

- 核心模块都有单元或集成测试。
- UI 测试覆盖关键状态和失败文案。
- provider 错误和本地配置错误脱敏。
- local-first 数据刷新可恢复。
- mock 和真实 provider 边界清楚。
- Memory Lab 能证明被动回复和主动消息走真实 `LocalBrain` 链路，而不是另写一套演示流程或直连 provider 的沙盒引擎。
- `site-demo/` 里的历史资源不参与产品控制流。

真实冒烟验收：

- 用本机临时注入的真实 AI key 跑普通回复。
- 用本机临时注入的真实 AI key 跑主动消息链路。
- 用本机临时注入的真实 TTS key 跑合成、播放、口型和 Live2D fallback。
- smoke 报告逐项标记核心覆盖项状态和对应测试证据，并记录 AI provider/model/baseUrl 与 TTS cluster/endpoint 的无密钥运行摘要，但不包含 env 或密钥值。
- `npm run test:smoke:report` 能拒绝缺项、failed/not_started、错误 runLabel、缺失或错误测试证据、env 字段或密钥形态。
- 冒烟过程不把密钥写入仓库、命令历史、日志或 PromptLog。

## 11. 下一步开发建议

短期：

- 继续按 `docs/superpowers/plans/2026-06-09-galpet-real-core-loop-mvp.md` 的执行记录推进。
- 每补一个状态机边界，先写失败测试，再实现。
- 每次宣称真实链路可用前，重新跑测试、lint、build 和敏感信息扫描。
- 短期开发顺序固定为：状态机边界 -> AI/TTS provider 边界 -> presentation 回写 -> UI 可见解释；不先做演示动画或固定剧情包装。

中期：

- 接入用户最终提供的 TTS API，实现真实 provider adapter。
- 替换 fallback Live2D 为 PixiJS/Live2D renderer。
- 用移动端 WebView/Capacitor 验证音频播放、IndexedDB、触摸区域和竖屏布局。
- 参考 AIRI 和 Open-LLM-VTuber 做表现层拆分，参考 Dexie/Capacitor SQLite 做本地存储迁移，不把这些项目的业务模型照搬进 GalPet。

长期：

- 做系统通知、小组件和深链。
- 做记忆导出和迁移。
- 做更强的关系事件和预制关键节点，但仍由 AI 日程和主动引擎接入，不回到固定路线。
- 参考 VPet/Petto 做桌宠壳和桌面存在感；桌面壳只承载角色表现、触摸、通知和深链，不拥有产品脑控制权。
