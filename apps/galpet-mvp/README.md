# GalPet MVP

AI Galgame 桌宠的一期 Web MVP。核心闭环不是固定剧情 demo，而是：

```text
本地状态 + 时间 + 记忆 + 关系
-> AI 生成她今天的事件池
-> ProactiveEngine 判断是否主动联系
-> AI 生成回复/主动会话
-> 保存消息、记忆、关系、动态、PromptLog
-> TTS + 口型 + Live2D/fallback 呈现
```

## Local Config

复制 `.env.example` 为 `.env.local` 后填入本机 key。`.env.local` 已被仓库级 `.gitignore` 忽略，不要提交真实 key。

正式产品模式必须配置真实 AI；`MockAIClient` 和 `NullTTSAdapter` 只能用于测试、开发或无 key fallback。无 TTS key 时 UI 会明确显示“未配置真实 TTS：voice: skipped”，而不是假装语音链路已经上线。

Vite App 运行时读取：

```bash
VITE_AI_PROVIDER=deepseek
VITE_AI_API_KEY=
VITE_AI_MODEL=
VITE_AI_BASE_URL=

VITE_DEEPSEEK_API_KEY=
VITE_DEEPSEEK_MODEL=deepseek-v4-flash
VITE_DEEPSEEK_BASE_URL=

VITE_ARK_API_KEY=
VITE_ARK_MODEL=
VITE_ARK_BASE_URL=

VITE_VOLCENGINE_TTS_APP_ID=
VITE_VOLCENGINE_TTS_TOKEN=
VITE_VOLCENGINE_TTS_VOICE_TYPE=
VITE_VOLCENGINE_TTS_CLUSTER=volcano_icl
VITE_VOLCENGINE_TTS_ENDPOINT=
VITE_GALPET_QUIET_HOURS_ENABLED=false
VITE_GALPET_QUIET_HOURS_START=22
VITE_GALPET_QUIET_HOURS_END=7

VITE_GALPET_HEROINE_NAME=海子姐
VITE_GALPET_HEROINE_PROFILE=住在手机里的 AI galgame 女主，会记住用户，也会过自己的一天。
VITE_GALPET_HEROINE_SPEAKING_STYLE=自然、亲近、克制地调侃，不像客服或通用 AI 助手。
```

环境变量和浏览器本地配置会按 AI、TTS、主动设置、女主人格四个子系统合并；例如只用环境变量配置静默时段或女主人格时，不会覆盖浏览器本地保存的 AI/TTS key。AI provider 支持 `deepseek`、`ark` 和 `custom`：`deepseek` 默认使用 DeepSeek chat completions 地址，`ark` 默认使用火山方舟 OpenAI-compatible `/api/v3` 地址，`custom` 必须填写 `VITE_AI_BASE_URL` 或在设置页填写 Base URL。通用 `VITE_AI_*` 变量优先；没有通用变量时再读取 `VITE_DEEPSEEK_*` 或 `VITE_ARK_*`。女主人格会进入普通回复、AI 日程、主动会话、动态和点赞回流的模型上下文。

设置页里的“测试 AI 连接”和“测试 TTS 连接”会使用当前输入框里的 draft 配置做一次真实连接自检；自检不会保存 key、不会播放 TTS 音频，也不会把密钥显示到页面文本里。

Vitest 真实 API smoke 推荐用本地交互入口运行；它会在 TTY 下隐藏输入，把 key 临时传给子进程 env，不保存到仓库或浏览器本地存储：

```bash
npm run test:smoke:local
```

这个入口会为 AI smoke、TTS smoke 和 Live2D Browser smoke 分别构建子进程环境，只注入当前 run 需要的配置，并剥离父进程里已有的 AI/TTS/Live2D 已知变量；例如 AI smoke 不会携带 TTS token，TTS smoke 也不会携带 AI key。
运行前会打印一段不含密钥和资产 URL 的覆盖清单，用来对照：AI smoke 会覆盖结构化回复、action-decision-backed LocalBrain 普通聊天、AI 日程规划和事件驱动主动会话开场与主动会话续聊；TTS smoke 会覆盖合成、音频缓存、口型帧、播放接口和 Live2D idle 回切；Live2D Browser smoke 会用配置的 `model3.json` 和 Cubism Core URL 在真实浏览器 WebGL runtime 里加载 Pixi/Cubism renderer。
运行结束、中途失败、未配置或配置不完整都会写入 `reports/real-smoke/latest.json`，报告记录覆盖项、每个覆盖项对应的测试文件/测试名、无密钥运行摘要、run label、命令、状态、exit code、时间和 `completion.reason`；运行摘要只包含 AI provider/model/baseUrl、TTS cluster/endpoint 与 Live2D renderer 类型，不记录 env、key、token、app id、voice id 或 Live2D 资产 URL。报告顶层 `status` 有三种：`passed` 表示所有必需真实覆盖项全部通过，`failed` 表示计划 run 全部跑完但至少一个失败，`incomplete` 表示没有可运行 provider、配置不完整、后续 run 记录为 `not_started`，或真实 Live2D renderer 覆盖尚未完成。runner 每次写报告后都会打印对应的 `npm run test:smoke:status` 检查命令；需要改路径时设置 `REAL_SMOKE_REPORT_PATH=/absolute/or/relative/path.json`。
真实 smoke 跑完后，用报告验证命令确认 AI、TTS 和 Live2D renderer 必需覆盖项全部通过、`completion.reason=all_real_smoke_coverage_passed`、coverage item 指向预期测试证据、runtime summary 完整，且报告里没有 env、密钥形态或 Live2D 资产 URL：

```bash
npm run test:smoke:report
```

也可以先看无密钥状态摘要；它只显示 `status`、`completion.reason`、run/coverage 计数、缺失项和下一步，不输出 provider 密钥或原始 env：

```bash
npm run test:smoke:status
```

这条命令默认读取 `reports/real-smoke/latest.json`，也支持传入自定义报告路径：`npm run test:smoke:status -- reports/real-smoke/some-run.json`。

CI 或无 TTY 环境仍可使用不带 `VITE_` 的 Node 环境变量名：`AI_PROVIDER`、`AI_API_KEY`、`AI_MODEL`、`AI_BASE_URL`、`DEEPSEEK_API_KEY`、`DEEPSEEK_MODEL`、`DEEPSEEK_BASE_URL`、`ARK_API_KEY`、`ARK_MODEL`、`ARK_BASE_URL`、`VOLCENGINE_TTS_APP_ID`、`VOLCENGINE_TTS_TOKEN`、`VOLCENGINE_TTS_VOICE_TYPE`、`VOLCENGINE_TTS_CLUSTER`、`VOLCENGINE_TTS_ENDPOINT`、`GALPET_LIVE2D_MODEL_URL`、`GALPET_LIVE2D_CUBISM_CORE_URL`。没有这些环境变量时，直接运行单项真实 API/renderer smoke 会自动 skip。

如果显式设置 `AI_PROVIDER`，它必须是 `deepseek`、`ark` 或 `custom`；非法值会让本地 smoke 停止并提示配置错误，不会根据其他 key 自动推断 provider。

`test:smoke:deepseek` 现在是 OpenAI-compatible AI smoke：可用 DeepSeek、Ark 或自定义 provider 跑真实结构化回复、`LocalBrain` 普通聊天流、AI 日程规划，以及事件驱动的 `tick -> proactive_teaser -> openProactiveCandidate -> receiveProactiveMessage` 主动消息流；该链路必须同时证明 `show_proactive_teaser`、`open_proactive_chat` 和 `continue_proactive_chat` action decision。`test:smoke:tts` 覆盖真实 TTS 合成、音频缓存、口型帧、播放接口和 Live2D fallback idle 回切。`test:smoke:live2d` 覆盖真实浏览器 WebGL runtime 中的 Pixi/Cubism renderer 加载、Cubism Core 注入和 viseme 驱动动作计划。

## Scripts

- `npm run dev`
- `npm run test`
- `npm run test:smoke:local`
- `npm run test:smoke:report`
- `npm run test:smoke:status`
- `npm run test:smoke:deepseek`
- `npm run test:smoke:tts`
- `npm run test:smoke:live2d`
- `npm run build`

## Product Shell

根入口 `/` 和 `/product.html` 都指向隔离主调试应用的干净产品入口；旧主应用只保留在 `/debug.html`，用于排查，不参与真实闭环验收。产品入口复用同一套 `LocalBrain`、主动调度、TTS、口型和 Live2D/fallback 呈现链路，不接 `MockAIClient`，也不包含固定剧情路线。页面启动后会在真实 AI runtime 可用时自动轮询 `ProactiveScheduler`；手动“检查”只是辅助触发，是否主动联系仍由日程、关系、静默时段和 scheduler 冷却决定。入口右侧的运行配置可以保存或清除浏览器本地 AI/TTS/persona/quiet-hours 配置；也可以用当前草稿直接测试 AI/TTS 连接，测试期间会锁住发送、主动调度、动态、语音和保存/清除配置入口，检测结果只显示脱敏状态，不保存密钥。切换 AI Provider 时会同步归一化模型字段，避免 Ark/custom 草稿继承 DeepSeek 默认模型。前台产品动作使用同步 in-flight guard，能在 React 重新渲染 disabled 状态前挡住同一事件窗口里的重复点击。保存后会重建当前产品 runtime。主动提示可打开，也可调用 `dismissProactiveCandidate()` 忽略；“她今天”的事件可调用 `dismissHerDayEvent()` 否决，事件和同源主动状态收尾仍由核心层处理。聊天气泡会按 `presentationId` 回显每条角色回复的语音状态、Live2D 动作和口型来源；ready 语音可从本地音频缓存重播，skipped/failed 语音在配置真实 TTS 后可补生成，不重新跑 AI 回复。链路证据面板会从 `PromptLog` 和 `ReplyPresentation` 汇总 day planning、proactive、reply、feed、memory extraction、presentation 和 voice 的真实状态，并显示 request id 与耗时。闭环验收面板会从同一份落库证据计算 AI runtime、普通回复、日程规划、主动消息、表现、语音、动态回流、记忆关系和 PromptLog 审计的 passed/waiting/failed，不参与剧情控制。产品壳内的动态流会从具体 `HerDayEvent` 调用 `publishFeedFromEvent()`，点赞会调用 `likeFeedPost()` 进入私聊回流，不在 UI 层伪造动态或本地点赞状态。关系面板读取本地 `RelationshipState`，长期记忆面板读取 `Memory` 及证据消息，并通过 `LocalBrain.forgetMemory()` 删除记忆，不直接改 UI 状态。真实密钥只应放在 `.env.local`、浏览器本地配置或交互式 smoke 输入里，不要写进源码、README 或命令历史。

## Architecture Notes

- `src/domain`：消息、记忆、关系、她的日程事件、主动候选、主动决策日志、主动会话、动态、呈现、PromptLog。
- `src/storage`：`StorageAdapter` 抽象，Web 版后续接 Dexie，测试用 `InMemoryStorageAdapter`。
- `src/ai`：`AIClient` 契约，`DeepSeekClient` 作为 OpenAI-compatible chat completions 客户端，支持 DeepSeek、Ark 或自定义 provider 的 JSON output，包含回复、日程、主动消息、动态和独立记忆抽取。
- `src/brain`：主动发言和核心编排，不能依赖固定剧情路线。
- `src/memory-lab`：隔离真实链路诊断台；固定 case 只作为测试夹具，页面和 runtime 都必须走 `LocalBrain`、`ProactiveEngine`、`PromptLog` 和 AI schema，不能保留绕过 `LocalBrain` 的独立模型请求路径。
- `src/platform`：Web App 内提示适配层，输出包含 channel/deepLink/explanation 的 prompt envelope，后续可替换成手机通知、小组件或深链入口。
- `src/presentation`：TTS adapter、播放、口型、音频缓存、Live2D/fallback 表现。
- “她今天”面板会展示已落库 `HerDayEvent` 的标题、状态、时间窗、主动欲望、打扰风险、记忆来源和媒体意图，让主动消息的日程来源在产品界面可见；用户可以从指定事件发布对应动态，也可以忽略某个日程事件，该事件会进入 `dismissed`，对应主动候选、主动会话和动态发布入口都会被终止。
- 关系面板会展示真实互动后落库的关系阶段、affection、trust、familiarity 和 mood；关系变化仍由 `RelationshipPolicy` 本地限幅，不由 UI 或固定剧情推进。
- 主动引擎会识别 `HerDayEvent.tags` 里的 `stage:acquaintance`、`stage:friend`、`stage:close` 等最低关系阶段提示；关系未达到时会记录 `relationship_stage_blocked`，避免陌生阶段触发过亲近的主动消息。
- 聊天里的角色消息和主动会话开场都会从 `ReplyPresentation` 回显语音 provider/status、Live2D 表情/动作和口型来源；ready 语音可以从消息气泡重播，重播会复用本地音频缓存并再次驱动 Live2D speaking/idle 状态。历史 skipped/failed 语音在配置真实 TTS 后也可以从原消息补生成语音，不需要重新生成 AI 回复。
- 输入框会显示当前发送目标：普通聊天，或正在回复的主动会话事件；结束主动会话后会回到普通聊天。
- 主动会话 choice 会在核心层记录 `usedChoiceIds`，已选按钮会在 UI 中禁用；重复选择不会再次保存用户消息或调用 AI。
- 主动会话续写前会校验背后 `HerDayEvent` 是否仍有效；事件已 dismissed/done/missing 时，核心层会结束 session、终止 candidate，并拒绝保存用户消息或调用 AI。
- 结束主动会话时，只有背后 `HerDayEvent` 仍是 active/planned 才会把 candidate 标记为 `completed`；terminal/missing 事件上的旧结束动作会按事件状态归档为 dismissed/expired，避免污染 recently completed history。
- 旧 UI 或深链对已 `done` 的日程事件执行忽略时，核心层会保持事件为 `done`，只结束同事件残留 active session 并把候选过期，不会把已完成历史改写成 dismissed。
- 旧通知或深链对背后已 `done` 的 `shown/candidate` 主动候选执行忽略时，核心层会把候选标记为 `expired`，不会误记为用户 `dismissed` 或污染 ignored history。
- 旧通知或深链对背后 `HerDayEvent` 已缺失的主动候选执行忽略时，核心层同样会把候选过期为 `expired`，不会把数据残留当成用户主动拒绝。
- 平台提示层只会展示背后 `HerDayEvent` 仍是 active/planned 的候选；候选列表会把可打开入口排在历史残留前，并禁用 terminal/missing event 的打开入口。旧通知或 deep link 指向已 dismissed/done/missing 事件时，即使本地还有 active session，核心层也会先结束 session、终止候选，并拒绝生成或复用主动会话。
- 主动候选区会展示当前主动评估状态，读取当前 tick 或最近 `ProactiveDecisionLog` 的 reason、score/risk 或 no-candidate diagnostics，让“为什么说/为什么没说”进入产品界面。
- 链路证据面板会从 `PromptLog` 和 `ReplyPresentation` 回显 day planning、proactive teaser/session、feed、reply、memory extraction、presentation 和 voice 的实际运行状态。
- 闭环验收面板会从真实落库状态汇总产品核心链路是否已有证据通过，不生成、不推进、不伪造任何剧情或 provider 请求。
- 同一天已有成功日程规划且仍有 live `HerDayEvent` 时，后续 tick 会复用本地日程，避免每次主动评估都重新规划整天。
- 同一事件已有 `shown/opened` 主动候选且带 teaser 时，后续 tick 会复用已有通知文案和状态，避免重复改写同一条主动消息。
- tick 维护阶段会把过期日程归档为 `done`，并同步过期同事件 candidate/shown/opened 候选、结束同事件残留 active 主动会话，避免 UI 仍显示可打开或可续聊但下一句被核心拒绝。
- 动态流会展示 AI 生成的 `FeedPost.media`，包括 text/link/image 描述；动态不再只显示正文。
- 恢复出的 `FeedPost` 如果背后 `HerDayEvent` 已缺失，动态仍作为历史展示，但点赞/回流入口会禁用，避免用户点进无法生成真实私聊的旧数据。
- Debug Panel 会展示最近 PromptLog 历史，用来追踪 AI 日程、主动消息、回复和动态调用链。
- 用户忽略某个主动通知后，同一事件在近期窗口内不会再次弹出，Debug Panel 会显示 `recently_dismissed_event`。
- 普通聊天、主动会话续聊和动态点赞回流成功回复后都会走独立 `memory_extraction` AI 调用；失败只记录 PromptLog，不阻塞回复。
- 同 kind/summary 的长期记忆会本地合并证据和 confidence，避免越聊越多重复记忆。
- Memory Panel 会展示已抽取的长期记忆、confidence 和证据消息，用户也可以删除单条记忆；删除会调用 `LocalBrain.forgetMemory()`，证据聊天仍保留，消息关联、主动会话开场消息副本和她今天事件里的 `memoryAnchors` 会同步移除，该记忆不会继续进入后续上下文。
- 聊天消息会展示仍然有效的相关记忆摘要，便于确认某条回复实际关联了哪些长期记忆；已删除或缺失的记忆引用不会继续显示。
- `ProactiveDecisionLog` 会持久化每次本地主动评估，刷新后仍能解释最近一次“为什么说/为什么没说”。
- 自动主动调度会从最近 `ProactiveDecisionLog` 恢复冷却状态和下次运行时间，刷新页面不会重复触发 startup tick。
- 手动 `开发 tick` 也会更新自动主动调度冷却状态，避免调试触发后 startup timer 再重复评估。
- 重置本地状态会同时清空主动调度冷却状态，避免清空数据后仍显示旧的 next run。
- 外部 AI/TTS 错误进入 PromptLog、Debug Panel 或 presentation 前会统一脱敏 key、token、app id 和 voice id 形态。
- Live2D renderer 或音频播放器异常不会阻断文字回复、voice state 和 presentation 落库。
- 窄屏移动端下 Debug Panel 定义行会改为单列，避免长分数公式挤压内容。

## References

- [MaiBot](https://github.com/Mai-with-u/MaiBot)：第一参考，只学数字生命、主动性和记忆思路，不复制 GPL 源码。
- [Project AIRI](https://github.com/moeru-ai/airi)：角色运行容器和多端舞台参考。
- [Open-LLM-VTuber](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber)：语音/Live2D 模块边界参考。
- [pixi-live2d-display](https://github.com/guansss/pixi-live2d-display)：后续真实 Live2D Web renderer 参考。
