# GalPet 真实核心闭环开发计划：AI 日程 + 主动发言

> **给执行代理:** REQUIRED SUB-SKILL: 实现本计划前使用 `superpowers:subagent-driven-development`，或在单代理执行时使用 `superpowers:executing-plans`。任务使用 `- [ ]` 复选框，执行时逐项勾选。

计划时间：2026-06-09，Asia/Shanghai。

版本结论：以本计划和 2026-06-09 15:09 之后整理出的产品结论为准。更早文档里偏 Demo、固定路线、固定剧情触发的内容，只能作为反例或素材参考，不能作为一期架构。

进度记录：

- 2026-06-09 18:43：`LocalBrain.tick()` 的日程规划输入已接入当前关系、长期记忆和近期对话；主动事件池不再从空白 route prompt 生成。
- 2026-06-09 18:52：`LocalBrain` 已把静默时段、最近主动候选、用户忽略记录传入 `ProactiveEngine`；App 内通知支持忽略并落库为 `dismissed`，下一次主动评分会计入 ignored penalty。
- 2026-06-09 18:57：运行配置和设置页已支持静默时段；保存后会重建 runtime 并把 quiet hours 传给 `LocalBrain`。
- 2026-06-09 19:03：普通聊天回复和主动会话续写已接入长期记忆、当前日程事件和当前时间；回复模型不再只看关系摘要和短消息历史。
- 2026-06-09 19:06：`LocalBrain.tick()` 会在新一轮日程/主动判断前维护本地时间状态，过期事件归档为 `done`，未打开主动候选标记为 `expired`。
- 2026-06-09 19:11：动态发布已按事件幂等化；`HerDayEvent` 会记录 `publishedFeedPostId/feedPublishedAt`，UI 只允许发布未发布事件。
- 2026-06-09 19:14：动态点赞回流已按 FeedPost 幂等化；`FeedPost` 会记录 `likedAt/backflowMessageId`，重复点赞复用第一次私聊回流。
- 2026-06-09 19:20：打开主动通知时如果 `generateProactiveSession` 失败，会记录 `PromptLog error`、刷新 Debug Panel，并保留候选为 `shown` 供用户重试。
- 2026-06-09 19:28：动态发布和点赞回流的 AI 失败会记录 `PromptLog error` 并刷新 UI；点赞已保存但私聊回流失败时，动态入口保持可重试。
- 2026-06-09 19:34：TTS adapter 抛异常时不会阻断消息呈现；`ReplyPresentation.voice.error` 会记录安全错误文本，Debug Panel 会显示 `voice error`。
- 2026-06-09 19:39：新增独立 `HerDayPlanner` 模块；`LocalBrain.tick()` 通过它生成 AI 日程，日程 prompt 和上下文组织不再藏在总编排方法里。
- 2026-06-09 19:43：新增独立 `FeedEngine` 模块；动态发布和点赞私聊回流的 AI prompt/context 从 `LocalBrain` 中移出，`LocalBrain` 只负责状态编排和持久化。
- 2026-06-09 19:47：新增独立 `ProactiveSessionBuilder` 模块；打开主动候选时的 AI 会话生成 prompt/context 从 `LocalBrain` 中移出。
- 2026-06-09 19:51：`MemoryExtractor` 已有独立测试；回复记忆 hint 会 trim、过滤空白并在同一回复内去重，再带证据消息落库。
- 2026-06-09 19:54：`RelationshipPolicy` 已有独立测试；模型只能建议 delta，数值限幅后由本地 affection/trust/familiarity 推导关系阶段。
- 2026-06-09 19:59：`ContextBuilder` 已有独立测试；普通回复上下文会保留 system/user/heroine 角色映射，并携带当前关系、长期记忆、今日事件和当前时间。
- 2026-06-09 20:04：`ProactiveEngine` 已有独立和核心集成测试；`planned` 日程在开始前 30 分钟可进入主动评估，但仍受静默、冷却、忽略和打扰风险约束。
- 2026-06-09 20:08：`LocalBrain.tick()` 会把维护后的已落库 live 日程和本轮 AI 新日程合并后交给主动引擎；本轮 AI 返回空数组不会让有效日程池凭空消失。
- 2026-06-09 20:14：`VolcengineHttpTTSAdapter` 已按火山/豆包 HTTP TTS 响应解析 `addition.duration` 和 `addition.frontend`，可把官方时间戳转成 `ReplyPresentation.voice.visemes`。
- 2026-06-09 20:18：`DeepSeekClient` 会容忍真实模型把 JSON 对象包在 fenced block/prose 中；提取出的对象仍必须通过对应 Zod schema。
- 2026-06-09 20:23：`PresentationOrchestrator` 会在音频播放结束后异步让 Live2D 回到 idle/fallback，不阻塞文字和 presentation 状态可用。
- 2026-06-09 20:28：App 舞台和 Debug Panel 已接入当前 Live2D fallback 状态；TTS 成功播放结束后的 idle 回切会在 UI 中可见。
- 2026-06-09 20:32：README 和 npm scripts 已补齐真实 API smoke 命令；DeepSeek 使用 `DEEPSEEK_API_KEY`/`VITE_DEEPSEEK_API_KEY`，TTS 使用 `VOLCENGINE_TTS_APP_ID`、`VOLCENGINE_TTS_TOKEN`、`VOLCENGINE_TTS_VOICE_TYPE`。
- 2026-06-09 20:42：App 启动会从本地存储恢复消息、日程、候选、动态、呈现和 PromptLog；刷新页面后 Debug Panel 会用已落库的主动候选解释“她为什么现在说话”。
- 2026-06-09 20:50：运行配置改为按 AI、TTS、主动设置三个子系统合并 env/local；只配置 env 静默时段不会覆盖浏览器本地保存的真实 AI/TTS key。
- 2026-06-09 20:56：新增 `DexieAudioAssetStore`；浏览器 IndexedDB 模式下 TTS 音频 bytes、duration 和 viseme 会按 message id 持久化，刷新后可复用缓存，避免重复合成。
- 2026-06-09 21:02：AI 配置新增 `baseUrl`；设置页、env、smoke 和 runtime 都可接 DeepSeek-compatible Chat Completion 网关，不再只能打默认 DeepSeek 地址。
- 2026-06-09 21:08：`VolcengineHttpTTSAdapter` 新增 timeout、retry 和网络错误降级；TTS 临时失败不会无限阻塞消息呈现，仍会回落到文本和 Live2D fallback。
- 2026-06-09 21:12：Phase 1-3 状态已回填为完成；真实外部 API smoke 只记录测试入口，未在仓库内保存或提交任何真实 key。
- 2026-06-09 21:18：设置页新增 AI/TTS draft 配置连接自检；用户可在本地验证真实 key/baseUrl/音色，不需要把密钥写入命令或仓库。
- 2026-06-09 21:25：新增 `PlatformAdapter/WebPlatformAdapter`；App 内主动通知由平台提示层从候选和事件映射，不再由 UI 直接选择通知候选。
- 2026-06-09 21:29：平台提示层新增 envelope/deepLink payload；Web App 内提示和后续移动端通知/小组件可复用同一主动候选入口。
- 2026-06-09 21:35：Debug Panel 新增最近 `PromptLog` 历史列表；可以同时看到日程规划、主动 teaser、回复、动态等调用轨迹，而不是只显示最后一次 AI 调用。
- 2026-06-09 21:42：真实 API smoke 覆盖增强；DeepSeek smoke 会跑事件驱动的 `tick -> proactive_teaser -> openProactiveCandidate -> proactive_session` 链路，TTS smoke 会验证真实合成结果进入播放接口并在播放结束后让 Live2D fallback 回到 idle。真实 key 实跑仍需通过本机环境临时注入完成。
- 2026-06-09 21:48：平台提示层新增结构化 `explanation`；App 内通知 envelope 会携带主动候选的事件、分数公式和因子，Debug Panel 优先读取该 envelope，而不是绕过平台层自己拼解释。
- 2026-06-09 21:58：新增 `ProactiveDecisionLog`；`LocalBrain.tick()` 会持久化本地主动引擎每次 candidate-ready/quiet-hours/no-event/no-eligible/AI-day-planning-failed 决策，刷新后 Debug Panel 仍能解释“为什么现在说/为什么没说”。
- 2026-06-09 22:09：`AIClient.extractMemories`、DeepSeek/Mock 实现和 `memoryExtractionOutputSchema` 已接入；普通聊天成功回复后会独立调用 AI 记忆抽取并记录 `memory_extraction` PromptLog，抽取失败不影响回复呈现。
- 2026-06-09 22:14：独立 `memory_extraction` 已覆盖主动会话续聊和动态点赞私聊回流；普通聊天、主动会话、动态回流三个成功角色回复入口共用同一套记忆抽取和失败降级。
- 2026-06-10 00:01：本地记忆保存新增合并策略；同 kind/summary 的长期记忆不会重复新增，会合并 evidenceMessageIds、保留更高 confidence 并更新 lastUsedAt。
- 2026-06-10 00:09：主动引擎新增 `recently_dismissed_event` 决策；用户忽略某个事件的主动通知后，同一事件在近期窗口内不会再次弹出，Debug Panel 会解释为 recently dismissed event blocked proactive contact。
- 2026-06-10 00:15：`LocalBrain.tick()` 新增同日有效日程复用；同一天已有成功日程规划且仍有 live `HerDayEvent` 时，后续 tick 复用本地日程做主动评估，不再每次重新调用 `planHerDay()`。
- 2026-06-10 00:20：同一事件已有 `shown/opened` 主动候选且带 teaser 时，后续 tick 会复用已有候选文案和生命周期状态，不再重复调用 `proactive_teaser` 改写同一条通知。
- 2026-06-10 00:30：新增 `test:smoke:local` 交互式真实 API 冒烟入口；本地 TTY 下隐藏输入 key，只把密钥传给子进程 env，不保存、不拼进命令参数。
- 2026-06-10 00:39：错误文本脱敏扩展到 Volcengine app id、token、voice type 和 TTS failed-result；外部 provider 把敏感字段回显时，也不会进入 UI 或 `ReplyPresentation.voice.error` 明文。
- 2026-06-10 00:46：用浏览器实跑 Web MVP 桌面首屏、开发 tick、App 内主动通知和打开主动会话路径；新增窄屏 Debug 面板单列 CSS 规则和测试，避免移动端分数公式挤压。
- 2026-06-10 00:52：`PresentationOrchestrator` 新增 Live2D renderer 和 audio player 异常降级；动作或播放失败不会阻断文字回复、语音状态和 presentation 落库。
- 2026-06-10 00:56：无 TTS key 状态文案改为“未配置真实 TTS：voice: skipped”，避免无语音配置被误解为正式产品静音。
- 2026-06-10 01:12：AI 运行配置新增 provider 维度；设置页、runtime、真实 AI smoke 和 env 支持 DeepSeek、Ark/豆包方舟与 custom OpenAI-compatible endpoint，Ark 默认走方舟 `/api/v3` chat completions。
- 2026-06-10 01:28：自动主动调度会从已落库的 `ProactiveDecisionLog` 恢复 lastRunAt 和下次运行时间；刷新页面不会把 cooldown 忘掉后重复触发 startup tick。
- 2026-06-10 01:34：重置本地产品状态会同时 reset 自动主动调度器，清空旧的 lastRunAt/nextRunAt，避免清数据后仍沿用旧 cooldown。
- 2026-06-10 01:39：手动 `开发 tick` 成功后会同步 hydrate 自动主动调度器；调试触发不会让 startup timer 立刻重复做一次主动评估。
- 2026-06-10 01:45：设置页切换 AI Provider 时会清理继承来的 DeepSeek 默认 model；切到 Ark/豆包方舟不会把 `deepseek-v4-flash` 默默带进真实方舟请求。
- 2026-06-10 01:50：`测试 AI 连接` 只使用当前草稿里的 model，不再从已运行 runtime 兜底；切到 Ark 且未填写模型时会停在缺少 model 校验，不会误发真实请求。
- 2026-06-10 01:54：保存运行配置后，设置页会同步显示归一化后的实际生效配置；例如 DeepSeek 空 model 保存后会回填默认 model，避免 UI 草稿和真实 runtime 脱节。
- 2026-06-10 01:57：AI/TTS 连接检测结果会随对应草稿字段变化而失效；测通后再改 key、model、baseUrl、app id、token 或音色，不会继续显示过期的“连接可用”。
- 2026-06-10 02:00：设置页新增 TTS Cluster 输入；本地测试 TTS 连接会使用草稿 cluster 发起 Volcengine/豆包请求，不再只能依赖 env 或默认 `volcano_icl`。
- 2026-06-10 02:06：TTS endpoint 进入 runtime/local/env/settings/smoke 全链路；Volcengine/豆包 TTS 网关可从设置页或 `VOLCENGINE_TTS_ENDPOINT`/`VITE_VOLCENGINE_TTS_ENDPOINT` 替换，不需要改源码。
- 2026-06-10 03:48：清除本地运行配置会同时清除 AI/TTS 连接检测结果；删除 key 后不会继续显示旧配置测出来的“连接可用”。
- 2026-06-10 03:51：保存运行配置后会重置 AI/TTS 连接检测结果；配置归一化或 env/local 合并后，旧草稿上的错误/成功状态不会继续误导用户。
- 2026-06-10 03:57：AI/TTS 连接检测新增 in-flight 版本保护；测试请求未返回时用户修改、保存或清除配置，旧请求结果不会覆盖当前“未测试”状态。
- 2026-06-10 04:02：本地运行配置损坏时会产生非敏感 warning 并在 UI 展示；用户不会在 key 或 localStorage 异常后被静默切回开发模拟模式。
- 2026-06-10 04:06：OpenAI-compatible AI 客户端错误文案使用实际 provider label；Ark/custom 返回坏 JSON 或 schema 错误时不再误报 DeepSeek，baseUrl 尾斜杠会被归一化。
- 2026-06-10 04:08：Volcengine/豆包 TTS 返回成功码但音频不是合法 base64 时会返回 `failed` 结果；文本回复、Debug 和 Live2D fallback 不会被底层解码异常打断。
- 2026-06-10 04:12：真实 smoke helper 与 runtime 的 AI env 解析对齐；`AI_PROVIDER=deepseek` 搭配通用 `AI_API_KEY/AI_MODEL/AI_BASE_URL` 会跑 DeepSeek smoke，不会误判成 custom，并补齐 TTS endpoint env 示例。
- 2026-06-10 04:14：TTS 配置来源计算纳入 cluster；本地 key + env cluster 这类真实混合配置会显示为“混合 TTS 配置”，不会误报成本地配置。
- 2026-06-10 04:17：TTS 成功后如果本地音频缓存或口型构建失败，`PresentationOrchestrator` 会回落为 failed voice + idle Live2D；文字回复和 presentation 落库不被浏览器缓存异常打断。
- 2026-06-10 04:20：读取本地音频缓存失败会按 cache miss 处理并继续 TTS 合成；刷新后 IndexedDB 单次读异常不会阻断真实回复呈现。
- 2026-06-10 04:22：音频播放器启动抛错时会立即把 Live2D 回切到 idle/fallback；ready voice 可落库，但角色不会卡在说话口型。
- 2026-06-10 04:26：OpenAI-compatible AI HTTP 错误会读取 provider 返回的 code/message 或文本详情并先脱敏再展示；真实模型名、权限、参数错误更容易诊断，回显 key 不会泄露。
- 2026-06-10 04:30：Volcengine/豆包 TTS HTTP 错误会读取 provider 返回的 code/message 或文本详情并先脱敏再展示；音色、权限、参数错误更容易诊断，回显 token/app id/voice id 不会泄露。
- 2026-06-10 04:39：主动会话状态机新增核心层保护；结束后的 session 不能再通过 choice/free input 触发 AI，dismissed/expired 候选不能被旧 deep link 打开，已打开候选会复用已有 active session。
- 2026-06-10 04:39：普通聊天和主动会话自由输入新增核心层空白文本拒绝；空消息不会落库、不会调用 AI，也不会创建关系或 PromptLog 噪声。
- 2026-06-10 04:43：主动候选 dismiss 和主动会话 end 新增幂等保护；旧通知忽略动作不能把已打开候选改成 dismissed，重复 dismiss/end 不会覆盖第一次动作时间。
- 2026-06-10 04:49：主动会话结束时对应候选会进入 `completed` 终态；旧 deep link 不能重新打开已完成候选，平台提示层不再残留不可打开/不可忽略的 opened 通知。
- 2026-06-10 04:53：主动引擎新增 `recently_completed_event` 阻断；同一日程事件刚完成主动会话后，事件仍在时间窗内也不会立刻重复弹主动消息。
- 2026-06-10 05:00：动态发布新增核心层和 UI 门槛；未开始的 planned 事件、已 dismissed 的日程事件不能提前生成动态，避免动态流变成未来剧情预告按钮。
- 2026-06-10 05:14：App 从本地存储恢复快照时会稳定排序会话消息和动态流；刷新后普通回复、主动会话和动态回流不会因为 IndexedDB 主键顺序导致时间线错乱。
- 2026-06-10 05:17：App 刷新后当前 presentation 会从最新带 `presentationId` 的消息反查，不再用 presentation 表自然顺序；最后一条回复的 TTS 状态和 Live2D fallback 状态不会恢复成旧消息的表现。
- 2026-06-10 05:20：Debug Panel 刷新后会按时间选择最新 `PromptLog` 和 `ProactiveDecisionLog`；AI 调用状态、错误信息和“为什么说/为什么没说”不会被 IndexedDB 主键顺序带回旧日志。
- 2026-06-10 05:23：平台提示层选择 App 内通知时优先展示仍可操作的 `shown` 候选；只有没有待打开通知时才保留 `opened` 状态提示，避免已打开提示挡住新的主动消息。
- 2026-06-10 05:27：主动候选列表展示新增状态优先级；`shown/candidate` 这类仍可处理的入口会排在 `opened/completed/dismissed/expired` 前面，刷新后旧候选不会压住当前可打开的主动消息。
- 2026-06-10 05:30：主动会话列表展示会把 active 会话排在 ended 会话前，并在同状态内按创建时间新到旧排序；刷新后用户看到的会话顺序与自由输入实际进入的会话保持一致。
- 2026-06-10 05:35：Volcengine/豆包 TTS 请求会带上官方 frontend 时间戳参数 `with_frontend` 和 `frontend_type`；真实合成返回 `addition.frontend` 后才能稳定进入 Live2D 口型帧，而不是只播放一段没有口型数据的音频。
- 2026-06-10 05:41：`ReplyPresentation.voice` 新增播放层状态；TTS 合成 ready 但浏览器自动播放 blocked/failed 时，Debug Panel 会显示 `audio playback` 和脱敏错误，刷新恢复也不会把 Live2D 重新置为说话口型。
- 2026-06-10 05:44：刷新恢复时把已持久化的 `voice.playback` 视作历史播放记录；即使旧状态是 `playing`，也不会在没有真实音频播放的情况下让 Live2D fallback 重新进入 speaking/audio。
- 2026-06-10 05:49：Live2D speaking motion 新增本地策略模块；AI 返回的 `motionHint` 和旧 presentation 里的 `speakingMotion` 都只作为提示，最终执行动作必须落在本地白名单或按表情兜底，避免模型/旧状态直接执行任意动作名。
- 2026-06-10 05:53：AI 输出 schema 新增本地数组上限；回复记忆候选、结构化记忆、日程事件、事件 tags/anchors/media intents、主动会话开场/选择/媒体/表现 hints 和动态媒体都会截断到产品可控规模，避免真实模型过量输出拖垮 UI、存储或 TTS 队列。
- 2026-06-10 05:56：AI 输出 schema 会按 `id` 去重日程事件和主动会话选择项，保留第一个出现的版本；重复 `event.id` 不会覆盖本地事件，重复 `choice.id` 不会污染按钮 key 或点击回流路由。
- 2026-06-10 06:01：AI 输出 schema 新增字符串 trim/长度上限；回复文本、TTS 文本、记忆摘要、日程标题/摘要/tags/anchors、主动开场/按钮/媒体描述/表现 hints 和动态文本都会先收敛到本地可控长度，再进入 UI、存储和语音合成。
- 2026-06-10 06:04：AI 日程输出会先过滤 `timeWindow.end <= timeWindow.start` 的事件，再去重和截断；倒置或零长度时间窗不会进入 `ProactiveEngine`、动态发布或本地事件池。
- 2026-06-10 06:10：`LocalBrain` 保存和复用 AI 日程时会过滤到当前规划日重叠的 live 事件；模型返回完整属于昨天或明天的事件不会污染今天的本地日程池、主动候选或 Debug 事件计数。
- 2026-06-10 06:13：AI 日程事件的 tags、memoryAnchors 和 mediaIntents 会先 trim 并过滤空白提示项；真实模型夹带空 tag、空记忆锚点或空素材描述时，不会让整次日程规划失败，也不会把空提示落库。
- 2026-06-10 06:17：普通回复的 memoryCandidateHints、主动会话的开场行/选择肢/媒体/表现 hints 会先 trim 并过滤空白噪声；真实模型夹带空记忆 hint、空按钮、空媒体描述或空表现 hint 时，不会让可用回复/主动会话失败，也不会把空 UI 元素落库。
- 2026-06-10 06:21：AI 输出里的可选数组缺失时会落到空数组：记忆抽取空结果、空日程计划、事件 tags/memoryAnchors/mediaIntents、主动会话 choices/media/expressionHints/voiceStyleHints、动态 media 都不会因为模型省略 `[]` 而失败；正文、开场和事件核心字段仍保持必填。
- 2026-06-10 06:24：普通回复上下文新增消息历史上限，只带最近 16 条 stored messages；配合已有记忆 12 条、日程 8 条上限，长期聊天不会把全量历史无限塞进每次模型请求。
- 2026-06-10 06:28：`ContextBuilder` 选取最近上下文时不再相信存储列表自然顺序；普通回复和日程规划都会按消息 `createdAt`、记忆 `lastUsedAt ?? createdAt`、日程 `timeWindow.start` 排序后再取最近窗口，恢复快照或 IndexedDB 返回乱序时也不会把旧上下文误塞给模型。
- 2026-06-10 06:31：`ContextBuilder` 发给模型的历史消息文本新增单条 1000 字符上限；普通回复和日程规划仍保留原始本地消息，但 prompt 中不会因为一次超长粘贴或历史长文无限膨胀。
- 2026-06-10 06:34：`ContextBuilder` 发给模型的结构化本地上下文新增旧数据裁剪；记忆 summary、evidenceMessageIds，日程 title/summary/tags/memoryAnchors 都会在 prompt payload 中限长/限量，历史版本或手工导入的异常数据不会撑爆普通回复或日程规划请求。
- 2026-06-10 06:38：普通回复的 `relationshipDeltaSuggestion` 会对真实模型给出的越界数值和数字字符串做本地收敛；例如 12、-99 或 `"7"` 不会让整条可用回复失败，最终关系变化仍由 `RelationshipPolicy` 二次限幅和本地推导。
- 2026-06-10 06:42：OpenAI-compatible AI 响应兼容 `message.content` 为 text parts 数组的形态；Ark/自定义网关把 JSON 文本包在 `{ type: "text", text }` 里时，回复、日程和主动链路仍会进入同一套 JSON/schema 校验。
- 2026-06-10 06:45：Volcengine/豆包 TTS 成功响应兼容数字字符串；`code: "3000"`、`data.duration: "1260"` 这类网关漂移不会被误判为失败，duration 会统一归一化后进入音频缓存、口型和 Live2D 表现链路。
- 2026-06-10 06:49：设置页把 AI API Key、TTS App ID、TTS Token、TTS Voice Type 都作为密码输入处理；配置、连接测试和状态栏继续可用，但真实 provider 凭据不会在本地表单中默认明文展示。
- 2026-06-10 06:54：真实 smoke runner 的每个子进程改为只注入本 run 所需 provider env；AI smoke 不携带 TTS token，TTS smoke 不携带 AI key，且执行前会剥离 inherited env 中的已知敏感 provider 变量再注入当前 run env。
- 2026-06-10 06:58：`VolcengineHttpTTSAdapter` 会在构造阶段归一化空白 endpoint 和 cluster；直接传入空字符串或空格时回退到官方默认 TTS endpoint 与 `volcano_icl`，避免真实语音合成请求打到空 URL 或空 cluster。
- 2026-06-10 07:01：真实 smoke 子进程会清理 inherited env 中所有已知 AI/TTS provider 配置变量，不只清理密钥；旧的 `AI_MODEL`、`VITE_AI_PROVIDER`、`AI_BASE_URL`、TTS cluster/endpoint 等不会串进当前 DeepSeek/Ark/TTS run。
- 2026-06-10 07:06：`DeepSeekClient` 会在构造阶段归一化空白 baseUrl；直接传入空字符串或空格时回退到默认 DeepSeek Chat Completion 地址，避免真实 OpenAI-compatible 请求拼成空 URL。
- 2026-06-10 07:08：README 已补充 `test:smoke:local` 的 provider env 隔离说明；AI smoke/TTS smoke 分别只注入当前 run 所需配置，并清理父进程遗留的已知 AI/TTS 配置变量。
- 2026-06-10 07:14：音频已开始播放后如果 `ended` 阶段失败，`PresentationOrchestrator` 会把 `voice.playback` 更新为脱敏 `failed`、回切 Live2D idle，并通过 App runtime 写回 presentation 与刷新 Debug Panel；播放中途失败不会长期停在 `playing`。
- 2026-06-10 07:18：音频正常播放结束后会把 `voice.playback` 从 `playing` 更新为 `ended` 并写回 presentation；Debug Panel 和刷新恢复不再误显示历史语音仍在播放。
- 2026-06-10 07:23：`VITE_AI_PROVIDER` 显式配置为非法值时会产生非敏感 warning，并忽略这组 AI env key/model/baseUrl；错误 provider 不会被静默归一化成 DeepSeek 后误发真实请求。
- 2026-06-10 07:26：浏览器本地配置里的 `ai.provider` 如果是非法值，会产生非敏感 warning 并只忽略本地 AI key/model/baseUrl；TTS 和静默时段等其他本地设置继续保留，避免坏 provider 静默误路由真实请求。
- 2026-06-10 07:29：真实 smoke helper 会校验显式 `AI_PROVIDER`；非法 provider 会报告安全的缺失项并停止规划 AI smoke，不会再根据 Ark/DeepSeek/custom key 自动推断到另一条真实网关。
- 2026-06-10 07:37：直跑 `test:smoke:deepseek` 已复用安全 AI smoke env 解析；显式 `AI_PROVIDER` 非法时会在本地失败并停止，不会绕过 helper 后误用真实 Ark/DeepSeek/custom 凭据。
- 2026-06-10 07:41：直跑 AI smoke 时，`custom` provider 必须同时有 model 和 baseUrl；只有通用 `AI_API_KEY` 时不会落到底层 DeepSeek 默认网关，避免真实 key 误发。
- 2026-06-10 07:45：App 运行时也复用 AI 可用性规则；`custom` provider 缺少 baseUrl 时不会进入真实 AI 模式，设置页连接检测会要求填写 AI Base URL，不会暗中打到 DeepSeek 默认入口。
- 2026-06-10 07:49：音频缓存 store 会追踪自己生成的 `blob:` URL；清理内存/IndexedDB 音频缓存或关闭 Dexie store 时会 revoke 对象 URL，避免真实长会话反复合成和恢复音频后泄漏浏览器内存。
- 2026-06-10 07:54：App runtime 卸载或切换时会关闭音频缓存和存储资源；已合成语音产生的对象 URL 会在退出时释放，Dexie 连接也不再长期悬挂。
- 2026-06-10 07:58：重置本地产品状态会同步清空当前 Live2D fallback 运行态；消息、presentation、音频和日程清空后，舞台不会继续残留上一条回复的表情/动作。
- 2026-06-10 08:03：播放已开始但用户随后重置本地状态时，旧音频的 `ended/error` 回调只会更新仍存在的 presentation；已被 reset 清掉的旧回复不会被 playback settled 重新写回 Debug 或舞台。
- 2026-06-10 10:11：播放已开始但用户随后重置本地状态时，旧音频的 `ended/error` 回调不会再执行旧 Live2D idle 回切；舞台保持 reset 后的空闲状态，不会被上一条回复的表情重新污染。
- 2026-06-10 10:16：保存或清除运行配置导致 runtime 切换时，会释放当前 Live2D 运行态并回到已落库 presentation 的安全 idle 表现；旧语音播放中的 speaking motion 不会跨配置切换残留。
- 2026-06-10 10:21：普通聊天、主动动作、动态等产品动作 in-flight 时会禁用并拒绝保存/清除运行配置；真实 AI/TTS 请求未收尾前不会中途切换 runtime，避免旧结果和新配置状态交叉。
- 2026-06-10 10:26：自动主动调度 tick in-flight 时也会禁用并拒绝保存/清除运行配置；后台日程规划或主动评估正在调用真实 AI 时，不会被用户配置切换打断成旧 runtime/新配置交叉状态。
- 2026-06-10 10:32：自动主动调度 tick in-flight 期间如果用户暂停自动调度，scheduler 运行态会在 effect cleanup 时释放；旧请求返回后不会刷新已取消的调度结果，运行配置按钮也不会永久卡在禁用状态。
- 2026-06-10 10:37：暂停自动调度时如果旧 tick 的真实 AI 请求仍未返回，运行配置按钮会继续保持禁用；只有旧请求真正 settle 且 scheduler 不再 in-flight 后才释放配置切换锁，避免暂停瞬间切换 runtime。
- 2026-06-10 10:42：普通聊天、主动动作、动态或自动调度 in-flight 时，AI/TTS 连接检测也会被禁用并在函数内拒绝；真实 provider 请求未收尾前不会额外发起诊断请求抢占同一套本地配置。
- 2026-06-10 10:48：AI/TTS 连接检测自身 in-flight 时也会禁用保存/清除配置和前台产品动作；诊断请求未收尾前，用户不能并发发送聊天、开发 tick、打开主动会话、发布动态等真实 provider/state 写入动作。
- 2026-06-10 10:54：AI/TTS 连接检测 in-flight 时，自动主动调度 startup/interval tick 会跳过并显示 busy；诊断请求未收尾前不会由后台调度再发起第二个真实 AI 请求。
- 2026-06-10 10:59：连接检测的实际 in-flight 请求和 UI 显示状态分离；用户修改草稿把检测状态重置成“未测试”后，旧诊断请求未 settle 前仍会保持配置/产品动作/自动调度锁，避免隐藏并发真实 provider 请求。
- 2026-06-10 11:05：AI/TTS 连接检测入口新增同步 in-flight ref guard；同一事件窗口内连续点击测试按钮也只会发出一个真实 provider 诊断请求，不依赖下一次 React 渲染才锁住入口。
- 2026-06-10 11:11：重置本地产品状态会避开后台自动调度和连接检测 in-flight；真实 AI/TTS 请求未收尾前不会清空本地状态，避免旧 tick 或诊断请求与 reset 后快照交叉。
- 2026-06-10 11:15：后台自动主动调度 in-flight 时会禁用并拒绝前台产品动作；日程规划或主动评估正在调用真实 AI 时，用户不能同时发送聊天、开发 tick、打开主动会话或写入动态状态。
- 2026-06-10 11:21：前台产品动作新增同步 busy guard；同一事件窗口内双击发送也只会发起一条真实 AI 回复链路，聊天、开发 tick、主动会话和动态写入入口共用同一把产品动作锁。
- 2026-06-10 11:25：保存/清除运行配置入口新增 ref 级 mutation guard；同一事件窗口内刚启动真实产品动作、后台调度或连接检测时，也不能切换 runtime 或改写本地配置。
- 2026-06-10 11:29：AI/TTS 连接检测入口复用 ref 级 mutation guard；同一事件窗口内刚启动聊天等产品动作时，不会再并发发起 provider 诊断请求。
- 2026-06-10 11:34：`test:smoke:local` 会在执行前打印无密钥覆盖清单；用户实跑时可直接核对 AI 结构化回复、普通聊天、日程/主动会话，以及 TTS 合成、缓存、口型、播放和 Live2D idle 回切是否进入真实 smoke。
- 2026-06-10 11:46：`test:smoke:local` 会在结束或失败时写入无密钥 JSON 报告；报告只含覆盖项、run label、命令、状态、exit code 和时间，不记录 env/key/token/app id/voice id。
- 2026-06-10 11:52：真实 smoke 报告会区分 `failed` 和 `incomplete`；如果前一个 run 失败导致后续 AI/TTS run 未启动，报告会把未启动 run 标为 `not_started`，避免误读为完整实跑。
- 2026-06-10 12:02：女主人格进入 local-first runtime config；设置页和 `VITE_GALPET_HEROINE_*` 可配置名字、人格摘要、说话风格，并注入普通回复、AI 日程、主动会话、动态和点赞回流上下文。
- 2026-06-10 12:11：长期记忆进入产品可见面；App 会展示已抽取记忆、confidence 和证据消息，用户可追溯她到底从哪段真实互动里记住了内容。
- 2026-06-10 12:20：Memory Panel 新增单条记忆删除；用户可以让她忘记某条长期记忆，源聊天保留，但该记忆和消息上的关联 id 会从后续上下文中移除。
- 2026-06-10 12:25：聊天消息会显示仍有效的相关记忆摘要；回复和记忆之间的关联在对话区可见，已删除或缺失的记忆引用会被过滤。
- 2026-06-10 12:32：新增“她今天”面板；产品界面会展示已落库 AI 日程事件的状态、时间窗、主动欲望、打扰风险和媒体意图，主动消息来源不再只藏在 Debug Panel。
- 2026-06-10 12:36：动态流开始展示 AI 生成的 `FeedPost.media`；text/link/image 媒体描述会随动态可见，而不是只落库正文。
- 2026-06-10 12:42：新增关系面板；真实互动更新后的 `RelationshipState` 会在产品界面展示阶段、affection、trust、familiarity 和 mood，不再只藏在 Debug Panel。
- 2026-06-10 12:47：聊天消息开始回显 `ReplyPresentation` 表现结果；每条角色回复会展示语音 provider/status、Live2D 表情/动作和口型来源，普通聊天、主动会话和动态回流不再只是 Debug 里可见的表现链路。
- 2026-06-10 12:52：主动会话视图里的 AI 开场消息也会回显 `ReplyPresentation` 表现结果；用户打开主动提示后，开场台词的语音、动作和口型状态在会话面板内可见。
- 2026-06-10 12:56：输入框新增当前发送目标状态；普通聊天和主动会话自由输入的上下文在产品界面可见，结束主动会话后状态会回到普通聊天。
- 2026-06-10 13:01：主动候选区新增主动评估状态卡；产品界面会展示当前 tick 或最近 `ProactiveDecisionLog` 的 reason、候选事件、score/risk 或无候选 diagnostics，让“为什么说/为什么没说”不再只藏在 Debug Panel。
- 2026-06-10 13:07：新增链路证据面板；产品界面会从 `PromptLog` 和 `ReplyPresentation` 回显 day planning、proactive teaser/session、feed、reply、memory extraction、presentation 和 voice 的实际运行状态，避免核心闭环只靠口头验收。
- 2026-06-10 13:18：消息级语音重播接入 presentation 链路；ready 语音会从本地音频缓存取 fresh URL 重新播放，并再次驱动 Live2D speaking/idle 状态和 `voice.playback` 落库。
- 2026-06-10 13:24：历史 skipped/failed 语音新增补生成入口；用户后来配置真实 TTS 后，可以对旧角色消息复用原文本和表现 hint 生成语音、口型和 Live2D 播放状态，而不是重新跑 AI 回复。
- 2026-06-10 13:32：“她今天”事件新增用户否决入口；忽略事件会把 `HerDayEvent` 持久化为 `dismissed`，终止同事件未打开主动候选和动态发布入口，并防止下一次 AI 日程规划把同 id 事件覆盖回 active。
- 2026-06-10 14:54：“她今天”事件新增指定事件发布动态入口；用户可以从具体 `HerDayEvent` 触发 `publishFeedFromEvent(eventId)`，动态不再只能由全局按钮默认选择第一个可发布事件。
- 2026-06-10 15:00：“她今天”事件开始展示已解析记忆来源；删除长期记忆时会同步移除消息关联和 `HerDayEvent.memoryAnchors`，避免已忘记内容继续进入后续上下文。
- 2026-06-10 15:05：主动会话 choice 新增核心层一次性消费；`ProactiveSession.usedChoiceIds` 会阻止重复选择再次保存用户消息或调用 AI，UI 中已选按钮会同步禁用。
- 2026-06-10 15:09：打开主动候选时新增背后 `HerDayEvent` 终态校验；旧通知/deep link 指向 dismissed 事件会终止为 dismissed，指向 done 事件会终止为 expired，不会生成主动会话或调用 AI。
- 2026-06-10 15:12：`WebPlatformAdapter` 只会把背后事件仍是 active/planned 的 shown/opened 候选映射成 App 内提示；刷新恢复出的 dismissed/done 旧事件不会继续露出残留通知。
- 2026-06-10 15:16：主动候选列表的打开入口也会按背后 `HerDayEvent` 状态禁用；恢复出的 terminal/missing event 旧候选可以作为历史状态展示，但不能从 UI 再触发核心打开动作。
- 2026-06-10 15:19：主动候选列表排序新增可操作性优先级；真正可打开的 live 候选会排在恢复出的 stale shown 历史候选前，避免旧通知靠时间更新压住当前入口。
- 2026-06-10 15:28：主动会话续写新增背后事件终态保护；dismissed/done 事件上的 choice/free input 会结束 session、终止 candidate，并在保存用户消息或调用 AI 前拒绝。用户从“她今天”忽略已打开事件时，同事件 active 主动会话会立即 ended，composer 回到普通聊天。
- 2026-06-10 15:36：长期记忆删除进入 `LocalBrain.forgetMemory()` 核心方法；删除记忆会同步清理消息 `relatedMemoryIds` 和 `HerDayEvent.memoryAnchors`，UI 不再直接改业务状态。`ProactiveEngine` 新增 `relationship_stage_blocked`，会识别 `stage:acquaintance/friend/close` 等事件 tag，关系未达标时不会触发过亲近的主动消息。
- 2026-06-10 15:43：`LocalBrain.forgetMemory()` 会同步清理 `ProactiveSession.openingMessages` 里的嵌入消息记忆引用，避免用户删除长期记忆后，主动会话副本仍携带已忘记的 `relatedMemoryIds`。
- 2026-06-10 15:47：`dismissHerDayEvent()` 新增终态幂等保护；旧 UI/deep link 对已 `done` 的事件执行忽略时，不会把完成历史改写成 `dismissed`，只会结束同事件残留 active session，并把未终止候选按 done 过期。
- 2026-06-10 15:51：`openProactiveCandidate()` 在复用已有 active session 前会先校验背后 `HerDayEvent` 是否仍有效；旧通知/deep link 指向 done/dismissed 事件时，会结束残留 session、终止 candidate，并拒绝复用主动会话。
- 2026-06-10 15:55：`LocalBrain.tick()` 的时间维护阶段会在日程过期归档为 `done` 时，同步过期同事件 candidate 并结束同事件 active proactive session，避免 UI 保留可续聊 session 但核心下一句因事件 done 而拒绝。
- 2026-06-10 15:58：`LocalBrain.tick()` 的时间维护会把已过期事件上的 `opened` 孤儿候选也过期；即使 session 缺失或已被清理，旧候选也不会继续以 opened 状态残留在候选列表或平台入口里。
- 2026-06-10 16:02：`dismissProactiveCandidate()` 会先按背后 `HerDayEvent` 终态归类旧忽略动作；已 `done` 事件上的 `shown/candidate` 旧通知会过期为 `expired`，不再误记为用户 `dismissed` 或污染 ignored history。
- 2026-06-10 16:08：`dismissProactiveCandidate()` 对背后 `HerDayEvent` 已缺失的旧候选会归档为 `expired`；真实存在事件上的忽略仍会记为 `dismissed`，但数据残留不会污染主动引擎的 ignored history。
- 2026-06-10 16:11：`openProactiveCandidate()` 对背后 `HerDayEvent` 已缺失的旧 deep link 会归档候选为 `expired`，并结束同候选残留 active session；不会继续生成或复用主动会话。
- 2026-06-10 16:16：主动会话 choice/free input 会把背后 `HerDayEvent` 已缺失的 session 结束，并把对应 candidate 过期；不会保存用户消息、消耗 choice、调用 AI 或写入 PromptLog。
- 2026-06-10 16:20：`endProactiveSession()` 只有在背后 `HerDayEvent` 仍是 live 时才把 candidate 标记为 `completed`；terminal/missing 事件上的旧结束动作会归档为 dismissed/expired，不污染 recently completed history。
- 2026-06-10 16:24：Feed UI 会禁用背后 `HerDayEvent` 已缺失的恢复动态点赞入口；旧动态可作为历史展示，但不会给用户一个无法生成真实 feed_backflow 的假入口。
- 2026-06-10 16:28：新增 `memory-lab` 候选记忆实验模块；自然语言只触发可解释记忆候选和关系阶段封锁，不把角色圣经改成固定剧情路线。
- 2026-06-10 16:29：新增 `MemoryLab` 自由输入沙盒页面；快捷样例只回填输入框，候选和 payload 仍由自然语言召回与关系门槛决定。
- 2026-06-10 16:32：`memory-lab` engine 明确导出页面与 DeepSeek adapter 共用的类型、人物卡、关系阶段标签和 turn payload；测试态与生产 build 使用同一套接口。
- 2026-06-10 16:36：`MemoryLab` 页面文案改为 provider-neutral 的 AI/OpenAI-compatible 口径；内部记忆沙盒不再把真实链路描述成 DeepSeek-only。
- 2026-06-10 16:42：`MemoryLab` OpenAI-compatible 请求在 Base URL 为空时会本地拒绝且不调用 `fetch`；Ark/custom key 不会因空配置误发到 DeepSeek 默认地址。
- 2026-06-10 16:46：`MemoryLab` provider HTTP 错误会解析 code/message 并在抛出前脱敏；provider 回显 key/token 形态时不会进入异常 message 明文。
- 2026-06-10 16:51：`MemoryLab` 在没有已保存可用 runtime AI 配置时使用通用 `OpenAI-compatible AI` 错误归因；用户手填 Ark/custom Base URL 不会被误报为 DeepSeek 失败。
- 2026-06-10 16:54：`MemoryLab` 在没有已保存可用 runtime AI 配置时不再预填 DeepSeek Base URL；手填 Ark/custom key 前必须显式填写 endpoint，避免默认端点误路由。
- 2026-06-10 17:00：`MemoryLab` 在已有已保存 DeepSeek 配置后，如果用户手动改写 API key、model 或 Base URL，会把本轮沙盒请求归因为通用 `OpenAI-compatible AI`；手动切到 Ark/custom endpoint 的失败不再误报 DeepSeek。
- 2026-06-10 17:04：Volcengine/豆包 TTS 的 `reqid` 会从 adapter 结果透传进音频缓存和 `ReplyPresentation.voice.requestId`；真实合成成功或失败后，Debug/UI/落库表现都能保留可排障的 provider 请求 ID。
- 2026-06-10 17:12：DeepSeek/Ark/OpenAI-compatible AI HTTP 错误会读取 `x-request-id`/`x-tt-logid` 等响应头并进入 `AIRequestError.requestId` 与 PromptLog error；真实接入失败可拿 provider 请求 ID 排障，疑似密钥形态仍会被脱敏。
- 2026-06-10 17:16：Volcengine/豆包 TTS 的 timeout、HTTP error、坏响应等 failed result 不再丢弃本次 `reqid`；失败语音也会进入 `ReplyPresentation.voice.requestId`，方便真实语音接入失败后定位 provider 日志。
- 2026-06-10 17:22：`MemoryLab` 传记库扩展为 24 条编年体候选记忆，并将 AI 设置默认收起为“使用主应用 AI 配置”，需要手动接 Ark/custom 时再临时覆盖；MemoryLab OpenAI-compatible HTTP 错误也会读取 provider request id。
- 2026-06-10 17:25：`MemoryLab` build 修复为内部 `MemoryLabMemory` 和发给模型的 `MemoryLabPromptMemory` 分离；触发词继续只用于本地自然语言召回，不作为完整记忆字段要求进模型 payload。
- 2026-06-10 17:30：动态点赞回流新增 dismissed 背后事件保护；已被用户否决的 `HerDayEvent` 即使残留旧动态，也不会从 feed 绕回 AI 私聊回流，UI 同步禁用点赞入口。
- 2026-06-10 17:35：App 自动主动调度只在真实 AI runtime 下启动；无 key 的 `development-mock` 仅保留显式“开发 tick”，不会在启动 10 秒后自动生成模拟日程或主动候选。
- 2026-06-10 17:43：`PromptLog` 新增结构化 `requestId`；真实 AI HTTP 失败时 provider request id 会独立落库，并在 Debug Panel 和最近 PromptLog 列表中显示，错误文本继续脱敏。
- 2026-06-10 17:47：链路证据面板会把带 `requestId` 的 PromptLog 显示为 `status / req ...`；真实 AI 接入失败时，产品可见证据和 Debug Panel 都能直接拿 provider request id 排障。
- 2026-06-10 17:54：`PromptLog` 新增 `durationMs`；普通回复、AI 日程、主动 teaser/session、动态、点赞回流和独立记忆抽取都会记录真实 elapsed 耗时，并在链路证据与最近 PromptLog 列表显示。
- 2026-06-10 18:05：`MemoryLab` 已从独立记忆 Demo 收敛为隔离真实链路诊断台；被动回复、主动 tick、打开主动候选和主动续聊都走同一套 `LocalBrain`/`ProactiveEngine`/`PromptLog`/AI schema，页面只展示分层上下文、AI 调用、request id 和 duration 证据，不再提供导入或手填 key 的假流程。
- 2026-06-10 18:09：移除 `MemoryLab` 旧的独立 selector engine 和直连 OpenAI-compatible 请求路径；新增 real-chain boundary 测试，防止调试台重新出现绕过 `LocalBrain` 的模型请求或导入/key hook。
- 2026-06-10 18:12：真实 smoke 报告新增结构化 `coverageItems`；本机实跑后可逐项看到 structured reply、LocalBrain 普通回复、AI 日程、主动 teaser/session、TTS 合成、音频缓存、口型、播放接口和 Live2D idle fallback 的 passed/failed/not_started 状态，报告仍不写入 env 或密钥值。
- 2026-06-10 18:17：新增 `test:smoke:report`；真实 smoke 完成后可用机器检查报告是否完整覆盖 AI+TTS 必需项、是否全部 passed、是否没有 `env` 字段或密钥形态。
- 2026-06-10 18:21：README 的 `memory-lab` 架构说明同步为真实链路诊断台，新增文档边界测试，防止重新把 Memory Lab 描述成候选记忆实验层或独立 payload demo。
- 2026-06-10 18:27：runtime 新增无密钥运行摘要，设置页会展示 AI provider/model/baseUrl、TTS cluster/endpoint、静默时段和人格来源，方便真实 smoke 前后核对实际运行目标，同时不输出 apiKey/token/appId/voiceType 字段或值。
- 2026-06-10 18:33：真实 smoke JSON 报告新增无密钥 `runtimeSummary`，记录 AI provider/model/baseUrl 和 TTS cluster/endpoint；`test:smoke:report` 会拒绝缺失或不完整的 runtime summary，同时继续拒绝 env 字段和密钥形态。
- 2026-06-10 18:36：`test:smoke:report` 会校验每个 coverage item 的 runLabel 归属；AI 覆盖项必须挂在 AI run，TTS 覆盖项必须挂在 TTS run，避免错误报告把 coverage item 全部标 passed 但归属到错误 provider。
- 2026-06-10 18:41：真实 smoke `coverageItems` 新增测试证据字段，记录每个覆盖项对应的 smoke 测试文件和测试名；`test:smoke:report` 会拒绝缺失或指错测试证据的 coverage item，避免报告覆盖项和实际测试文件漂移。
- 2026-06-10 20:39：干净 `/product.html` 产品入口接入消息级语音重播和历史 skipped/failed 语音补生成；操作复用真实 `AudioAssetStore`、`AudioPlayer`、`PresentationOrchestrator` 和 Live2D fallback，不重新生成 AI 回复，也不只停留在 Debug 主应用。
- 2026-06-10 20:48：干净 `/product.html` 产品入口新增链路证据面板；页面会读取本地 `PromptLog` 和 `ReplyPresentation`，汇总 day planning、proactive teaser/session、feed、reply、memory extraction、presentation 和 voice 状态，并显示 provider request id 与耗时。
- 2026-06-10 20:56：干净 `/product.html` 产品入口接入主动提示和“她今天”事件的用户否决入口；忽略通知调用 `dismissProactiveCandidate()`，忽略日程调用 `dismissHerDayEvent()`，候选终态、主动会话收尾和 dismissed 事件保护仍由 `LocalBrain` 处理。
- 2026-06-10 21:09：干净 `/product.html` 产品入口接入本地 AI/TTS 草稿连接自检；检测复用 `DeepSeekClient`/OpenAI-compatible 和 `VolcengineHttpTTSAdapter` 真实协议请求，结果只显示脱敏状态、不保存密钥，in-flight 时会锁住发送、主动调度、动态、语音和运行配置变更入口。
- 2026-06-10 21:17：干净 `/product.html` 产品入口新增同步 product action guard；聊天、主动提示、主动会话、动态、记忆、语音重播/补生成和配置变更会在事件入口用 ref 锁防重复点击，避免 React disabled 尚未重渲染时并发触发两条真实 AI/TTS/状态写入链路。
- 2026-06-10 21:22：干净 `/product.html` 产品入口的 AI Provider 切换会复用主应用的模型归一化规则；从 DeepSeek 默认模型切到 Ark/custom 会清空继承模型，切回 DeepSeek 且模型为空会回填默认模型，避免真实方舟请求误带 DeepSeek 模型名。
- 2026-06-10 21:35：干净 `/product.html` 产品入口新增闭环验收面板；它只读取本地 messages、HerDayEvent、ProactiveDecisionLog、候选/会话、ReplyPresentation、PromptLog、动态、记忆和关系状态，汇总 AI runtime、普通回复、日程规划、主动消息、表现、语音、动态回流、记忆关系和 PromptLog 审计的 passed/waiting/failed。`loadProductSnapshot()` 导出为可测试边界，防止动态、记忆、关系读取顺序串位。
- 2026-06-10 21:48：真实 smoke runner 在没有 provider、配置不完整、中途失败或后续 run 未启动时也会写入无密钥报告；报告新增 `completion.status/reason/missing`，`test:smoke:report` 会要求 passed 报告带 `completion.reason=all_real_smoke_coverage_passed`，防止把未实跑或手写旧报告误读成 Phase 7 完成。
- 2026-06-10 21:54：新增 `test:smoke:status`，可读取最新真实 smoke 报告并输出无密钥状态摘要；它只显示 status、completion reason、run/coverage 计数、缺失项和下一步，且会脱敏疑似 key 形态。invalid provider 这类配置错误现在优先标记为 `incomplete_smoke_config`，不会误报成没有 provider。
- 2026-06-10 22:00：真实 smoke runner 每次写报告后会打印对应的 `npm run test:smoke:status` 检查命令；新增 CLI 回归测试覆盖 no provider 和 invalid provider 场景，确保未完成报告不泄露 key、不包含 env，且会引导到无密钥状态摘要。
- 2026-06-10 22:05：干净 `/product.html` 闭环验收面板的 proactive loop 必须同时看到 scheduler/candidate/session 路径和 `proactive_teaser` 或 `proactive_session` 的 ok PromptLog；只有本地决策、候选或 session 残留时不再标记 passed，避免主动消息验收退化成假流程状态。
- 2026-06-10 22:09：干净 `/product.html` 闭环验收面板的 voice loop 在真实 TTS 模式下必须同时看到 ready voice 和 lip-sync viseme 帧才标记 passed；只有音频 ready、没有口型证据时保持 waiting，避免把语音合成和 Live2D 表现链路拆断后仍误报完成。
- 2026-06-10 22:12：干净 `/product.html` 闭环验收面板的 voice loop 继续收紧为必须看到 ready voice、lip-sync viseme 和 playback 证据才标记 passed；播放 failed/blocked 会标 failed，只有合成和口型但没有播放记录时保持 waiting。2026-06-11 17:45 后以 completed playback `ended` 作为通过口径。
- 2026-06-10 22:16：干净 `/product.html` 闭环验收面板的 feed loop 必须同时看到 ok 的 `feed_post`/`feed_backflow` PromptLog、事件 `publishedFeedPostId` 指向动态、动态 `backflowMessageId` 指向真实 heroine `feed_backflow` 消息，且消息 `relatedEventId` 与动态事件一致；只有残留 backflow id 不再标记 passed。
- 2026-06-10 22:20：干净 `/product.html` 闭环验收面板的 reply loop 必须看到 ok 的 `reply` PromptLog，并且 heroine chat 消息的 `presentationId` 指向真实 `ReplyPresentation`、该 presentation 的 `messageId` 反指同一消息；孤儿 presentation id 不再把普通回复验收成 passed。
- 2026-06-10 22:24：干净 `/product.html` 闭环验收面板的 memory relationship loop 必须看到 ok 的 `memory_extraction` PromptLog、关系状态、记忆条目，并且至少一条记忆的 `evidenceMessageIds` 能追到当前真实消息；孤立 memory 记录不再把记忆/关系验收成 passed。
- 2026-06-10 22:28：干净 `/product.html` 闭环验收面板的 PromptLog audit 必须看到所有 PromptLog 都带 `finishedAt` 和有限数值 `durationMs` 才标记 passed；只有 startedAt 或缺失耗时的 ok log 会保持 waiting，error log 继续标 failed。
- 2026-06-10 22:32：干净 `/product.html` 闭环验收面板的 reply/day planning/proactive/feed/memory 子闭环只承认带 `finishedAt` 和有限 `durationMs` 的 ok PromptLog 作为 AI 调用证据；缺 timing 的 ok log 不再让子闭环单独标记 passed。
- 2026-06-10 22:36：干净 `/product.html` 闭环验收面板的 presentation loop 必须看到 `ReplyPresentation` 与真实 heroine 消息双向绑定；voice loop 也只基于这种 message-bound presentation 计算 ready、口型和播放证据，孤儿 presentation 不再撑起表现或语音验收。
- 2026-06-10 22:42：干净 `/product.html` 闭环验收面板的 proactive loop 必须看到 decision 引用的 candidate 指向现存 `HerDayEvent`，active session 也必须与 candidate/event 一致；缺失背后事件的残留 candidate/session 不再把主动消息验收成 passed。
- 2026-06-10 22:46：干净 `/product.html` 闭环验收面板的 day planning loop 必须看到带 timing 的 ok `day_planning` PromptLog，以及至少一个非 dismissed、时间窗可解析且 start < end 的 `HerDayEvent`；只有 dismissed 或坏时间窗事件不再把“她今天”验收成 passed。
- 2026-06-10 22:49：干净 `/product.html` 链路证据面板的单项 PromptLog runtime evidence 也要求 ok log 带 `finishedAt` 和有限 `durationMs` 才显示绿色 ok；最新 ok log 缺 timing 时显示 waiting for PromptLog timing evidence，避免顶部证据和闭环验收状态打架。
- 2026-06-10 22:56：干净 `/product.html` 链路证据面板的 presentation/voice runtime evidence 也只承认与真实 heroine message 双向绑定的 `ReplyPresentation`；孤儿 presentation 或孤立语音记录只能显示 waiting，不能把顶部证据染绿。
- 2026-06-10 23:01：干净 `/product.html` 的当前表现面板也改为从最新 heroine message 反查双向绑定 `ReplyPresentation`；不再用 `presentations.at(-1)` 展示可能来自孤儿记录的语音、表情、动作或播放状态。
- 2026-06-10 23:06：干净 `/product.html` 的 presentation/voice 证据选择器排除 `source: debug` 的女主消息；调试台或实验上下文的历史 presentation 不能点亮产品当前表现、链路证据或闭环验收。
- 2026-06-10 23:11：干净 `/product.html` 闭环验收面板的 feed loop 必须同时看到事件发布动态、动态 `liked=true`、`likedAt` 用户动作时间和事件匹配的 `feed_backflow` 私聊消息；只有残留 `backflowMessageId` 不能冒充用户点赞回流闭环。
- 2026-06-10 23:15：干净 `/product.html` 闭环验收面板的 memory relationship loop 只承认 `chat`、`proactive`、`feed_backflow` 里的 user/heroine 消息作为记忆证据；`source: debug` 或 system 消息不能把长期记忆/关系验收成 passed。
- 2026-06-10 23:19：干净 `/product.html` 闭环验收面板的 reply loop 必须看到同一聊天链路里用户 `chat` 消息在前、女主 `chat` 回复在后，并且女主回复双向绑定 `ReplyPresentation` 与带 timing 的 ok `reply` PromptLog；孤立女主消息不能冒充普通回复闭环。
- 2026-06-10 23:24：干净 `/product.html` 闭环验收面板的 proactive loop 必须看到事件背书的 decision/candidate、candidate 已 `opened` 或 `completed`、对应 proactive session 含同事件女主开场消息，并且有带 timing 的 ok `proactive_session` PromptLog；只有 shown candidate 或 teaser 不能冒充主动会话闭环。
- 2026-06-10 23:32：干净 `/product.html` 闭环验收面板的 voice loop 必须看到真实 TTS provider `volcengine-http` 产出的 ready voice、lip-sync viseme 和 playback 证据才标记 passed；`test-tts`、`null` 或未知 provider 只能显示等待真实 TTS provider 证据，不能冒充真实语音闭环。2026-06-11 17:45 后以 completed playback `ended` 作为通过口径。
- 2026-06-10 23:36：干净 `/product.html` 链路证据面板的 voice runtime evidence 不再只按 synthesis status 染色；`skipped/null` 和非真实 provider ready 会显示 waiting，真实 provider 但 playback `blocked/failed` 会显示 error，避免顶部证据把未配置或播放失败的语音误报成绿色。
- 2026-06-10 23:42：干净 `/product.html` 的语音重播/补生成入口共用真实 TTS provider 判定；历史残留的 `test-tts` ready/audio 不再显示为可重播语音，而会在真实 TTS 已配置时允许补生成 `volcengine-http` 语音，避免旧测试音频冒充正式产品语音。
- 2026-06-10 23:48：干净 `/product.html` 的消息级 presentation 展示改用可测试格式化 helper；非真实 ready 语音会显示等待真实 TTS，真实 ready 但缺 viseme 会显示等待口型证据，playback `blocked/failed` 会在消息卡片中明确提示，避免聊天气泡把历史残留状态包装成完整表现闭环。
- 2026-06-10 23:56：真实 provider ready 但缺 viseme 的历史语音会显示“补生成语音”入口；`PresentationOrchestrator` 命中旧音频缓存但缺口型帧时，会用缓存音频本地重建 amplitude lip-sync 并写回音频缓存，不需要重复调用真实 TTS，也不会让 voice loop 卡在不可修复的等待口型证据状态。
- 2026-06-11 00:01：干净 `/product.html` 闭环验收面板的 voice loop 改为按最新一条真实 TTS message-bound presentation 判定失败/通过；旧的 playback `blocked/failed` 不会在后续真实语音成功播放后永久拖垮语音闭环，当前最新真实语音失败时仍会显示 failed。
- 2026-06-11 00:08：`test:smoke:status` 对 `passed` 报告新增 verifier 防线；报告必须有完整 AI/TTS coverage、测试证据、runtime summary，以及 runtime summary 指向的 passed run，缺任意一项会显示 `invalid_passed_report` 并继续要求重新跑隐藏凭据 smoke，避免手写或过期报告冒充 Phase 7 完成。
- 2026-06-11 00:13：`test:smoke:report` 的 passed 报告校验新增真实执行痕迹要求；报告本身和每个 passed provider run 都必须带可解析的 `startedAt`/`endedAt` 时间线，且 provider run 的 `exitCode` 必须为 0，避免只有 coverage 字段、没有实际执行记录的手写报告冒充真实 smoke。
- 2026-06-11 00:21：`test:smoke:report` 继续收紧 passed 报告清单一致性；`plannedRunCount` 必须等于报告里的 run 数，`completedRunCount` 必须等于实际 completed run 数，`coverageItems` 必须正好覆盖 10 个规定 AI/TTS 项，额外或伪造 coverage id 会被拒绝。
- 2026-06-11 00:25：`test:smoke:report` 对 passed provider run 新增命令白名单；AI run 必须来自 `npm run test:smoke:deepseek`，TTS run 必须来自 `npm run test:smoke:tts`，不能用其它脚本、假命令或 demo 入口冒充真实 smoke 执行。
- 2026-06-11 00:29：`test:smoke:report` 会拒绝仍携带 `error` 或 `reason` 字段的 passed provider run；真实通过的 run 必须是干净完成记录，不能混入失败原因或错误文本后仍被当作完整 smoke 证据。
- 2026-06-11 00:33：`test:smoke:report` 会校验每个 provider run 的时间线必须落在报告整体 `startedAt`/`endedAt` 窗口内；早于报告开始或晚于报告结束的 run 会被拒绝，避免拼接不同时间段的执行记录冒充一次完整 smoke。
- 2026-06-11 00:37：`test:smoke:status` 的报告读取不再把所有异常混成 `missing_report`；缺文件仍显示 `missing_report/report_file_not_found`，读失败、JSON 损坏或非对象报告会显示 `invalid_report`，且不会回显原始报告内容或其中疑似密钥。
- 2026-06-11 00:41：`test:smoke:report` 新增 provider 凭据/配置键名扫描；报告中即使只保存测试形态值，只要出现 `ARK_API_KEY`、`VOLCENGINE_TTS_TOKEN`、`volcengine_tts_app_id`、`voice_type` 等大小写/下划线变体，也会被拒绝，避免真实 smoke 报告落入可复原配置结构。
- 2026-06-11 00:44：`test:smoke:report` 新增原始 I/O 和供应商载荷键名扫描；`stdout`、`stderr`、`output`、`rawRequest`、`rawResponse`、`requestBody`、`responseBody`、`headers` 等字段不能出现在报告中，避免把供应商响应、请求体或进程日志当成诊断信息保存。
- 2026-06-11 00:51：`test:smoke:status` 会把 incomplete/failed 报告里的持久化 `env`、provider 配置键或密钥形状值判为 `invalid_report/report_contains_forbidden_fields`，并只输出脱敏后的错误项；普通配置缺失仍保持 `incomplete`，避免把真实凭据或可复原配置结构当作状态诊断保存。
- 2026-06-11 00:56：`test:smoke:local` 不再直接继承子进程 stdout/stderr；runner 会按当前 run 的敏感 env 值和常见 key 形状脱敏后再输出，避免底层测试或供应商错误把真实 key/token/app id/voice id 形态打印到终端。
- 2026-06-11 01:00：干净 `/product.html` 闭环验收面板的 `AI runtime` 不再只凭真实 AI 配置标记 passed；必须看到至少一个带 `finishedAt` 和有限 `durationMs` 的 ok `PromptLog`，避免“配置已填但模型未真实跑过”被误读成核心闭环完成。
- 2026-06-11 01:04：干净 `/product.html` 闭环验收面板的 `reply loop` 会要求 timed ok `reply` PromptLog 落在对应用户聊天消息和女主回复消息的时间窗口内；旧 reply 日志不能再和新消息/presentation 拼接冒充一次真实回复闭环。
- 2026-06-11 01:08：干净 `/product.html` 闭环验收面板的 `proactive loop` 会要求 timed ok `proactive_session` PromptLog 落在事件背书 candidate 创建和 proactive session 创建之间；旧主动会话日志不能再和新 candidate/session 拼接冒充一次 AI 主动开场。
- 2026-06-11 01:12：干净 `/product.html` 闭环验收面板的 `feed loop` 会要求 timed ok `feed_post` PromptLog 落在事件开始和动态创建之间，`feed_backflow` PromptLog 落在点赞时间和私聊回流消息之间；旧动态/回流日志不能再和新 feed post、like、backflow message 拼接冒充动态闭环。
- 2026-06-11 01:16：干净 `/product.html` 闭环验收面板的 `memory relationship` 会要求 timed ok `memory_extraction` PromptLog 落在最新证据消息和记忆创建/更新时间之间；旧记忆抽取日志不能再和新对话证据、记忆、关系状态拼接冒充记忆关系闭环。
- 2026-06-11 01:20：干净 `/product.html` 闭环验收面板的 `AI runtime` 只承认 reply、day planning、proactive、feed 这类产品主链路 timed ok `PromptLog`；仅有 `memory_extraction` 不能再把 AI runtime 标记 passed。
- 2026-06-11 01:24：干净 `/product.html` 链路证据面板的 `voice` chip 不再只凭真实 TTS provider + ready 标绿；必须同时看到真实 provider、ready、visemes 口型证据和 completed playback `ended`，避免“已合成但还没口型/播放”的语音链路误显示为完成。
- 2026-06-11 01:28：干净 `/product.html` 闭环验收面板的 `voice loop` 改为按最新产品消息的 message-bound presentation 判定；后来的完整真实语音仍可恢复旧失败，但后来的 skipped/null 或非真实 TTS 不会再被更早的真实语音证据覆盖成 passed。
- 2026-06-11 01:32：项目根入口 `/` 已切到干净产品壳，旧主应用移到显式 `/debug.html`；真实产品开发和验收默认不再从 legacy `App.tsx` 进入，避免主应用调试界面干扰核心闭环判断。
- 2026-06-11 01:39：干净产品壳闭环验收面板的 `day planning` 不再只凭任意 timed ok `day_planning` 日志和本地事件残留标记 passed；必须能从该 PromptLog 的 `response.events[].id` 追到当前可用 `HerDayEvent`，旧规划日志不能和新事件拼接冒充 AI 日程闭环。
- 2026-06-11 01:44：干净产品壳闭环验收面板的 `proactive loop` 必须同时看到 candidate-bound `proactive_teaser` 和 session-bound `proactive_session` PromptLog；只有打开候选后的会话 AI 日志、没有主动调度 teaser 证据时，不再把主动消息闭环标记 passed。
- 2026-06-11 01:48：干净产品壳闭环验收面板的 `proactive loop` 只承认 `candidate_ready` 的 `ProactiveDecisionLog` 作为主动路径证据；`no_eligible_events` 等非候选决策即使残留 candidate id，也不能把主动消息闭环标记 passed。
- 2026-06-11 01:52：干净产品壳闭环验收面板的 `presentation loop` 不再只凭 message-bound `ReplyPresentation` 标记 passed；必须看到可用的 Live2D expression、enterMotion、speakingMotion 和 exitMotion，空白动作字段不能冒充最终表现闭环。
- 2026-06-11 01:55：干净产品壳链路证据面板的 `presentation` chip 与闭环验收口径对齐；只有可用 Live2D 表现字段会显示 ok，message-bound 但动作空白的 presentation 会显示 waiting。
- 2026-06-11 02:00：干净产品壳的消息气泡和当前表现面板改用共享 Live2D 展示格式；动作字段空白时显示等待 Live2D 动作证据/等待证据，不再把 raw 空字符串拼成“动作：/”。
- 2026-06-11 02:04：干净产品壳的“重播语音”入口要求真实 TTS、可用音频和 viseme 口型证据同时存在；真实 ready 但缺口型的历史语音不再显示为可重播，而继续走补生成语音路径。
- 2026-06-11 02:09：干净产品壳的“补生成语音”入口会在复用旧消息文本时本地校验 Live2D hints；旧记录缺失/空白动作证据时改用 `neutral + soft + soft_talk` 安全默认值，再进入真实 `PresentationOrchestrator`，避免空 hint 污染 TTS/Live2D 编排。
- 2026-06-11 02:14：干净产品壳闭环验收面板的 `day planning` AI 证据继续收紧；`day_planning` PromptLog response 里的事件必须同时匹配当前 `HerDayEvent.id` 和 `timeWindow.start/end`，同 id 但已改期/残留的事件不能冒充本次 AI 日程。
- 2026-06-11 02:17：干净产品壳闭环验收面板的 `feed loop` 会校验 `feed_post` PromptLog request 指向当前事件、`feed_backflow` PromptLog request 同时指向当前动态和事件；时间窗正确但属于别的事件/动态的 AI 日志不能再拼成动态回流闭环。
- 2026-06-11 02:21：普通聊天 `reply` PromptLog request 新增 `source: chat` 和 `userMessageId`；干净产品壳的 `reply loop` 必须看到 PromptLog 绑定当前用户消息，时间窗正确但属于别的用户输入的日志不能冒充真实普通回复闭环。
- 2026-06-11 02:25：干净产品壳闭环验收面板的 `memory relationship` 会校验 `memory_extraction` PromptLog request 里的 `evidenceMessageIds` 必须包含当前记忆的最新对话证据消息；别的抽取日志不能再把当前长期记忆/关系闭环点亮。
- 2026-06-11 02:28：干净产品壳闭环验收面板的 `proactive loop` 会要求主动 session 的女主开场消息时间不早于 session 创建时间，并继续绑定同一 `eventId`；旧开场消息残留不能冒充打开后的 AI 主动会话。
- 2026-06-11 02:32：干净产品壳闭环验收面板的 `proactive loop` 会校验 `proactive_teaser` PromptLog response 里的 teaser 必须等于当前候选 teaser；同 candidateId 但返回文案不一致的旧日志不能给当前主动提示背书。
- 2026-06-11 02:36：干净产品壳闭环验收面板的 `proactive loop` 会校验 `proactive_session` PromptLog response 里的 openingMessages 至少匹配当前 session 的女主开场消息文本；AI session 日志和残留开场消息不能再拼成主动会话闭环。
- 2026-06-11 02:44：干净产品壳闭环验收面板的 `reply loop` 会校验 `reply` PromptLog response 里的 text 必须等于当前女主聊天回复文本；同一用户消息和时间窗正确但模型输出文案不一致的日志不能冒充普通聊天闭环。
- 2026-06-11 02:47：干净产品壳闭环验收面板的 `feed loop` 会校验 `feed_post` 与 `feed_backflow` PromptLog response 里的 text 分别匹配当前动态正文和回流私聊正文；事件/动态 id 与时间窗正确但 AI 输出文案不一致的日志不能冒充动态闭环。
- 2026-06-11 02:49：干净产品壳闭环验收面板的 `memory relationship` 会校验 `memory_extraction` PromptLog response 里的 memories 至少包含当前落库记忆的 kind 和 summary；请求证据消息正确但抽取结果不含该记忆时，不能冒充长期记忆/关系闭环。
- 2026-06-11 02:52：干净产品壳闭环验收面板的 `day planning` 会校验 `day_planning` PromptLog response 里的事件不仅匹配 id/timeWindow，还要匹配当前落库事件的 title 和 summary；同 id 同时间但内容已改写的旧规划日志不能冒充 AI 日程闭环。
- 2026-06-11 02:56：干净产品壳的 message-bound `ReplyPresentation` 必须同时满足 messageId 互指和 text 匹配当前消息文本；绑定 id 正确但表现文本来自另一条消息时，不能点亮 presentation/voice 运行证据或核心闭环。
- 2026-06-11 03:01：干净产品壳的 `voice` 运行证据和核心 `voice loop` 会要求真实 TTS ready 语音同时具备 audioBlobId 或 audioUrl；只有 viseme 和 playback 状态、但没有可播放音频资产时，不能冒充语音闭环完成。
- 2026-06-11 03:05：干净产品壳闭环验收面板的 `proactive loop` 会要求 `candidate_ready` 的 `ProactiveDecisionLog` 绑定当前 opened session 的 candidate，且 decision 时间落在 candidate 创建和 session 创建之间；旧 decision 不能给新主动候选/会话背书。
- 2026-06-11 03:10：干净产品壳闭环验收面板的 `AI runtime` 不再只凭 timed ok 产品 PromptLog 标绿；reply、day planning、proactive、feed 等产品主链路日志必须带有对应结构化 response，只有请求和耗时、没有模型输出内容时不能冒充真实 AI 运行证据。
- 2026-06-11 03:15：干净产品壳链路证据面板的各类 PromptLog chip 也同步要求结构化 response；ok+耗时但缺少 reply text、day events、proactive teaser/session、feed text 或 memory array 的日志只能显示 waiting，不能在产品界面染成绿色运行证据。
- 2026-06-11 03:17：干净产品壳闭环验收面板的 `PromptLog audit` 总项也同步要求 ok 日志具备结构化 response；所有日志只有 timing、但没有模型输出对象时，审计总项只能 waiting，不能显示 passed。
- 2026-06-11 03:20：干净产品壳闭环验收面板的 `PromptLog audit` passed 文案改为 `with timing and structured responses`；验收 UI 不再只强调耗时，避免把“有 timing”误读成“模型输出已可审计”。
- 2026-06-11 03:23：干净产品壳对话面板在未配置真实 AI 时不再显示 `online`；header 会直接显示“需要真实 AI 配置”，和禁用输入框保持一致，避免无 key 状态被包装成正式在线。
- 2026-06-11 03:26：干净产品壳运行配置收起摘要在未配置真实 AI 时不再显示默认 provider/model；Provider 显示“未配置”、Model 显示“待配置”，避免把 DeepSeek/默认模型误读成正式运行配置已就绪。
- 2026-06-11 03:30：干净产品壳首屏主舞台在没有真实 AI runtime 时不再短暂显示“启动中”；首帧直接显示“AI 未配置”，避免无 key 状态看起来像正式服务正在启动。
- 2026-06-11 03:33：干净产品壳运行配置收起摘要新增 TTS 状态；未配置真实语音时显示“未配置”，配置后显示 cluster，避免只看到 AI provider/model 就误以为语音闭环也已就绪。
- 2026-06-11 03:36：干净产品壳的“主动联系”和“她今天”空状态会区分真实 AI 未配置和确实暂无内容；无 AI runtime 时显示需要真实 AI 配置后再检查/同步，避免把日程规划和主动模块未启动误读成已经同步但没有结果。
- 2026-06-11 03:42：干净产品壳的“表现”面板在未配置真实 TTS 时不再显示 `idle`；语音状态显示“未配置真实 TTS”，播放状态显示“等待真实 TTS”，避免把语音闭环未配置伪装成普通等待。
- 2026-06-11 03:48：干净产品壳对话面板的 `online` 状态改为依赖核心闭环里的 `AI runtime` 证据；只有真实 AI 模式且出现带 timing 与结构化 response 的产品主链路 PromptLog 后才显示在线，否则显示“等待 AI 实跑”。
- 2026-06-11 03:52：干净产品壳闭环验收面板的 `AI runtime` passed/waiting detail 明确写入 structured response 要求；UI 文案与实际判定保持一致，不再只用 timed PromptLog 暗示模型输出可审计。
- 2026-06-11 10:55：干净产品壳的消息气泡和链路证据不再把无真实 TTS 的内部 provider 占位显示成 `skipped / null`；改为“未配置真实 TTS”，避免把 fallback 实现细节误读成正式语音状态。
- 2026-06-11 11:04：干净产品壳的角色舞台和表现面板开始显式标注 Live2D renderer 为 `fallback（未接真实 Live2D）`；`L2D` 不再只显示动作计划，避免把接口/fallback 管线误读成已经加载真实 Cubism/Pixi 模型。
- 2026-06-11 11:16：运行配置新增 `live2d.modelUrl`，支持 `VITE_GALPET_LIVE2D_MODEL_URL` 和本地产品设置保存；产品壳运行配置摘要会显示 Live2D 模型资产是否配置，为后续 Pixi/Cubism renderer 接入留下真实资产入口。
- 2026-06-11 11:16：Memory Lab 接入可注入 TTS adapter，并在结果卡和 trace 中显示本轮 voice/presentation/TTS 调用；无真实 TTS 时显示“未配置真实 TTS”，不再把 `null` 当成用户可理解状态。
- 2026-06-11 11:25：产品壳运行配置新增 `测试 Live2D 模型` 检查，会 fetch 已配置的 `model3.json` 并校验 `FileReferences.Moc`；URL 已填但模型资产不可达或不是 Cubism 模型时不会被误当作可接入真实 renderer。
- 2026-06-11 11:31：Live2D 模型检查继续收紧为 renderer-ready 资产检查；除 `model3.json` 外还会解析并请求相对路径下的 `Moc`、`Textures`、`Expressions[].File`、`Motions.*[].File`、`Physics`、`Pose` 和 `DisplayInfo`，任一引用资源不可达都会明确报错。
- 2026-06-11 12:00：产品壳开始接入真实 Live2D renderer：新增 PixiJS + `pixi-live2d-display/cubism4` 依赖、`Live2DControllerHub`、`PixiLive2DController` 和 `ProductLive2DStage`；运行配置新增 `live2d.modelUrl` + `live2d.cubismCoreUrl`，两者齐全且自检通过时才尝试加载 Cubism4 canvas 并 attach 到表现管线，TTS 生成的 viseme 帧会随 `Live2DPerformancePlan` 传入 renderer。当前仍需提供真实授权模型资产和 Cubism Core 后做浏览器实跑，不把该状态等同于完整 Live2D 验收完成。
- 2026-06-11 12:12：干净产品壳的链路证据新增 `live2d renderer`，会区分 `real renderer attached`、`loading`、`failed` 和 fallback；产品壳传入 renderer mode 后，`presentation loop` 不再只凭 `ReplyPresentation.live2d` 动作计划 passed，真实 renderer 仍为 fallback 时会显示 `waiting for real Live2D renderer evidence`。
- 2026-06-11 12:20：记忆抽取证据口径收紧：普通聊天/主动自由输入只把当前用户消息交给记忆抽取，避免女主回复或场景上下文被误记成用户事实；动态点赞回流这类没有用户消息的事件则用回流消息承接 `memoryCandidateHints`，保证主动动态互动能沉淀长期记忆。修复 Memory Lab 语音配置初始化引用问题，并完成 `npm test -- --run`（46 files passed / 498 tests passed / 2 skipped）、`npm run lint`、`npm run build`；`npm run test:smoke:status` 仍为 `missing_report`，真实外部 AI+TTS smoke 尚未完成。
- 2026-06-11 12:31：真实 smoke 报告门槛继续收紧：`verifyRealSmokeReport` 现在要求 `live2d_real_renderer` 覆盖项、`Live2D Browser` run、`runtimeSummary.live2d.renderer = pixi-live2d-display/cubism4`，并校验命令必须是 `npm run test:smoke:live2d`；`runRealSmoke` 生成器在 AI+TTS 都通过但还没有真实 Live2D renderer 浏览器 smoke 时，会生成 `coverage_not_completed` / `missing: ["live2d_real_renderer"]` 的 incomplete 报告，避免 AI+TTS 通过就冒充产品总验收完成。验证：`npm test -- --run`（46 files passed / 502 tests passed / 2 skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:status` 仍为 `missing_report`。
- 2026-06-11 12:41：新增独立 `npm run test:smoke:live2d` 入口和 `tests/integration/live2dSmoke.test.ts`；无 `GALPET_LIVE2D_MODEL_URL` + `GALPET_LIVE2D_CUBISM_CORE_URL` 时该 smoke 明确 skip，有配置时必须在 Vitest browser/Chromium/WebGL runtime 中加载 Cubism Core、`model3.json` 和 `PixiLive2DController`，再通过 `Live2DControllerHub.perform` 跑一次 viseme-driven motion plan，jsdom/fallback renderer 会报错不能作为真实 renderer 证据。`runRealSmoke` 已接收 Live2D URL 环境变量/交互输入并规划 `Live2D Browser` run，报告 runtime summary 只写 renderer 类型，不保存资产 URL。验证：`npm run test:smoke` 在无真实配置时三项 skip；`npm test -- --run`（47 files passed / 506 tests passed / 3 skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:status` 仍为 `missing_report`。
- 2026-06-11 12:54：锁定 Live2D browser smoke 的可执行依赖：新增 `@vitest/browser-playwright` 和 `playwright` devDependencies，并安装 Playwright Chromium/headless shell 到本机缓存；`productShellBoundary` 断言 `test:smoke:live2d` 使用 browser mode 且 package 中存在 Playwright provider，避免拿到真实模型 URL 后才发现 smoke runner 缺浏览器依赖。验证：`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip，`npm test -- --run`（47 files passed / 506 tests passed / 3 skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:status` 仍为 `missing_report`。
- 2026-06-11 13:00：真实 smoke 报告安全门槛继续收紧：`verifyRealSmokeReport` 会拒绝 Live2D 模型/Core URL 配置字段名，也会拒绝 `model3.json` 和 Cubism Core 资产链接被塞进泛用字段；`realSmokeStatus` 的下一步提示改为同时要求隐藏 AI/TTS 凭据和 Live2D model/Core URL，避免后续实跑只拿 AI+TTS 误判完成。验证：`npm test -- --run`（47 files passed / 508 tests passed / 3 skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report`。
- 2026-06-11 13:04：产品壳 Live2D 资产自检继续收紧：Cubism Core URL 现在不只要求 HTTP 200，还会读取响应内容并确认包含 `Live2DCubismCore` runtime 标识；如果 CDN 兜底页、登录页或错误 HTML 返回 200，不会再被误判为“Live2D 模型资产可用”。验证：`npm test -- --run`（47 files passed / 509 tests passed / 3 skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report`。
- 2026-06-11 13:21：Memory Lab 补齐真实数据层诊断面板：数据源总览、角色日程、环境与信息圈、角色经历回填均从沙盒 storage/runtime 读取；AI 生成的角色经历只进入候选池，点击接受后才作为 `character_lore` 注入下一轮 prompt 审计，不把“种子剧情/甜品路线”当作流程控制。`PixiLive2DController` 会在 Cubism Core 脚本加载后继续确认 `Live2DCubismCore` runtime 已安装，坏脚本不能继续加载模型。验证：`npm test -- --run`（47 files passed / 3 files skipped；516 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 13:27：Live2D browser smoke 新增可见渲染证据：`test:smoke:live2d` 现在会用 `preserveDrawingBuffer` 创建 Pixi renderer，并在执行一次带 viseme 的表现计划后读取 WebGL canvas 像素；全透明或空黑画布会失败，不能再只凭 canvas 尺寸和 Cubism Core 全局对象冒充真实渲染完成。验证：`npm test -- --run`（48 files passed / 3 files skipped；519 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 13:30：真实 smoke 报告的 Live2D coverage 证据同步改为“renders visible pixels...”口径；`realSmokeEnv`、`verifyRealSmokeReport`、`realSmokeStatus` 现在都会拒绝或标记仍使用旧“renderer 跑过”测试名的 passed 报告，避免测试已收紧但报告语义仍让人误读为只验证加载。验证：`npm test -- --run`（48 files passed / 3 files skipped；519 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 13:39：新增 `ActionDecisionCenter` 和 `ActionDecisionLog` 链路，普通被动回复、主动 tick、打开主动候选、主动会话续聊都会把 phase/action/tool/reason/factors 落库；Memory Lab 的“行动决策中枢”面板直接展示这些日志，用来审计“为什么回复/为什么打开主动会话”，不再让 UI 或固定剧情按钮隐式决定流程。Live2D 可见像素 smoke 同时增加最低覆盖阈值，单个噪点不能冒充真实渲染。验证：`npm test -- --run`（49 files passed / 3 files skipped；525 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 13:43：干净 `/product.html` 产品壳快照开始读取 `actionDecisionLogs`，右侧链路证据区新增“行动决策中枢”列表，展示最近 action decision 的 phase/action/tool/reason；真实产品页和 Memory Lab 对齐，能直接看到被动回复、主动 tick、主动打开等动作是由核心决策日志驱动，而不是 UI 自己推进流程。验证：`npm test -- --run`（49 files passed / 3 files skipped；526 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 13:56：干净 `/product.html` 闭环验收面板开始把 `ActionDecisionLog` 作为普通回复和主动会话的硬证据：`reply_loop` 必须看到同一用户消息窗口内的 `passive_reply/reply_text` action decision，`proactive_loop` 必须看到同一 candidate/event 窗口内的 `open_proactive_chat` action decision；`LocalBrain.receiveUserMessage()` 会把 user message id 写入 passive reply decision targetIds，避免只靠 PromptLog 和消息记录拼出“假闭环”。同时恢复 Memory Lab 图片配置面板，清空内置 Ark 图片 API Key 默认值并加测试，防止配置页或源码自带 key 形态值。验证：`npm test -- --run`（50 files passed / 3 files skipped；533 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；密钥形态文件名扫描无命中；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 14:04：`ActionDecisionCenter` 的 `wait` 不再只是日志：`LocalBrain.receiveUserMessage()` 在保存 `passive_reply/wait` 后会直接返回用户消息，不调用 AI、不写 `reply` PromptLog、不生成女主消息或 presentation；干净产品壳收到非 heroine 返回值时显示“等待补充”，且启动调度器不会覆盖刚发生的用户动作状态。Memory Lab 也只把 heroine 消息作为 `reply` 展示，wait 运行会保留 action decision 和 storage diff，但不会把用户半句话显示成女主输出。验证：`npm test -- --run`（50 files passed / 3 files skipped；536 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；密钥形态文件名扫描无命中；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 14:11：`ActionDecisionCenter` 的 `send_image` 也不再假装成普通文字回复：决策会把 user message id 写入 targetIds，`LocalBrain.receiveUserMessage()` 保存 `passive_reply/send_image` 后直接返回用户消息，不调用 `generateReply`、不写 `reply` PromptLog、不生成女主文本/presentation。Memory Lab 会按 `generate_image` action 直接调用图片 adapter，用用户请求和 action arguments 构造图生图 prompt，不再依赖一条伪造文本回复；干净产品壳会根据 action decision 区分“等待补充”和“图片动作待处理”。验证：`npm test -- --run`（50 files passed / 3 files skipped；538 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；密钥形态文件名扫描无命中；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 14:23：干净产品壳的“当前表现/当前语音/闭环验收”不再从历史角色消息里挑最近一条有 presentation 的旧证据；现在先定位最新产品角色消息，再要求它自己的 `presentationId`、presentation text、voice 和 Live2D 动作证据匹配，最新回复缺表现时会保持 waiting，旧 TTS/Live2D 不能冒充当前闭环完成。验证：先写 RED 测试确认旧 evidence 会误判 passed，再修复；`npm test -- --run tests/product-shell/productEvidence.test.ts`（70 tests passed）、`npm test -- --run`（50 files passed / 3 files skipped；541 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；密钥形态文件名扫描无命中；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 14:29：主动 action decision 分成真实两段：`LocalBrain.tick()` 产出的 ready candidate 只记录 `show_proactive_teaser`，表示 AI 日程/主动引擎决定展示主动提示；只有 `openProactiveCandidate()` 才记录 `open_proactive_chat`，表示用户打开提示进入主动会话。干净产品壳 `proactive_loop` 验收必须同时看到 candidate-ready decision、teaser AI、`show_proactive_teaser` action、用户打开后的 `open_proactive_chat` action 和 proactive session AI；tick 阶段旧 open 日志不能再冒充完整主动聊天闭环。验证：先写 RED 测试确认旧 tick=open 和只靠 open action 会误判，再修复；`npm test -- --run tests/brain/actionDecisionCenter.test.ts tests/product-shell/productEvidence.test.ts tests/memory-lab/memoryLabRuntime.test.ts tests/storage/inMemoryStorage.test.ts tests/storage/dexieStorage.test.ts`（88 tests passed）、`npm test -- --run`（50 files passed / 3 files skipped；542 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；密钥形态文件名扫描无命中；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 14:33：主动提示失败边界继续收紧：`ActionDecisionCenter.decideProactiveTick()` 只有在 candidate 已是 `shown` 且有非空 teaser 时才记录 `show_proactive_teaser`；如果 `generateProactiveTeaser()` 失败，`LocalBrain.tick()` 仍保留 `proactive_teaser` PromptLog error 和 candidate_ready 诊断，但 action decision 会落为 `no_action`，不会在产品壳或 Memory Lab 里声称已经展示了一条不存在的主动提示。验证：先写 RED 测试确认旧行为会在 teaser 失败时误写 `show_proactive_teaser`，再修复；`npm test -- --run tests/brain/actionDecisionCenter.test.ts tests/integration/coreBrain.test.ts tests/memory-lab/memoryLabRuntime.test.ts tests/product-shell/productEvidence.test.ts`（151 tests passed）、`npm test -- --run`（50 files passed / 3 files skipped；544 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；密钥形态文件名扫描无命中；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 14:37：主动 tick 对已打开候选的审计继续收紧：`show_proactive_teaser` 现在只对 `shown + 非空 teaser` 成立；如果后续 tick 复用已经 `opened` 的候选，action decision 会落为 `no_action` 并解释“主动候选已经打开，未重复展示主动提示”，不会把旧通知重新记成一次新展示。这样产品壳和 Memory Lab 的主动日志能区分“等待用户打开的提示”和“已经进入会话的旧候选”。验证：先写 RED 测试确认 opened 候选会误写 `show_proactive_teaser`，再修复；`npm test -- --run tests/brain/actionDecisionCenter.test.ts tests/integration/coreBrain.test.ts`（73 tests passed）、相关产品/Memory/storage 测试（82 tests passed）、`npm test -- --run`（50 files passed / 3 files skipped；546 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；密钥形态文件名扫描无命中；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 14:43：主动 tick 对仍处于 `shown` 的旧候选也不再重复记展示：`LocalBrain.tick()` 会先检查同一 candidate/event 是否已有 `show_proactive_teaser` action decision，后续复用同一可见候选时交给 `ActionDecisionCenter` 落 `no_action`，解释“主动候选已经展示，未重复展示主动提示”。这样同一条日程主动入口只在首次展示时算一次 show，后续 tick 只是复用状态，不会把日志伪装成多次新主动消息。验证：先写 RED 测试确认同一 `event_walk_reuse` 会出现两条 show，再修复；`npm test -- --run tests/brain/actionDecisionCenter.test.ts`（8 tests passed）、`npm test -- --run tests/integration/coreBrain.test.ts`（65 tests passed）、相关产品/Memory/storage 测试（82 tests passed）、`npm test -- --run`（50 files passed / 3 files skipped；546 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；密钥形态文件名扫描无命中；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 14:49：主动打开链路的 action decision 继续收紧：`open_proactive_chat` 不再在用户点击通知后、AI 主动会话生成前提前落库；现在只有 `proactive_session` AI 成功、开场消息和 `ProactiveSession` 保存、候选状态更新为 `opened` 之后，才记录 `proactive_open/open_proactive_chat`。如果 session 模型失败，只保留 `PromptLog error`，候选仍是 `shown` 可重试，行动决策日志不会声称已经打开了一段不存在的主动聊天。验证：先写 RED 测试确认 session 失败时会误写 `open_proactive_chat`，再修复；`npm test -- --run tests/integration/coreBrain.test.ts`（65 tests passed）、产品壳证据/动作与主 App UI 组合测试（181 tests passed）、`npm test -- --run`（50 files passed / 3 files skipped；546 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；密钥形态文件名扫描无命中；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 14:54：真实 AI smoke 的主动链路补强为 action-decision 验收：`tests/integration/deepseekSmoke.test.ts` 在真实 `tick -> openProactiveCandidate` 路径里不仅检查 `PromptLog` 和 session/message，还必须看到同一 candidate/event 的 `proactive_tick/show_proactive_teaser` 与 `proactive_open/open_proactive_chat` action decision；新增 `deepseekSmokeBoundary.test.ts` 防止以后把 smoke 退回只看文本/PromptLog 的弱验证。验证：先写 RED 边界测试确认 smoke 源码缺少 action decision 断言，再修复；`npm test -- --run tests/integration/deepseekSmokeBoundary.test.ts`（1 test passed）、`npm run test:smoke:deepseek` 在无真实 AI 配置时明确 skip、smoke/report 脚本与核心集成测试（109 tests passed）、`npm test -- --run`（51 files passed / 3 files skipped；547 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；密钥形态文件名扫描无命中；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 14:58：产品壳 Live2D renderer mode 证据源去歧义：`ProductShellRuntime` 不再暴露永远为 `fallback` 的静态 `live2dRendererMode` 字段，避免真实 renderer attach 后其他调用方误读旧 fallback；闭环验收和 runtime evidence 只使用 `ProductLive2DStage` 通过 `onRendererModeChange` 回传给 `ProductShell` 的真实 state。验证：先写 RED 测试确认 runtime 仍暴露静态字段，再修复；`npm test -- --run tests/product-shell/productRuntime.test.ts`（2 tests passed）、产品壳/证据/边界相关测试（106 tests passed）、Live2D controller/smoke 相关测试（6 passed / 1 skipped）、`npm test -- --run`（51 files passed / 3 files skipped；548 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；密钥形态文件名扫描无命中；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 15:01：真实 TTS smoke 的播放闭环继续收紧：`tests/integration/ttsSmoke.test.ts` 在真实 TTS -> presentation -> audio cache -> playback -> Live2D fallback 路径里，播放结束后不仅要求 Live2D plan 回到 `idle:fallback`，还必须看到同一个 `ReplyPresentation.voice.playback` 写回 `{ status: "ended" }`；新增 `ttsSmokeBoundary.test.ts` 防止以后只检查 Live2D 回 idle、却漏掉 UI/闭环面板依赖的 voice playback 状态。验证：先写 RED 边界测试确认 smoke 缺少 playback settled 断言，再修复；`npm test -- --run tests/integration/ttsSmokeBoundary.test.ts`（1 test passed）、`npm run test:smoke:tts` 在无真实 TTS 配置时明确 skip、presentation/evidence 测试（90 tests passed）、smoke/report 脚本边界测试（45 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；549 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；密钥形态文件名扫描无命中；`npm run test:smoke:deepseek`、`npm run test:smoke:live2d` 在无真实配置时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 15:08：真实 smoke runner 增加“skipped 不算通过”防线：如果子进程 exit 0 但 Vitest 摘要显示 `Test Files/Tests skipped` 且没有 passed/failed 测试，`runRealSmoke` 会把该 run 写成 `failed`，reason 为 `smoke_tests_skipped`，并返回非 0；`realSmokeEnv` 只保存白名单通用失败原因，不信任任意 `result.error`，避免 provider 输出或密钥文本进入报告。当前 Live2D 代码通路已经接入 `pixi-live2d-display/cubism4`、Cubism Core 加载确认、产品壳真实 renderer state 和可见像素 smoke；但因为本机尚未提供真实 `GALPET_LIVE2D_MODEL_URL` 与 `GALPET_LIVE2D_CUBISM_CORE_URL`，真实 Live2D smoke 仍是 skipped，不能视为产品验收完成。验证：先写 RED 测试确认 skipped 会被误报为 CLI exit 0，再修复；`npm test -- --run tests/scripts/runRealSmokeCli.test.js tests/scripts/realSmokeEnv.test.js tests/scripts/realSmokeStatus.test.js tests/scripts/verifyRealSmokeReport.test.js`（48 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；550 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 在无真实 Live2D URL 时 skip；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 15:28：产品真实 TTS 证据边界收紧为 `volcengine-http`，Memory Lab 的 `minimax-demo` 仍可作为调试/语音实验入口，但不能让 `/product.html` 的消息语音或闭环验收显示成真实产品 TTS。Memory Lab 同时移除旧 `Agentic Lab Runtime`/`Timing Gate`/`Tool Registry` 伪链路，不再在 `LocalBrain` 外自建一套 action planner；被动回复调试只展示真实 `LocalBrain.receiveUserMessage`、`ActionDecisionCenter`、工具执行、PromptLog、AI/TTS/Image 调用和存储 diff。验证：`npm test -- --run tests/memory-lab/memoryLabRuntime.test.ts tests/memory-lab/memoryLabPage.test.tsx`（32 tests passed）、产品证据和 smoke 脚本边界测试（131 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；550 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 仍因未配置真实 Live2D 模型/Core URL 而 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 16:19：真实 smoke 覆盖要求补齐到 AI/TTS/Live2D 三段，只有 AI+TTS 通过但缺 Live2D renderer 证据时，`runRealSmoke` 会把报告判为 incomplete 并非 0 退出；AI-only 报告也会显式缺 TTS 与 Live2D。Memory Lab 主动 tick/open/continue 的旧 `agentic_lab` 类型、helper 和执行日志分支已清理，主动调试只保留真实 `LocalBrain.tick()`、`openProactiveCandidate()`、`receiveProactiveMessage()` 与 `ProactiveEngine` 诊断。当前验证：`npm test -- --run tests/memory-lab/memoryLabRuntime.test.ts tests/memory-lab/memoryLabPage.test.tsx tests/scripts/runRealSmokeCli.test.js tests/scripts/realSmokeEnv.test.js`（59 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；553 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 在无真实 Live2D URL 时仍 skipped；`npm run test:smoke:status` 为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 16:24：产品壳 Live2D renderer 失败不再只是黑盒 `renderer failed`；`ProductLive2DStage` 会把安全化后的失败原因回传给 `/product.html` 链路证据区，同时把模型/Core URL 等资产路径替换为 `[asset-url]`，便于接真实模型时诊断 Cubism Core 未安装、模型加载失败等问题，但不把资产链接写入 UI 证据文本。验证：先写 RED 测试确认失败原因缺失，再修复；`npm test -- --run tests/product-shell/productShellActions.test.tsx`（16 tests passed）、Live2D/产品证据相关测试（94 passed / 1 skipped）、`npm test -- --run`（52 files passed / 3 files skipped；554 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 在无真实 Live2D URL 时仍 skipped；`npm run test:smoke:status` 为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 16:27：产品设置里的 Live2D 模型资产自检不再把不可用引用资源的完整 URL/签名参数显示到 UI；自检仍会请求真实引用资源，但失败详情统一显示为 `Live2D 引用资源不可用：[asset-url] (status)`。这样接私有 CDN、签名 query 或本地模型路径时，设置页不会把资产地址写进可截图/可复制的诊断文本。验证：先写 RED 测试确认旧实现会暴露 `assets.example...signature`，再修复；`npm test -- --run tests/product-shell/productConnectionChecks.test.ts tests/product-shell/productShellActions.test.tsx tests/product-shell/productSettings.test.ts`（32 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；554 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 在无真实 Live2D URL 时仍 skipped；`npm run test:smoke:status` 为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 16:56：Memory Lab 被动回复调试彻底移除旧 `agentic_lab` trace/type/UI 面板；被动回复不再在 `LocalBrain` 外额外拼一条“Passive Agentic Runtime”，只保留真实 `LocalBrain.receiveUserMessage` step、`ActionDecisionCenter`、tool execution log、PromptLog、AI/TTS/Image 调用、layer trace 和 storage diff。验证：关键词扫描确认 `agentic_lab`/`trace.agentic`/`AgenticTracePanel` 在 Memory Lab 源码和测试中无命中；`npm test -- --run tests/memory-lab/memoryLabRuntime.test.ts tests/memory-lab/memoryLabPage.test.tsx tests/product-shell/productConnectionChecks.test.ts`（46 tests passed）。
- 2026-06-11 16:57：产品设置连接检查的错误归因修正：TTS 外层异常恢复使用通用安全错误文本，不再误用 Live2D `[asset-url]` 文案；Live2D 资产自检仍保留模型/Core/引用资源 URL 脱敏。验证：`npm test -- --run`（52 files passed / 3 files skipped；556 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:02：真实 smoke 报告的 Live2D runtime summary 继续收紧；`verifyRealSmokeReport` 现在要求 `runtimeSummary.live2d.renderer` 必须精确为 `pixi-live2d-display/cubism4`，`fallback` 或任意非真实 renderer 名称即使 coverage item/run 都写成 passed 也会被拒绝，避免报告层把 fallback 当成真实 Live2D 验收。验证：先写 RED 测试确认 `fallback` renderer 会被误放行，再修复；`npm test -- --run tests/scripts/verifyRealSmokeReport.test.js`（20 tests passed）、smoke 脚本相关测试（51 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；557 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:06：真实 smoke 报告的 TTS runtime summary 与产品 adapter 对齐；`buildRealSmokeReport` 现在写入 `runtimeSummary.tts.provider = volcengine-http`，`verifyRealSmokeReport` 会拒绝 `volcengine`、`test-tts` 等非真实 HTTP adapter provider 名称，避免报告层把泛用供应商名或测试 provider 当成真实产品语音闭环。验证：先写 RED 测试确认 `volcengine` 会被误放行，再修复；`npm test -- --run tests/scripts/runRealSmokeCli.test.js tests/scripts/realSmokeEnv.test.js tests/scripts/realSmokeStatus.test.js tests/scripts/verifyRealSmokeReport.test.js`（52 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；558 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:09：真实 smoke 报告的 AI runtime summary 加入白名单和 runLabel 匹配；`verifyRealSmokeReport` 只接受 `deepseek`、`ark`、`custom` 三类真实 OpenAI-compatible provider，并要求它们分别对应 `DeepSeek`、`Ark AI`、`Custom AI` run label，`mock`/测试 provider 或 provider/runLabel 错配不能再出现在 passed 报告里。验证：先写 RED 测试确认 `mock` provider 会被误放行，再修复；`npm test -- --run tests/scripts/runRealSmokeCli.test.js tests/scripts/realSmokeEnv.test.js tests/scripts/realSmokeStatus.test.js tests/scripts/verifyRealSmokeReport.test.js`（53 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；559 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:15：Live2D Cubism Core loader 补齐重复脚本状态处理；`loadCubismCoreScript` 现在会记录 `loading/loaded/error`，再次遇到已加载但未安装 `Live2DCubismCore` 的坏脚本时会立即交给 runtime 校验失败，遇到已失败脚本会立即返回 `Cubism Core load failed`，不会让产品壳真实 renderer 长期卡在 loading，也不会继续加载模型资源。当前本机仍未发现可用 `model3.json`、`.moc3` 或 Cubism Core 资产，因此真实 Live2D smoke 仍不能验收完成。验证：先写 RED 测试确认旧脚本会等待超时/无法快速失败，再修复；`npm test -- --run tests/live2d/pixiLive2DController.test.ts`（7 tests passed）、Live2D/产品壳相关测试（112 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；562 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:19：Live2D Cubism Core loader 增加脚本加载超时；真实 renderer 注入 Core `<script>` 后如果 CDN、权限或本地服务既不触发 `load` 也不触发 `error`，15 秒后会标记为 `error` 并抛出 `Cubism Core load timed out`，产品壳会走已脱敏的 renderer failed/fallback，而不是永久显示“加载真实 Live2D”。测试可传短 timeout 验证悬挂脚本路径；这仍只是运行态硬化，不代表真实模型资产已验收。验证：先写 RED 测试确认悬挂脚本保持 `loading`，再修复；`npm test -- --run tests/live2d/pixiLive2DController.test.ts`（8 tests passed）、Live2D/产品壳相关测试（113 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；563 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:23：产品页 Live2D renderer 证据和 smoke 口径对齐；`ProductLive2DStage` 现在会以 `preserveDrawingBuffer` 创建 Pixi renderer，并在 attach 前等待 canvas 可见像素证据，只有 `assertCanvasHasVisiblePixels()` 通过才把状态置为 `real`。如果 controller 创建成功但画布仍为空白/低覆盖，会销毁 controller、保持 fallback failed，并把脱敏失败原因写入链路证据；产品页不再只凭 controller resolve 显示“真实 Live2D”。验证：先写 RED 测试确认空画布会被误报为 real，再修复；`npm test -- --run tests/product-shell/productShellActions.test.tsx`（17 tests passed）、Live2D/产品壳相关测试（114 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；564 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:25：产品壳链路证据文案同步收紧；`live2d renderer` 的 ok detail 从 `real renderer attached` 改为 `real renderer visible pixels verified`，让右侧证据面板明确表示已经过 canvas 可见像素检查，而不是只完成 controller attach。验证：先改测试确认旧文案仍会出现，再修复；`npm test -- --run tests/product-shell/productEvidence.test.ts tests/product-shell/productShellActions.test.tsx`（88 tests passed）、Live2D/产品壳相关测试（114 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；564 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:32：产品闭环验收的 `presentation_loop` 不再只用“最新消息有可用 `ReplyPresentation` + 当前 renderer real”判定通过；`ProductShell` 现在保留最近一次非 idle/audio 的结构化 Live2D presentation plan，并在会生成/重播表现的动作开始前清空旧 plan，`buildProductCoreLoopChecklist` 必须看到该 plan 与最新 message-bound presentation 的 expression/enter/speaking/exit 完全匹配才会 passed。刷新后的历史 presentation、上一条回复遗留的相同 renderer、或没有实际执行当前表现的 real renderer 不能拼出假闭环。验证：先写 RED 测试确认旧逻辑会把存储 presentation + real renderer 误报 passed，再修复；`npm test -- --run tests/product-shell/productEvidence.test.ts tests/product-shell/productShellActions.test.tsx tests/product-shell/productShellBoundary.test.ts`（108 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；566 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:34：产品壳右侧 runtime evidence 的 `presentation` chip 与真实 renderer 状态对齐；当传入 `live2dRendererMode` 时，即使最新 message-bound `ReplyPresentation` 有完整 Live2D 字段，只要 renderer 仍是 fallback/loading/failed，`presentation` 也保持 waiting 并显示 `waiting for real Live2D renderer evidence`。这样 runtime evidence 不会出现 presentation 绿色、renderer 失败/等待的互相打架状态。验证：先写 RED 测试确认 fallback renderer 下 presentation chip 会误绿，再修复；Live2D/产品壳相关测试（135 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；567 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:38：Live2D presentation plan 绑定具体 `messageId`；`PresentationOrchestrator`、消息级语音重播和补生成动作都会把 messageId 写入 `Live2DPerformancePlan`，`presentation_loop` 除了 expression/enter/speaking/exit 外还要求 plan.messageId 与最新 message-bound presentation.messageId 一致。同动作的旧消息 plan 不能再冒充当前消息的真实 Live2D 表现。验证：先写 RED 测试确认旧 message plan 会误匹配当前 presentation，再修复；presentation/product shell/Live2D 相关测试（131 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；568 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:41：`Live2DControllerHub.onPerform` 语义收紧为“renderer 已执行成功的 plan 证据”；有 attached renderer 时，只有至少一个 renderer `perform()` 成功后才通知 ProductShell，所有 renderer 都失败时不会产生 performed 证据；无 renderer 时仍保留 fallback 展示用通知。新 renderer attach 后如果成功 replay 最新 plan，会补发 performed 证据；ProductShell 在 renderer 进入 fallback/loading/failed 时会清空 presentation plan，避免失败 renderer 之后残留旧证据。验证：先写 RED 测试确认唯一 renderer 抛错仍会触发 onPerform，再修复；Live2D/presentation/product shell 相关测试（132 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；569 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:45：产品语音闭环证据继续收紧：`voice_loop` 和运行态 `voice` chip 不再把持久化的 playback `playing` 当成完成证据，必须看到同一最新 message-bound presentation 的真实 TTS audio asset、viseme 口型和 playback `ended` 才能标记通过/ok；`playing` 只表示等待完成播放证据，避免刷新恢复或历史播放中状态冒充“最后回复已完成语音播放”。验证：先写 RED 测试确认 `playing` 会误报 green/passed，再修复；`npm test -- --run tests/product-shell/productEvidence.test.ts`（77 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；571 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:52：`ReplyPresentation.voice.playback` 增加 `startedAt/endedAt` 时间线；`PresentationOrchestrator` 和产品消息级语音重播都会在播放开始时写 `startedAt`，播放结束/中途失败时保留同一 `startedAt` 并写 `endedAt`。产品 `voice_loop` 与运行态 `voice` chip 只有在最新 message-bound presentation 同时具备真实 TTS audio asset、viseme、playback `ended`、合法 `startedAt/endedAt` 且 endedAt >= startedAt 时才标记通过/ok；旧数据里只有 `{ status: "ended" }` 的播放记录会停在 `waiting for playback timing evidence`。验证：先写 RED 测试确认正常回复、重播和验收层都会漏掉 timing，再修复；`npm test -- --run tests/presentation/presentationOrchestrator.test.ts tests/product-shell/productEvidence.test.ts tests/product-shell/productVoiceActions.test.ts`（103 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；573 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:55：真实 TTS smoke 跟随播放时间线口径收紧；`tests/integration/ttsSmoke.test.ts` 现在不仅要求真实 TTS -> presentation -> audio cache -> playback -> Live2D idle fallback 后 `voice.playback.status = ended`，还会断言 `startedAt/endedAt` 存在且 endedAt >= startedAt。`ttsSmokeBoundary` 同步检查 smoke 源码必须包含这些断言，避免以后回退成只看 ended 状态。验证：先写 RED 边界测试确认旧 smoke 缺 timing 断言，再修复；`npm test -- --run tests/integration/ttsSmokeBoundary.test.ts`（1 test passed）；`npm run test:smoke:tts` 因未配置真实 TTS 凭据仍 skipped；`npm test -- --run`（52 files passed / 3 files skipped；573 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 17:58：产品展示层同步播放时间线证据；runtime evidence 的 `voice` detail 会在 playback ended 后显示 `timing recorded` 或 `timing missing`，消息级 presentation 文案会显示“播放时间线已记录”或“等待播放时间线”。这样闭环验收要求的 `startedAt/endedAt` 不再只藏在数据结构里，用户和 Debug 面板能直接看出语音播放证据是否完整。验证：先写 RED 测试确认两个展示层仍只显示 `playback ended`，再修复；`npm test -- --run tests/product-shell/productEvidence.test.ts tests/product-shell/productPresentationFormat.test.ts`（88 tests passed）、`npm test -- --run`（52 files passed / 3 files skipped；576 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 18:01：真实 Live2D browser smoke 跟随 message-bound 表现口径收紧；`tests/integration/live2dSmoke.test.ts` 现在会通过 `Live2DControllerHub` 执行带 `messageId: "smoke_msg_live2d_1"` 的 presentation plan，并用 `onPerform` 记录真实 renderer 执行成功后的 `messageId:speakingMotion:mouth`，断言为 `smoke_msg_live2d_1:soft_talk:audio`。这样未来接入真实模型后，smoke 不再只证明“模型能动/画布有像素”，还证明 renderer 执行的是可绑定到具体回复消息的表现计划。验证：先写 RED 边界测试确认旧 smoke 缺 messageId/onPerform 断言，再修复；`npm test -- --run tests/integration/live2dSmokeBoundary.test.ts`（1 test passed）、`npm test -- --run`（53 files passed / 3 files skipped；577 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 18:04：真实 smoke 报告层同步 Live2D message-bound evidence；`buildRealSmokeReport`、`verifyRealSmokeReport` 和 `realSmokeStatus` 现在只接受 `live2d_real_renderer` coverage 的 testName 为 `renders visible pixels and executes a message-bound presentation plan through the real Pixi Live2D renderer`，旧的“visible pixels only”文案会把 passed 报告判为 invalid。这样报告层不会落后于真实 Live2D browser smoke 的 messageId/onPerform 语义。验证：先写 RED 测试确认 verifier 会放行旧文案、report 仍生成旧文案，再修复；`npm test -- --run tests/scripts/verifyRealSmokeReport.test.js tests/scripts/realSmokeEnv.test.js tests/scripts/realSmokeStatus.test.js`（48 tests passed）、`npm test -- --run tests/integration/live2dSmokeBoundary.test.ts`（1 test passed）、`npm test -- --run`（53 files passed / 3 files skipped；577 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 18:07：真实 smoke 报告层同步 TTS timed playback evidence；`tests/integration/ttsSmoke.test.ts` 的第二个 smoke 名称改为 `runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback`，`buildRealSmokeReport`、`verifyRealSmokeReport` 和 `realSmokeStatus` 对 `audio_cache`、`visemes`、`playback_interface`、`live2d_idle_fallback` 都只接受这个带 timed playback 的 testName。旧的“cache/lip-sync/playback”泛文案会把 passed 报告判为 invalid，避免报告层落后于 `startedAt/endedAt` 播放时间线要求。验证：先写 RED 测试确认 verifier 会放行旧 TTS playback 文案、report 仍生成旧文案，再修复；`npm test -- --run tests/scripts/verifyRealSmokeReport.test.js tests/scripts/realSmokeEnv.test.js tests/scripts/realSmokeStatus.test.js tests/integration/ttsSmokeBoundary.test.ts`（49 tests passed）；`npm run test:smoke:tts` 因未配置真实 TTS 凭据仍 skipped；`npm test -- --run`（53 files passed / 3 files skipped；577 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:live2d` 因未配置真实 Live2D 模型/Core URL 仍 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 18:13：真实 AI smoke 的普通聊天路径补齐 action-decision-backed evidence；`tests/integration/deepseekSmoke.test.ts` 的 LocalBrain 用户消息回复 smoke 现在必须看到同一条用户消息 id 绑定的 `passive_reply/reply_text/reply` action decision，报告层 `localbrain_chat_reply` coverage 的 testName 同步改为 `runs a real action-decision-backed LocalBrain user-message reply flow`，旧的“只说明 user-message reply flow”文案会被 `verifyRealSmokeReport` 判为 invalid。这样真实 smoke 不再只证明模型回了文字和 PromptLog 成功，而是证明普通回复也由 `ActionDecisionCenter` 决策后进入 AI 生成。验证：先写 RED 测试确认 smoke 缺少 passive decision 断言且 report/verifier 仍接受旧文案，再修复；`npm test -- --run tests/integration/deepseekSmokeBoundary.test.ts tests/scripts/realSmokeEnv.test.js tests/scripts/realSmokeStatus.test.js tests/scripts/verifyRealSmokeReport.test.js`（50 tests passed）；刻意清空 AI env 后 `npm run test:smoke:deepseek` 为 1 file skipped / 4 tests skipped；刻意清空 Live2D URL 后 `npm run test:smoke:live2d` 为 1 file skipped / 1 test skipped；本机项目树未发现 `.model3.json` 或 `.moc3` 资产，真实 Live2D smoke 仍不能验收完成；`npm test -- --run`（53 files passed / 3 files skipped；578 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 18:19：主动会话续聊从普通 `reply_text/reply` 中拆出独立 action；`ActionDecisionCenter.decideProactiveContinue()` 现在落 `proactive_continue/continue_proactive_chat`，Memory Lab 的行动链路会显示 `Tool continue_proactive_chat`，但文本生成仍继续走 Replyer，便于区分“主动会话为什么继续回复”和“由哪个生成器产出文本”。真实 AI smoke 的事件背书主动链路也从 `tick -> openProactiveCandidate` 扩展为 `tick -> openProactiveCandidate -> receiveProactiveMessage`，并要求同一 session/event 的 `proactive_continue/continue_proactive_chat` action decision；真实 smoke 报告 coverage 增加 `proactive_session_continue`，完整 passed 报告现在必须有 12 项 coverage。验证：先写 RED 测试确认旧实现仍记录 `reply_text/reply`、真实 AI smoke 缺少主动续聊、report/verifier 仍以 11 项为完整，再修复；`npm test -- --run tests/brain/actionDecisionCenter.test.ts tests/integration/coreBrain.test.ts tests/memory-lab/memoryLabRuntime.test.ts`（83 tests passed）、`npm test -- --run tests/integration/deepseekSmokeBoundary.test.ts`（3 tests passed）、`npm test -- --run tests/scripts/realSmokeEnv.test.js tests/scripts/realSmokeStatus.test.js tests/scripts/verifyRealSmokeReport.test.js`（48 tests passed）；刻意清空 AI env 后 `npm run test:smoke:deepseek` 为 1 file skipped / 4 tests skipped；刻意清空 Live2D URL 后 `npm run test:smoke:live2d` 为 1 file skipped / 1 test skipped；`npm test -- --run`（53 files passed / 3 files skipped；579 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 18:25：干净产品壳的 `proactive_loop` 与真实 AI smoke 对齐；闭环面板不再只凭 event-backed teaser、open action 和 proactive session opening 判定通过，还必须看到主动会话里的用户输入、女主续聊回复、`reply` PromptLog 响应文本、以及同一 session/event 时间窗内的 `proactive_continue/continue_proactive_chat` action decision。缺少主动续聊时会停在 `waiting for proactive continuation action decision and reply evidence`，避免产品页把“用户只打开了通知”误报成完整主动会话闭环。同时修复 `ReplyLayerTrace.characterLore` 类型过窄导致 build 不能读取 accepted character lore provenance 的问题。验证：先写 RED 测试确认旧产品壳会把未续聊 proactive loop 误判 passed，再修复；`npm test -- --run tests/product-shell/productEvidence.test.ts`（80 tests passed）、产品壳相关测试（115 tests passed）、核心/真实 smoke 边界测试（68 tests passed）；`npm test -- --run`（53 files passed / 3 files skipped；580 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；刻意清空 AI env 后 `npm run test:smoke:deepseek` 为 1 file skipped / 4 tests skipped；刻意清空 Live2D URL 后 `npm run test:smoke:live2d` 为 1 file skipped / 1 test skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`。
- 2026-06-11 18:35：修复主动候选池和 Memory Lab runtime 测试对单候选/固定日志顺序的旧假设；候选池现在允许多来源候选同时 ready，runtime trace 会验证关键 `timing_gate`、`ActionDecisionCenter`、tool、`ProactiveEngine` 节点存在，同时保留真实 source/external 日志可插入的空间。`externalSignals` 的 RSS XML 解析改用局部结构类型访问 `globalThis.DOMParser`，避免 node tsconfig 因全局 `DOMParser/Element` 类型缺失而无法 build。验证：`npm test -- --run tests/memory-lab/memoryLabPage.test.tsx`（23 tests passed）、`npm test -- --run tests/memory-lab/memoryLabRuntime.test.ts`（10 tests passed）、`npm test -- --run`（55 files passed / 3 files skipped；585 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；清空 AI/TTS/Live2D env 后 `npm run test:smoke:deepseek`、`npm run test:smoke:tts`、`npm run test:smoke:live2d` 均 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 18:41：产品壳 Live2D 资产自检的引用解析改为 URL 语义；`model3.json` 中的 `Moc`、`Textures`、`Motions` 等相对引用会按模型文件 URL 规范化，支持真实模型包常见的 `../textures/...`、query/hash 和本地绝对路径，不再用字符串拼接把未规整的 `../` 路径传给 fetch。`fetchWithTimeout` 的超时包装错误也补上原始 `cause`，保留外部信号排错链路。验证：先写 RED 测试确认旧实现会把 `../textures` 当成不可达资产，再修复；`npm test -- --run tests/product-shell/productConnectionChecks.test.ts`（14 tests passed）、`npm test -- --run tests/product-shell`（151 tests passed）、`npm test -- --run tests/product-shell/productConnectionChecks.test.ts tests/memory-lab/memoryLabRuntime.test.ts`（25 tests passed）、`npm test -- --run`（55 files passed / 3 files skipped；586 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；清空 AI/TTS/Live2D env 后三项 smoke 均 skipped；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中。
- 2026-06-11 18:55：真实 Live2D renderer 的动作执行证据继续收紧；`PixiLive2DController.perform()` 选中模型 motion group 后，如果 `model.motion()` reject 或返回 false，会抛出 `Live2D motion failed: <group>`，让 `Live2DControllerHub` 不再把失败动作误记为 renderer 已执行。这样真实 browser smoke 不能只靠“画布有像素”冒充 message-bound motion plan 成功。验证：先写 RED 测试确认旧 controller 会吞掉 motion 错误，再修复；`npm test -- --run tests/live2d/pixiLive2DController.test.ts tests/live2d/live2DControllerHub.test.ts`（12 tests passed）、`npm test -- --run`（55 files passed / 3 files skipped；587 tests passed / 7 tests skipped）、`npm run lint`、`npm run build` 均通过；`npm run test:smoke:status` 仍为 `missing_report/report_file_not_found`；密钥形态文件名扫描无命中；本地 dev server 已响应 `/product.html`。

## 0. 这版到底要落地什么

这版要落地的是一个真实产品闭环：

```text
本地状态 + 当前时间 + 记忆 + 关系
-> AI 生成她今天可能经历的事
-> 本地主动引擎判断她该不该联系用户
-> AI 生成主动消息或对话回复
-> 保存消息、记忆、关系、动态、PromptLog
-> 文字 + 语音合成 + 口型 + Live2D 动作呈现
```

关键点：

- 产品控制权在 `HerDayPlanner`、`ProactiveEngine`、`LocalBrain`，不是 UI 路由。
- 甜品店、散步、考试、生日、游戏新闻等只是一种 `HerDayEvent` 内容主题，不能变成固定流程控制器。
- AI 要生成结构化对象，前端只渲染对象；前端不硬编码“下一句台词”。
- 没有真实 AI 配置时，只允许进入明确标注的开发/测试模式，不能伪装成正式产品。
- 每一次她为什么说话，都要能在 Debug Panel 里追到原因：事件、记忆、关系、冷却、PromptLog、模型输出。

一期不做：

- 不做桌面系统级宠物窗口。
- 不做摄像头、ASR、全双工语音通话。
- 不做账号、支付、云同步。
- 不做真正系统通知，Web MVP 用 App 内锁屏/通知模拟器。
- 不把 Live2D 模型是否到位作为产品闭环阻塞项；先用接口和 fallback 跑通。

## 1. 参考开源项目与取舍

### 1.1 MaiBot：第一参考

参考：[Mai-with-u/MaiBot](https://github.com/Mai-with-u/MaiBot)

参考理由：

- 它不是把 LLM 包成工具助手，而是在做“数字生命”式的长期陪伴。
- 它重视什么时候说、什么时候不说，这正好对应 GalPet 的主动发言控制。
- 它的长期记忆、用户画像、说话风格、非助手化表达，对我们的 `Memory`、`RelationshipState`、`Persona`、`ReplyStyle` 有直接参考价值。

怎么用：

- 学“生命感”和主动性判断，不照搬代码。
- 学记忆/用户信息/关系理解的建模方向，不照搬数据结构。
- 学回复不要像客服和 ChatGPT，而要像一个具体的人。

边界：

- 当前 GitHub 仓库显示 MaiBot 是 GPL-3.0。我们只能研究思路，不能复制源码进本项目。
- MaiBot 主要面向 bot/群聊场景；GalPet 是 App + 角色舞台 + Live2D + 语音 + 主动会话 + 动态流，不能直接套它的产品形态。

### 1.2 Project AIRI：角色运行容器参考

参考：[moeru-ai/airi](https://github.com/moeru-ai/airi)

参考理由：

- 它把 AI 角色放在 Web/桌面等多端容器中运行。
- 适合参考“角色 runtime”和“舞台 UI”之间如何拆层。
- TypeScript 技术栈和 Live2D/VTuber 方向与本项目接近。

怎么用：

- 参考角色 runtime、舞台、平台适配的边界。
- 参考 Web/桌面多端组织方式，为后续 Capacitor/桌面形态留口子。

边界：

- AIRI 不是 Galgame 关系产品，不负责我们的亲密度、事件池、主动会话和动态回流。
- AIRI 是 MIT，许可风险低，但一期仍优先学习架构边界，不做源码搬运。

### 1.3 Open-LLM-VTuber：语音与 Live2D 管线参考

参考：[Open-LLM-VTuber/Open-LLM-VTuber](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber)

参考理由：

- 它的重点是 LLM + TTS/语音 + Live2D 表现。
- 适合参考 TTS provider 抽象、播放状态、表情映射、语音打断等模块边界。

怎么用：

- 参考 `TTSAdapter`、`AudioPlayer`、`Live2DController` 的拆分。
- 参考“模型情绪 -> 表情/动作/语气”的映射思路。

边界：

- 一期不做 ASR、摄像头、完整 VTuber 直播形态。
- GitHub API 当前对它的 license 标识是 `NOASSERTION/Other`，因此只做概念参考，不搬代码。
- Live2D 示例模型通常有独立授权，不能默认商用。

### 1.4 pixi-live2d-display 与 Live2D Web Samples：后续真 Live2D 接入参考

参考：

- [guansss/pixi-live2d-display](https://github.com/guansss/pixi-live2d-display)
- [Live2D/CubismWebSamples](https://github.com/Live2D/CubismWebSamples)

参考理由：

- `pixi-live2d-display` 是 Web/PixiJS 下加载和控制 Live2D 模型的成熟方向。
- Live2D 官方 Web Samples 可用于理解 Cubism Web 的模型加载、动作、表情和渲染约束。

怎么用：

- 一期先定义 `Live2DController` 接口和 fallback。
- 二期接入真实模型时，再把 `FallbackLive2DController` 替换成 PixiJS/Live2D 实现。

边界：

- 不让真实模型资产阻塞一期 AI 闭环。
- 模型、SDK、示例素材分别看授权。

### 1.5 Dexie 与 Capacitor SQLite：本地优先存储参考

参考：

- [Dexie.js docs](https://dexie.org/docs/Dexie.js)
- [capacitor-community/sqlite](https://github.com/capacitor-community/sqlite)

参考理由：

- Web MVP 用 Dexie/IndexedDB，开发快，便于调试和查询。
- 后续移动端用 Capacitor SQLite 承接本地数据库、迁移和加密方向。

怎么用：

- 所有业务逻辑只依赖 `StorageAdapter`。
- Web 版实现 `DexieStorageAdapter`。
- 测试实现 `InMemoryStorageAdapter`。
- 移动端后续实现 `CapacitorSQLiteStorageAdapter`。

边界：

- `brain/` 和 `ai/` 不能直接 import Dexie。
- 数据迁移必须通过 adapter 层，不把 IndexedDB 细节扩散到产品逻辑。

### 1.6 DeepSeek API：一期模型接口参考

参考：[DeepSeek Chat Completion API](https://api-docs.deepseek.com/api/create-chat-completion)

参考理由：

- 一期使用 DeepSeek-compatible Chat Completion。
- AI 输出必须尽量用 JSON schema 约束，减少自然语言解析。
- 后续 JSON-only prompt 变脆时，再考虑 function/tool calling。

边界：

- API Key 只放 `.env.local` 或本地安全存储，绝不提交。
- `MockAIClient` 只用于测试和开发模式，不用于伪造正式产品体验。

### 1.7 暂不作为一期核心依赖的项目类型

- 暂不引入复杂 Agent graph 框架。一期不是多工具工作流，而是稳定产品闭环。
- 暂不引入后端 bot 框架。GalPet 的核心不是群聊机器人，而是本地优先 App。
- 暂不依赖完整 VTuber 栈。语音和 Live2D 要接入，但产品闭环先由 AI 日程、主动发言、关系和呈现管线完成。

## 2. 用户用例

### 用例 A：用户主动发消息

用户打开 App，直接输入一句自然语言。GalPet 读取当前关系、近期对话、长期记忆、她今天的状态和当前时间，生成回复。最终用户看到的不是一段干巴巴文字，而是一段角色表演：气泡文字、语音、口型、表情、动作和轻微关系变化。

验收：

- 用户消息和角色回复都落库。
- 回复来自真实 AI，或者处于明确标注的测试模式。
- 记忆抽取异步执行并落库。
- 关系变化经过本地策略校验，不能让模型随便改数值。
- 回复进入 `PresentationOrchestrator`，生成 TTS 和 Live2D 表现计划。

### 用例 B：她自己安排今天

App 启动、跨天、长时间未打开、或调试触发时，`HerDayPlanner` 让 AI 结合日期、关系、记忆和近期对话，生成/更新她今天可能发生的事件池。

用户不一定马上看见这些事件。事件池是她“生活感”的来源，也是主动发言的候选来源。

验收：

- 生成的是 `HerDayEvent[]`，不是 UI 台词。
- 事件包含时间窗、情绪、主题、联系欲望、打扰风险、可能媒体、记忆锚点。
- 事件池保存到本地，并能在 Debug Panel 查看。
- 用户记忆变化后，下一次日程生成能体现变化。

### 用例 C：她主动出现

`ProactiveEngine` 周期性读取事件池、关系、静默设置、冷却时间、近期互动和打扰风险，判断她现在该不该联系用户。如果有候选通过，本地引擎再让 AI 生成一条短的主动提示。

Web MVP 里，这条提示显示为 App 内锁屏/通知模拟器；后续移动端再接系统通知。

验收：

- 没有 `HerDayEvent` 就不能凭空生成强主动消息。
- 每个主动候选都有 event id、score、reason、cooldown 判断和打扰风险。
- 提示文案由 AI 生成，UI 不硬编码剧情台词。
- 被用户忽略、打开、回复都会改变候选状态。

### 用例 D：用户打开主动消息

用户点开她主动发来的提示后，系统创建 `ProactiveSession`。AI 根据候选事件、记忆、关系和当前上下文，扩展成一段可互动的小场景：开场消息、可选回应、媒体描述、表情/动作提示、语音风格提示。

验收：

- 开场消息来自 `AIClient.generateProactiveSession`。
- 可选回应来自 AI 输出，但要经过本地 policy 过滤。
- 每一句角色台词都进入 TTS + Live2D 呈现管线。
- 用户可选按钮回复，也可以自由输入；自由输入必须保留当前 `ProactiveSession` 和事件上下文，再回到 AI 回复闭环。
- 用户可以结束主动会话；结束后输入框回到普通聊天上下文。

### 用例 E：她发动态，用户点赞

某个 `HerDayEvent` 可以被 `FeedEngine` 生成一条动态。用户点赞后，系统把这次点赞作为上下文，让 AI 生成一条私聊回流消息。

验收：

- 动态来自事件状态，不是固定列表。
- 点赞状态落库。
- 回流消息 source 标记为 `feed_backflow`。
- 回流消息同样有语音和 Live2D 表现。

## 3. 一期功能列表

用户可见功能：

- 聊天：用户自由输入，角色真实 AI 回复。
- 主动提示：她会基于自己的日程和关系状态主动出现。
- 主动会话：点开主动提示后进入一段 AI 生成的小会话。
- 动态流：她可以发布来自今日事件的动态，用户可以点赞。
- 语音播放：角色回复可调用用户提供的 TTS API 合成语音。
- Live2D 表现：一期有 fallback 舞台，接口完整；后续替换真实模型。
- 设置页：配置 AI Key、TTS Key、测试模式、静默时段。
- Debug Panel：查看事件、候选、PromptLog、关系变化、TTS 状态。

内部核心功能：

- `AIClient`：统一模型调用入口。
- `DeepSeekClient`：真实模型实现。
- `MockAIClient`：仅测试/开发模式。
- `HerDayPlanner`：生成她今天的事件池。
- `ProactiveEngine`：决定主动联系时机。
- `LocalBrain`：消息、记忆、关系、动态、主动会话总编排。
- `MemoryExtractor`：从用户话语中提取长期记忆候选。
- `RelationshipPolicy`：约束模型建议的关系变化。
- `FeedEngine`：从事件生成动态和点赞回流。
- `PresentationOrchestrator`：把回复变成文字、语音、口型、动作。
- `StorageAdapter`：隔离 Web/移动端存储实现。
- `PlatformAdapter`：隔离 Web App 内提示、后续手机通知/小组件等平台呈现。
- `PromptLogStore`：记录每次 AI 调用输入、输出、错误和耗时。

## 4. 核心数据对象

一期必须先把这些对象做实，再做 UI。

```ts
type Message = {
  id: string;
  role: 'user' | 'heroine' | 'system';
  source: 'chat' | 'proactive' | 'feed_backflow' | 'debug';
  text: string;
  createdAt: string;
  relatedEventId?: string;
  relatedMemoryIds?: string[];
  presentationId?: string;
};

type Memory = {
  id: string;
  kind: 'preference' | 'habit' | 'fact' | 'relationship' | 'promise';
  summary: string;
  evidenceMessageIds: string[];
  confidence: number;
  lastUsedAt?: string;
  createdAt: string;
};

type RelationshipState = {
  affection: number;
  trust: number;
  familiarity: number;
  mood: 'low' | 'calm' | 'bright' | 'shy' | 'upset';
  stage: 'stranger' | 'acquaintance' | 'friend' | 'close';
  updatedAt: string;
};

type HerDayEvent = {
  id: string;
  title: string;
  summary: string;
  timeWindow: { start: string; end: string };
  mood: string;
  tags: string[];
  contactDesire: number;
  interruptionRisk: number;
  memoryAnchors: string[];
  mediaIntents: Array<{ kind: 'photo' | 'note' | 'link'; description: string }>;
  status: 'planned' | 'active' | 'done' | 'dismissed';
};

type ProactiveCandidate = {
  id: string;
  eventId: string;
  score: number;
  reason: string;
  risk: number;
  teaser?: string;
  status: 'candidate' | 'shown' | 'opened' | 'dismissed' | 'expired';
  createdAt: string;
};

type ProactiveSession = {
  id: string;
  candidateId: string;
  eventId: string;
  openingMessages: Message[];
  choices: Array<{ id: string; label: string; intent: string }>;
  media: Array<{ kind: 'image' | 'text' | 'link'; description: string; url?: string }>;
  expressionHints: string[];
  voiceStyleHints: string[];
};

type ReplyPresentation = {
  id: string;
  messageId: string;
  text: string;
  voice: {
    provider: string;
    audioBlobId?: string;
    audioUrl?: string;
    durationMs?: number;
    visemes?: Array<{ t: number; mouth: number; phoneme?: string }>;
    status: 'pending' | 'ready' | 'failed' | 'skipped';
  };
  live2d: {
    expression: 'neutral' | 'smile' | 'shy' | 'concerned' | 'sad' | 'playful';
    enterMotion: string;
    speakingMotion: string;
    exitMotion: string;
  };
};
```

## 5. 回复消息全流程

```text
用户输入
-> ChatPanel.submit()
-> LocalBrain.receiveUserMessage()
-> MessageStore.save(user)
-> ContextBuilder.buildReplyContext()
-> AIClient.generateReply()
-> Zod 校验模型输出
-> RelationshipPolicy.applySuggestedDelta()
-> MemoryExtractor.extractAsync()
-> MessageStore.save(heroine)
-> PromptLogStore.save()
-> PresentationOrchestrator.prepare(message)
-> TTSAdapter.synthesize()
-> AudioPlayer.loadAndPlay()
-> LipSyncController.bind(audio)
-> Live2DController.perform(expression, motion, mouth)
-> UI 展示文字、播放语音、驱动动作
```

细节要求：

- AI 回复输出至少包含 `text`、`emotion`、`voiceStyle`、`motionHint`、`relationshipDeltaSuggestion`、`memoryCandidateHints`。
- `relationshipDeltaSuggestion` 只能作为建议，真实变化由 `RelationshipPolicy` 限幅。
- 文字消息先落库，TTS 可以异步补齐；TTS 成功后更新 `ReplyPresentation.voice`。
- TTS 按 message id 缓存，重复播放不能重复扣 API。
- 如果 TTS API 返回 viseme/timestamp，口型直接使用它。
- 如果 TTS 只返回音频，用 Web Audio 振幅做口型 fallback。
- 如果 TTS 失败，文本照常显示，Live2D 使用非说话动作，并在 Debug Panel 记录错误。
- Live2D 动作由本地映射表兜底，不能让模型直接执行任意动作名。

最后回复时的表现顺序：

```text
收到 AI 文本
-> 角色进入对应表情
-> 文本气泡出现
-> TTS 请求开始
-> 音频 ready 后开始 speaking motion
-> 播放音频并驱动口型
-> 音频结束后切回 idle/after-speech motion
-> 保存 presentation 状态
```

## 6. 主动消息全流程

```text
AppStart / ClockTick / DebugTrigger
-> LocalBrain.tick()
-> ContextBuilder.buildDayPlanningInput()
-> AIClient.planHerDay()
-> Zod 校验 HerDayEvent[]
-> HerDayEventStore.upsert()
-> ProactiveEngine.evaluate()
-> CandidateStore.save()
-> AIClient.generateProactiveTeaser(bestCandidate)
-> CandidateStore.markShown()
-> PlatformAdapter.showInAppPrompt()
-> 用户打开
-> AIClient.generateProactiveSession()
-> ProactiveSessionStore.save()
-> MessageStore.save(opening heroine messages)
-> PresentationOrchestrator.play(each heroine message)
-> 用户选择/自由输入
-> LocalBrain.chooseProactiveChoice() 或 LocalBrain.receiveProactiveMessage()
-> AIClient.generateReply()
-> RelationshipPolicy.applySuggestedDelta()
-> Message/Memory/PromptLog/Presentation 保存
-> LocalBrain.endProactiveSession()
-> 普通输入回到 receiveUserMessage()
```

主动引擎职责：

- 判断当前是否安静时段。
- 判断距离上次主动联系是否过短。
- 判断事件是否仍在可联系窗口内，包括已经进入时间窗和即将开始的 planned 事件。
- 判断关系阶段是否允许更亲近的主动表达。
- 判断用户近期是否忽略太多。
- 计算候选分数并给出 reason。

AI 职责：

- 生成她今天会经历什么。
- 生成主动提示文案。
- 用户打开后生成会话开场、选择项、媒体描述、语气和动作提示。

UI 职责：

- 只展示 `ProactiveCandidate` 和 `ProactiveSession`。
- 不创造主动消息原因。
- 不推进固定剧情路线。

## 7. 目录结构

```text
apps/galpet-mvp/
  src/
    ai/
      AIClient.ts
      DeepSeekClient.ts
      MockAIClient.ts
      prompts.ts
      schemas.ts
    brain/
      ContextBuilder.ts
      LocalBrain.ts
      MemoryExtractor.ts
      HerDayPlanner.ts
      ProactiveEngine.ts
      ProactiveSessionBuilder.ts
      RelationshipPolicy.ts
      FeedEngine.ts
    domain/
      types.ts
      ids.ts
      time.ts
    presentation/
      PresentationOrchestrator.ts
      TTSAdapter.ts
      AudioPlayer.ts
      LipSyncController.ts
    live2d/
      Live2DController.ts
      FallbackLive2DController.ts
    platform/
      PlatformAdapter.ts
      WebPlatformAdapter.ts
    storage/
      StorageAdapter.ts
      DexieStorageAdapter.ts
      InMemoryStorageAdapter.ts
    ui/
      Shell.tsx
      HeroineStage.tsx
      ChatPanel.tsx
      ProactivePrompt.tsx
      ProactiveSessionView.tsx
      FeedPanel.tsx
      DebugPanel.tsx
      SettingsPanel.tsx
    test/
      factories.ts
      renderWithApp.tsx
  tests/
    ai/
    brain/
    presentation/
    storage/
    ui/
    integration/
```

## 8. 开发阶段

### Phase 1：项目骨架

目标：先把 App 壳、测试、构建跑起来。

任务：

- [x] 创建 `apps/galpet-mvp`，使用 Vite + React + TypeScript。
- [x] 配置 Vitest、Testing Library、ESLint 或项目内已有等价工具。
- [x] 添加 `npm run dev`、`npm run test`、`npm run build`。
- [x] 添加 `.env.example`，包含 DeepSeek 和 TTS key 占位。
- [x] README 写清楚：正式运行需要真实 AI 配置。

验收：

```bash
cd apps/galpet-mvp
npm run test
npm run build
```

### Phase 2：领域模型与本地存储

目标：所有核心状态对象先真实落库。

任务：

- [x] 定义 `Message`、`Memory`、`RelationshipState`、`HerDayEvent`、`ProactiveCandidate`、`ProactiveDecisionLog`、`ProactiveSession`、`FeedPost`、`PromptLog`、`ReplyPresentation`。
- [x] 实现 `StorageAdapter`。
- [x] 实现 `InMemoryStorageAdapter`，用于测试。
- [x] 实现 `DexieStorageAdapter`，用于 Web MVP。
- [x] 增加 CRUD、索引、迁移测试。

验收：

```bash
npm run test -- tests/storage
```

### Phase 3：AI 契约与 DeepSeek 客户端

目标：所有 AI 输出都是结构化对象，并且可校验、可追踪、可失败恢复。

任务：

- [x] 定义 `AIClient`：reply、memory extraction、day planning、proactive teaser、proactive session、feed post、feed backflow。
- [x] 为每个输出写 Zod schema。
- [x] 实现 `DeepSeekClient`。
- [x] 为每次调用写入 `PromptLog`。
- [x] 实现 `MockAIClient`，仅测试/开发模式可用。
- [x] 覆盖合法 JSON、非法 JSON、缺字段、超时、API 错误。

验收：

```bash
npm run test -- tests/ai
```

### Phase 4：无 UI 的产品大脑

目标：先证明真实闭环在纯逻辑层成立。

任务：

- [x] 实现 `ContextBuilder`。
- [x] 实现 `MemoryExtractor`。
- [x] 实现 `HerDayPlanner`。
- [x] 实现 `ProactiveEngine`。
- [x] 实现 `ProactiveSessionBuilder`。
- [x] 实现 `RelationshipPolicy`。
- [x] 实现 `FeedEngine`。
- [x] 实现 `LocalBrain` 编排。

测试：

- [x] 用户消息会改变上下文，并能产生记忆候选。
- [x] 普通聊天成功回复后会调用独立 `extractMemories`，而不是只依赖回复里的 `memoryCandidateHints`。
- [x] 主动会话续聊和动态点赞私聊回流也会调用独立 `extractMemories`。
- [x] 记忆抽取失败会记录 `memory_extraction error`，但不打断文字回复、关系更新和表现管线。
- [x] 重复抽取到同 kind/summary 的长期记忆时，本地会合并证据和 confidence，不重复膨胀记忆库。
- [x] 普通聊天回复输入包含长期记忆、当前日程事件和当前时间。
- [x] 日程规划写入 `HerDayEvent[]`。
- [x] 日程规划输入包含当前关系、长期记忆和近期对话。
- [x] 同一天已有有效日程时，后续 tick 复用本地 `HerDayEvent`，避免每次主动评估都重新规划整天。
- [x] 同一事件已有 `shown/opened` 主动候选时，后续 tick 复用已有 teaser，不重复请求 AI。
- [x] 自动主动调度从最近 `ProactiveDecisionLog` 恢复冷却状态，刷新后不会立刻重复启动主动评估。
- [x] 手动 `开发 tick` 会同步更新自动主动调度冷却状态，避免调试触发后 startup timer 重复评估。
- [x] 重置本地产品状态时同步清空自动主动调度冷却状态。
- [x] 本轮 AI 新日程为空时，仍会保留已落库且未结束的有效日程进入主动评估。
- [x] tick 前会归档过期 `HerDayEvent`，并过期未打开的主动候选。
- [x] 每次 tick 会保存 `ProactiveDecisionLog`，记录候选、最佳候选、决策原因和 diagnostics。
- [x] 主动候选来自任意事件，而不是特定场景函数。
- [x] 没有真实事件时不能生成强主动候选。
- [x] 即将开始的 `planned` 日程事件可以在预热窗口内生成主动候选。
- [x] 主动引擎会使用静默时段、近期候选和近期忽略记录，而不是固定传 0。
- [x] 用户忽略 App 内主动通知会更新候选状态，并影响下一次主动评分。
- [x] 用户忽略某个事件的主动通知后，同一事件在近期窗口内不会再次弹出。
- [x] 打开主动候选会调用 `generateProactiveSession`。
- [x] 打开主动候选时如果会话生成失败，会记录错误、刷新 UI，并保留候选可重试。
- [x] 主动会话选择肢会写入用户回应、调用 AI 续写、更新关系并进入表现管线。
- [x] 主动会话自由输入会保留 session/event 上下文、调用 AI 续写、更新关系并进入表现管线。
- [x] 主动会话结束后 composer 回到普通聊天上下文。
- [x] 发布动态会调用 `generateFeedPost`。
- [x] 同一 `HerDayEvent` 重复发布会复用已有动态，不重复请求 AI。
- [x] 发布动态失败会记录错误、刷新 UI，并保留事件可再次发布。
- [x] 点赞动态会调用 `generateFeedBackflow`。
- [x] 同一 `FeedPost` 重复点赞会复用已有私聊回流，不重复请求 AI。
- [x] 点赞回流失败会记录错误、刷新 UI，并保留回流可重试。

验收：

```bash
npm run test -- tests/brain tests/integration/coreBrain.test.ts
```

### Phase 5：回复呈现、TTS、Live2D

目标：每一句角色回复都能被表演出来。

任务：

- [x] 实现 `TTSAdapter` 接口。
- [x] 实现 `NullTTSAdapter`，用于测试和无 key fallback。
- [x] 实现 `VolcengineHttpTTSAdapter`，承接用户提供的豆包/火山 TTS API。
- [x] 实现 `AudioPlayer`。
- [x] 实现 `LipSyncController`：支持 viseme 路径和音频振幅 fallback。
- [x] 实现 `Live2DController` 接口。
- [x] 实现 `FallbackLive2DController`。
- [x] 实现 `PresentationOrchestrator`。

测试：

- [x] 文本回复能生成 `ReplyPresentation`。
- [x] TTS 成功会产生 audio state。
- [x] TTS 失败保留文本和 fallback 动作。
- [x] TTS 抛异常时保留文本、fallback 动作和可诊断的 voice error。
- [x] 火山/豆包 TTS 官方响应中的 duration 和 frontend timestamp 会进入口型帧。
- [x] Live2D 收到 enter/speaking/exit motion。
- [x] Live2D renderer 抛异常时不阻断 `ReplyPresentation` 返回。
- [x] 音频播放器抛异常时不丢失已合成 voice state。
- [x] 音频播放结束后 Live2D 会切回 idle/after-speech fallback。
- [x] 有 viseme 时使用 viseme；没有时使用振幅 fallback。

验收：

```bash
npm run test -- tests/presentation
```

### Phase 6：移动端优先 UI

目标：UI 渲染真实状态，而不是控制剧情。

任务：

- [x] 实现移动端 Shell。
- [x] 实现角色舞台。
- [x] 实现聊天面板。
- [x] 实现 App 内锁屏/通知模拟器。
- [x] 实现 `PlatformAdapter/WebPlatformAdapter`，App 内提示由平台层从 `ProactiveCandidate` 和 `HerDayEvent` 映射。
- [x] 平台提示包含 channel、deepLink、candidate/event id 和创建时间，后续可迁移到移动端通知入口。
- [x] 实现主动会话视图。
- [x] 实现 App 内自动主动调度，启动后周期性调用 `LocalBrain.tick()`。
- [x] 实现媒体弹层。
- [x] 实现动态流。
- [x] 实现 Debug Panel。
- [x] 实现设置页。
- [x] 设置页支持静默时段配置，并能影响主动调度结果。

测试：

- [x] 发送消息必须走 `LocalBrain`。
- [x] 主动提示只能由 `ProactiveEngine` 产出。
- [x] UI 只展示 `PlatformAdapter` 输出的 App 内 prompt，不自己编主动提示原因。
- [x] `PlatformAdapter` 输出结构化 explanation，包含事件、分数公式和主动评分因子。
- [x] UI 中不存在固定场景推进按钮。
- [x] Debug Panel 能展示事件、候选、PromptLog 和关系变化。
- [x] Debug Panel 能展示最近 `PromptLog` 历史，而不是只展示最后一次 AI 调用。
- [x] Debug Panel 能在页面刷新后从 `ProactiveDecisionLog` 恢复最近一次主动决策解释。
- [x] Debug Panel 能展示当前 Live2D fallback 状态，区分 presentation 计划和实时表现。
- [x] Debug Panel 在窄屏移动端会改为单列定义行，避免长公式挤压内容。

验收：

```bash
npm run test -- tests/ui
npm run build
```

### Phase 7：真实 API 冒烟

目标：证明模型和 TTS 不是假闭环。

任务：

- [x] 添加 `deepseekSmoke.test.ts`，无本地 key 时自动 skip。
- [x] 添加 `ttsSmoke.test.ts`，无用户 TTS key 时自动 skip。
- [x] 设置页支持用当前 draft 配置测试 AI/TTS 连接，不保存、不播放、不显示 key。
- [x] DeepSeek/OpenAI-compatible smoke 覆盖完整普通回复流和事件驱动主动消息流。
- [x] AI provider 配置支持 DeepSeek、Ark/豆包方舟和 custom OpenAI-compatible endpoint；真实 smoke 可用 `AI_PROVIDER`、`ARK_API_KEY`、`ARK_MODEL` 临时注入。
- [x] TTS smoke 覆盖真实合成、音频缓存、口型、播放接口和 Live2D idle 回切。
- [x] 新增 `test:smoke:local` 本地交互入口，支持隐藏输入真实 key 后临时注入子进程 env。
- [ ] 用本机临时注入的真实 AI key 跑完整普通回复流。
- [ ] 用本机临时注入的真实 AI key 跑完整主动消息流。
- [ ] 用本机临时注入的真实 TTS key 跑一次合成、播放、口型、Live2D fallback。

验收：

```bash
npm run test:smoke:local
```

### Phase 8：硬化与反 Demo 检查

目标：避免最后做出来像个会动的样板间。

任务：

- [x] 无 key 时显示配置界面，不假装正式运行。
- [x] 无 TTS key 时明确显示未配置真实 TTS，而不是只显示 `voice: skipped`。
- [x] 增加模型超时、重试、错误展示。
- [x] 增加真实模型 JSON 小漂移容错，fenced/prose 包裹不会直接打断产品闭环。
- [x] 增加 PromptLog 错误详情。
- [x] 外部 API/TTS 错误文本进入 UI、PromptLog 或 presentation 前会脱敏真实 key/token/app id/voice id 形态。
- [x] 增加 reset local state。
- [x] AI/TTS 连接检测有过期保护；旧草稿发出的异步测试结果不能覆盖新草稿或已清除配置的状态。
- [x] 本地运行配置损坏时显示非敏感 warning；不能静默回退成无 key 开发模拟状态。
- [x] OpenAI-compatible AI provider 错误归因和 baseUrl 拼接稳定；Ark/custom 失败不能被误报成 DeepSeek。
- [x] TTS 成功响应里的坏音频会变成可展示、可降级的失败结果，不让 base64 解码异常打断回复呈现。
- [x] 真实 smoke helper 与 runtime 的 AI provider/env 选择一致；显式 DeepSeek/Ark 不会被通用 `AI_*` 变量误导成 custom。
- [x] TTS 配置来源标记覆盖 app id、token、voice type、cluster、endpoint；真实混合配置不会误导用户。
- [x] TTS 成功后的口型/音频缓存失败可降级；浏览器存储异常不能打断文字回复和 Live2D fallback。
- [x] 本地音频缓存读取失败按 miss 处理；缓存偶发不可用时仍可重新合成并继续呈现。
- [x] 音频播放启动失败会回切 Live2D idle/fallback；播放设备或权限异常不能让角色卡在说话态。
- [x] AI HTTP 错误带安全 provider 详情；真实接入失败可诊断但不能泄露 key。
- [x] TTS HTTP 错误带安全 provider 详情；真实语音接入失败可诊断但不能泄露 token/app id/voice id。
- [x] 主动会话结束后，核心层拒绝 choice/free input；过期 UI 或移动端 deep link 不能继续写入消息或调用 AI。
- [x] 主动候选打开入口幂等且有终态保护；opened 候选复用已有 active session，dismissed/expired 候选不能打开。
- [x] 主动候选忽略和主动会话结束动作幂等；旧通知、双击、重试不会污染 opened/dismissed/ended 状态或第一次动作时间。
- [x] 主动会话结束后候选进入 completed 终态；已完成候选不会被平台提示层继续展示，也不能被旧 deep link 重新打开。
- [x] 近期已完成的同一事件会阻断重复主动；Debug reason 区分 recently completed 和 recently dismissed。
- [x] 普通聊天和主动自由输入在核心层拒绝空白文本；不能只依赖 UI 按钮禁用。
- [x] 动态发布只允许已开始且未 dismissed 的日程事件；未来 planned 事件不能提前生成动态。
- [x] 增加 key 泄露扫描。
- [x] 增加源码扫描：不能出现特定场景主线控制器。
- [x] 增加 Debug Panel 的“她为什么现在说话”说明。

验收：

```bash
rg -n "sk-[A-Za-z0-9]{20,}|ark-[A-Za-z0-9-]{20,}|(?:VITE_)?VOLCENGINE_TTS_[A-Z_]+=[^[:space:]]{12,}" . -g '!node_modules' -g '!dist'
rg -n "Route|Scripted" apps/galpet-mvp/src
rg -n "Scenario" apps/galpet-mvp/src/brain apps/galpet-mvp/src/App.tsx
npm run test
npm run build
```

## 9. 真实产品验收线

完成后必须同时满足：

- 正式模式必须调用真实 AI。
- AI 能生成并更新 `HerDayEvent[]`。
- `ProactiveEngine` 决定主动发言时机。
- App 打开后会自动按节奏运行主动调度，不只依赖调试按钮。
- UI 不推进固定剧情。
- 每句角色回复都能进入文字、TTS、口型、Live2D 管线。
- TTS API 可替换，失败可降级。
- Live2D 有 fallback，后续可换真实 renderer。
- 动态和点赞回流都来自事件和状态。
- Debug Panel 能解释她为什么说话。
- Debug Panel 能解释她为什么没有说话，并且刷新后仍可恢复最近一次主动决策。
- PromptLog 记录所有 AI 调用。
- PromptLog 记录独立记忆抽取调用，记忆抽取失败不能阻塞回复。
- 不提交 API key。
- `npm run test` 和 `npm run build` 通过。

## 10. 推荐执行方式

建议按阶段拆给不同执行单元：

1. Phase 1-2：基础工程和存储。
2. Phase 3：AI 契约和 DeepSeek。
3. Phase 4：产品大脑和主动引擎。
4. Phase 5：TTS、口型、Live2D 表现。
5. Phase 6：移动端 UI。
6. Phase 7-8：真实 API 冒烟和硬化。

每个阶段完成后先 review，再进入下一阶段。尤其 Phase 4 必须严查：只要主动消息开始依赖固定剧情路线，后面的 UI 和 Live2D 做得再好也只是 Demo。
