# 移动端 GalPet 架构草案：主动发言与 Live2D 女主

日期：2026-06-09

## 0. 本版结论

第一版只做移动端，不做桌面端，不做屏幕读取。产品必须包含 App 和手机桌面小组件/锁屏存在感，女主角必须以 Live2D 形式出现在 App 内。

最重要的产品判断是：

> 主动发言不是通知模块，而是本产品和其他竞品最大的区别。

普通 AI 角色聊天的默认关系是“用户来了，我回复”。我们的默认关系应该是“她有理由来找你”。这个理由来自用户记忆、她的一天、关系阶段、现实时间、互联网事件、动态互动、照片/摄像头输入和预制剧情状态。

因此，架构最上层不是 Chat，而是 `Proactive Contact Engine`，即主动发言引擎。

## 1. 产品心智

用户不应该觉得自己在使用一个 AI 工具，也不应该觉得自己在刷一个剧情系统。用户应该觉得：

- 她有自己的生活。
- 她会主动找我。
- 她记得我昨天说过的话。
- 我能影响她第二天的行动。
- 她会把她的一天分享给我。
- 我也能把我的一天拿给她看。

一句话表达：

> 她有她的一天，你有你的一天；这个产品让两个人的一天互相影响。

## 2. V1 范围

### 做

- 单一女主角，不做角色卡广场。
- App 内 Live2D 房间/聊天主界面。
- 锁屏/通知主动消息。
- 手机桌面小组件。
- iOS 锁屏/Live Activity 方向的存在感。
- Android 桌面小组件；可预留后续 Android 浮窗，但 V1 不依赖它。
- QQ 空间式动态。
- 好感度、心情、关系阶段。
- 预制 Galgame 剧情 + AI 局部承接。
- 照片/摄像头“给她看一眼”。
- 兴趣热点主动分享。
- 生日、旅行、日程、节日等现实时间事件。

### 不做

- 不做屏幕读取。
- 不做后台监控手机。
- 不做桌面端。
- 不做多角色卡社区。
- 不把“她的一天”做成完整时间线面板。
- 不让角色说自己是 AI。

## 3. GitHub 参考项目

### 3.1 MaiBot

项目：[Mai-with-u/MaiBot](https://github.com/Mai-with-u/MaiBot)

它最值得学习的不是 QQ bot 形态，而是“类人聊天脑”。README 明确强调它不是 helpful assistant，而是更接近数字生命；它知道什么时候开口、什么时候闭嘴；它会持续了解用户。

本次本地抽样源码看到的可借鉴模块：

- `src/chat/heart_flow`：会话级心流实例，适合学习“正在发生的关系状态”。
- `src/chat/replyer`：回复生成器管理。
- `src/person_info`：用户身份、昵称、人物信息和人物记忆。
- `src/A_memorix`：长期记忆子系统，包含向量 + 图谱关系联合召回、Episode、人物画像、记忆维护。
- `src/plugin_runtime/capabilities/registry.py`：能力注册里已经出现 `maisaka.proactive.trigger`、`frequency.get_current_talk_value` 等能力名，说明它很重视“是否该说话”和“说话频率”。

对我们的启发：

- 主动发言要有“说不说”的判断，而不是每个触发都推送。
- 记忆不只是 RAG 文档库，而是人物画像、关系、Episode 和时间的组合。
- 需要一套说话频率控制，避免角色变成通知骚扰。

注意：MaiBot 是 GPL-3.0。可以学习架构和理念；如果直接复制服务端代码，需要认真处理许可证传染问题。

### 3.2 Project AIRI

项目：[moeru-ai/airi](https://github.com/moeru-ai/airi)

AIRI 更适合作为“角色具身运行时”的参考。README 里把它定义为 LLM powered virtual character，并且不是单一 Web demo，而是包含多个 stage：

- `apps/stage-web`：浏览器版本。
- `apps/stage-pocket`：移动端版本，使用 Capacitor。
- `apps/stage-tamagotchi`：桌宠/电子宠物方向。
- `packages/stage-ui-live2d`：Live2D 场景组件，依赖 `pixi-live2d-display`。
- `packages/core-agent`：agent orchestration。
- `packages/core-character`：角色分段、情绪、延迟、可选 TTS 等角色管线。
- `packages/memory-pgvector`：记忆相关组件。

AIRI 对我们的启发：

- 用 Web 技术承载 Live2D、角色 UI、动画和跨端 App 是可行的。
- `Capacitor + WebView + Live2D` 可以作为 V1 的移动端路线。
- Live2D、语音、情绪、延迟、嘴型、表情不应该散落在聊天代码里，而应该归入角色表现层。

注意：AIRI 是 MIT，参考和复用成本比 GPL 项目低。但它是通用虚拟角色容器，不包含我们需要的 Galgame 关系剧情、QQ 空间动态和主动发言业务闭环。

### 3.3 Live2D 渲染

参考：

- [guansss/pixi-live2d-display](https://github.com/guansss/pixi-live2d-display)
- [Live2D/CubismWebSamples](https://github.com/Live2D/CubismWebSamples)

`pixi-live2d-display` 是 PixiJS 的 Live2D 集成，支持 Cubism 2/3/4、WebGL、hit testing、motion、transform 等能力。AIRI 的 `stage-ui-live2d` 也依赖它。

推荐 V1 采用：

> App 内：PixiJS + pixi-live2d-display + Capacitor WebView。

备选方案：

- Unity + Live2D Cubism SDK：Live2D 表现强，但 App UI、动态、通知、小组件、Web 迭代会更重。
- React Native + WebView Live2D：可行，但如果主要参考 AIRI，Vue/Capacitor 路线更直接。
- 原生 Live2D SDK：性能好，但双端成本高，V1 不建议。

### 3.4 移动能力

参考：

- [@capacitor/camera](https://github.com/ionic-team/capacitor-camera)：拍照或从相册选择照片。
- [@capacitor/share](https://github.com/ionic-team/capacitor-plugins/tree/main/share)：分享内容到其他 App。
- [@capacitor/push-notifications](https://github.com/ionic-team/capacitor-plugins/tree/main/push-notifications)：原生 push。
- [react-native-vision-camera](https://github.com/mrousavy/react-native-vision-camera)：如果后续要做高性能实时相机/视觉处理，可作为参考。

V1 推荐只做“拍照/相册/分享给她”，不做实时视觉陪看。实时相机可以等“给她看一眼”验证后再升级。

### 3.5 小组件与锁屏

官方能力：

- [Apple WidgetKit](https://developer.apple.com/widgets/)
- [Apple ActivityKit / Live Activities](https://developer.apple.com/documentation/activitykit)
- [Android App Widgets](https://developer.android.com/develop/ui/views/appwidgets)
- [Android Glance](https://developer.android.com/develop/ui/compose/glance)

关键限制：

- iOS/Android 小组件都不适合直接跑 Live2D。
- 小组件应展示 Live2D 快照、表情头像、短句、状态和深链入口。
- 真正的 Live2D 交互发生在 App 内。

## 4. 推荐技术架构

### 4.1 总体形态

```mermaid
flowchart TD
  U["用户"] --> APP["移动 App<br/>Live2D 房间 / 聊天 / 动态 / 相机"]
  U --> W["桌面小组件 / 锁屏 / Live Activity"]

  APP --> API["API Gateway"]
  W --> API

  API --> PCE["主动发言引擎<br/>Proactive Contact Engine"]
  API --> CHAT["聊天与剧情运行时"]
  API --> FEED["QQ 空间动态服务"]
  API --> VISION["照片/摄像头理解服务"]
  API --> REL["关系状态服务"]
  API --> MEM["长期记忆服务"]
  API --> ASSET["Live2D 表现与资源服务"]

  PCE --> MEM
  PCE --> REL
  PCE --> DAY["她的一天生成器"]
  PCE --> NEWS["兴趣热点/互联网事件"]
  PCE --> NOTI["通知/Push/小组件刷新"]

  CHAT --> LLM["LLM / TTS / Vision Model"]
  VISION --> LLM
  MEM --> DB["Postgres + pgvector / 对象存储"]
  FEED --> DB
  REL --> DB
  DAY --> DB
  ASSET --> CDN["Live2D 资源 / 图片 / 语音"]
```

### 4.2 客户端

建议：

- `apps/mobile`：Capacitor + Vue/TypeScript。
- `packages/live2d-runtime`：封装 Live2D 加载、表情、动作、点击区域、嘴型、待机动作。
- `packages/galgame-ui`：聊天、选择肢、照片弹窗、好感度动效、剧情演出。
- `ios/App/WidgetExtension`：WidgetKit 小组件。
- `ios/App/LiveActivityExtension`：锁屏/灵动岛存在感。
- `android/app/widget`：Android Glance 小组件。
- `android/app/share-target`：系统分享入口。

App 内主 Tab：

- 首页：Live2D 房间 + 当前对话。
- 动态：QQ 空间式动态。
- 回忆：已发生剧情、照片、纪念日。
- 相机：给她看一眼。
- 设置：通知频率、隐私、关系资料。

### 4.3 服务端

建议 V1 用 Python FastAPI 做业务脑，原因是 MaiBot/A_Memorix 方向更接近 Python 生态，AI 编排、记忆、定时任务也更自然。

核心服务：

- `proactive-service`：主动发言引擎。
- `memory-service`：长期记忆、Episode、人物画像、检索。
- `relationship-service`：好感度、心情、信任、关系阶段。
- `story-service`：预制剧情状态机、选择肢、分支、解锁条件。
- `chat-service`：普通聊天和剧情内自由输入承接。
- `feed-service`：动态、点赞、评论、仅你可见。
- `vision-service`：照片理解、相册/相机输入摘要。
- `notification-service`：APNs/FCM、本地通知、小组件刷新 payload。
- `asset-service`：Live2D 模型、表情映射、Widget 快照、照片资源。

数据库：

- Postgres：关系状态、剧情状态、动态、消息、事件。
- pgvector：长期记忆、照片摘要、兴趣向量。
- Redis：短期会话、主动发言冷却、任务队列。
- 对象存储：照片、Live2D 模型、语音、生成图。

## 5. 主动发言引擎

主动发言引擎是本产品的核心。它不等于 push 通知。

### 5.1 输入

- 用户长期记忆：偏好、讨厌的东西、生日、重要经历。
- 最近对话：昨晚聊了什么，有没有未完成情绪。
- 关系状态：好感度、心情、信任、关系阶段。
- 她的一天：今天她可能去了哪里、遇到什么、想分享什么。
- 时间事件：生日、节日、早晚、旅行节点、纪念日。
- 动态互动：用户点赞、评论、查看。
- 照片输入：用户拍给她看的现实世界。
- 兴趣热点：游戏发布会、作者更新、用户关心的新闻。
- 用户打扰偏好：免打扰时间、通知上限、亲密度允许范围。

### 5.2 候选生成

每个候选主动发言必须包含四个字段：

```json
{
  "reason": "为什么此刻找用户",
  "memory_anchor": "和用户哪段记忆有关",
  "her_day_anchor": "和她今天哪段经历有关",
  "relationship_goal": "这次联系想推动什么关系变化"
}
```

例如甜品店：

```json
{
  "reason": "用户昨晚提到焦虑时可以吃甜食，她今天真的去了甜品店",
  "memory_anchor": "昨晚 02:13 用户说：焦虑的时候可以吃点甜的",
  "her_day_anchor": "今天 15:20 她去了甜品店并拍了一张照片",
  "relationship_goal": "让用户感到自己的话进入了她的一天"
}
```

### 5.3 评分与拦截

主动候选需要通过四层 gate：

- 关系相关性：这是不是和用户有关，而不是普通资讯。
- 情绪必要性：她是不是有表达欲，还是系统硬推。
- 打扰风险：现在发会不会烦。
- 重复度：最近有没有类似触发。

推荐评分：

```text
score =
  memory_relevance * 0.30 +
  emotional_intensity * 0.25 +
  relationship_progress * 0.20 +
  timeliness * 0.15 -
  interruption_risk * 0.30 -
  repetition_penalty * 0.20
```

如果没有明确的 `memory_anchor` 或 `her_day_anchor`，默认不允许发锁屏，只允许在 App 内弱提示。

### 5.4 输出渠道

- 锁屏/通知：强主动，必须有强理由。
- 桌面小组件：弱主动，适合状态、短句、轻提醒。
- App 内气泡：中主动，用户已经在场。
- QQ 空间动态：异步主动，适合生活片段。
- 电话/来电：最高打扰，只能用于剧情节点、生日、旅行、用户预约。

## 6. Live2D 女主架构

Live2D 不是皮肤，而是关系反馈器。

### 6.1 表现输入

- 当前心情：开心、别扭、低落、生气、害羞、平静。
- 关系阶段：陌生、熟悉、暧昧、亲密。
- 当前场景：日常聊天、照片分享、剧情、动态回流、生日、旅行。
- 用户动作：点击、选择肢、自由输入、点赞、送礼。

### 6.2 表现输出

- 表情：微笑、眨眼、脸红、困惑、不满、低头。
- 动作：靠近、退后、转身、摆手、抱怨、沉默。
- 嘴型：TTS/语音时同步。
- 待机：根据时间和心情变化。
- Widget 快照：把当前 Live2D 状态渲染成静态图，供小组件使用。

### 6.3 关键原则

- 选择后好感度变化要立即反映到表情。
- 她不能永远正反馈；有时会躲开、沉默、别扭。
- 高好感不是“更听话”，而是“更愿意暴露真实情绪”。
- 小组件不跑 Live2D，只展示状态快照和短句。

## 7. 用例到模块映射

| 用例 | 入口 | 关键模块 | 主动性 |
| --- | --- | --- | --- |
| 甜品店锁屏主动分享 | 锁屏通知 | 主动发言引擎、记忆、她的一天、通知、聊天、照片 | 最核心 |
| 照片弹窗与选择肢 | App 聊天 | Galgame UI、Live2D、关系状态、剧情状态 | 她先分享，用户回应 |
| QQ 空间点赞回流 | 动态 | Feed、主动发言引擎、聊天 | 用户轻互动触发她私聊 |
| 自由输入续聊 | 聊天 | Chat、记忆、关系状态 | 选择肢后自然承接 |
| 好感度/心情即时变化 | 选择后 | Relationship、Live2D 表现 | 用户影响她 |
| 兴趣热点主动找你 | 锁屏/小组件 | 兴趣记忆、互联网事件、主动发言引擎 | 她看到东西想起你 |
| 摄像头给她看一眼 | App 相机 | Camera、Vision、Chat、Memory | 用户把现实递给她 |
| 拍照交换彼此一天 | 聊天/相册 | Media、Vision、Memory、Feed | 双向生活交换 |
| 生日记忆礼物 | 日期触发 | 日历、记忆、剧情、通知、礼物资产 | 高情绪主动 |
| 旅行剧情电话 | 定时事件 | Story、Notification、Call UI、关系状态 | 现实时间剧情 |
| 好感阈值剧情 | 好感度达标 | Story、Relationship、Live2D、Chat | 关系成长奖励 |
| 低落陪伴 | 深夜/低活跃 | 情绪识别、主动发言引擎、低刺激 UI | 克制主动 |
| 她的小脾气与修复 | 连续敷衍 | 互动质量、心情、修复剧情 | 关系不是单向服务 |
| 用户建议影响日程 | 聊天后次日 | 建议识别、她的一天、Feed、主动发言 | 用户改变她的一天 |
| 小组件短句 | 手机桌面 | Widget 快照、主动发言引擎、深链 | 低打扰存在感 |

## 8. 推荐落地路线

### Phase 0：继续完善 Web demo

目标：证明核心体验。

- 锁屏消息。
- 点开进入聊天。
- 甜品照片弹窗。
- 选择肢。
- 好感度/心情变化。
- 自由输入。
- QQ 空间点赞。
- 二次私聊回流。

### Phase 1：移动 App 原型

目标：证明 Live2D 女主和 App 心智。

- Capacitor App 壳。
- Live2D 房间。
- 聊天/剧情 UI。
- 本地 mock 主动发言引擎。
- 动态页。
- 相机/相册“给她看一眼”。
- iOS/Android 小组件静态快照 demo。

### Phase 2：服务端 MVP

目标：让主动发言从假流程变成可扩展系统。

- 用户账户和设备 token。
- 关系状态。
- 长期记忆。
- 她的一天生成。
- 主动发言候选、评分、冷却、发送。
- APNs/FCM。
- 照片理解。
- 动态互动回流。

### Phase 3：剧情与商业化

目标：建立留存和付费。

- 好感阈值解锁预制剧情。
- 生日/旅行/纪念日事件。
- Live2D 服装和动作。
- 语音/电话。
- 高级回忆册。
- 仅你可见动态。

## 9. 为什么不直接照搬 AIRI 或 MaiBot

AIRI 的强项是“身体”和跨端角色运行时，但它不是恋爱关系产品。它需要补：

- 主动发言引擎。
- Galgame 剧情状态机。
- QQ 空间动态回流。
- 好感度/心情/信任关系系统。
- 她的一天生成器。

MaiBot 的强项是“像人一样聊天”和长期记忆，但它不是移动 App，也没有 Live2D 女主、移动小组件、锁屏、摄像头、Galgame 演出。它需要补：

- 移动客户端。
- Live2D 角色表现。
- 预制剧情。
- 视觉和照片。
- App 小组件与通知体验。

所以推荐组合是：

> AIRI 学身体，MaiBot 学人格脑，我们自己做主动关系引擎。

## 10. MRD/PRD 必须改写的核心

旧 MRD/PRD 如果只是写“聊天、好感度、Live2D、动态、通知”，会不够打动人。新版应该把主动性写成第一章。

建议新版标题口径：

> 一个会主动把她的一天带到你手机里的 Live2D 女友。

建议核心差异：

| 竞品 | 默认交互 | 我们的默认交互 |
| --- | --- | --- |
| 普通 AI 聊天 | 用户输入后回复 | 她有理由主动找你 |
| Character.ai 类 | 角色扮演聊天 | 关系事件和现实时间推动 |
| 筑梦岛/猫箱 | 好感度解锁剧情 | 用户记忆影响她的一天 |
| Galgame | 用户点选项推进 | 她会在锁屏/动态里回到现实 |
| 桌宠 | 常驻可爱反馈 | 主动关系 + Live2D 表现 |

建议核心指标：

- 主动消息打开率。
- 主动消息后 5 分钟内回复率。
- 主动消息中带有有效记忆锚点的比例。
- 动态点赞后的私聊回流率。
- 用户拍照/分享给她的次数。
- 好感阈值剧情完成率。
- D1/D7/D30 留存。
- 用户关闭通知率。
- 单日主动触达投诉/反感率。

## 11. 最大风险

### 11.1 主动变打扰

解决：

- 每天强主动次数上限。
- 免打扰时间。
- 亲密度越低，主动越克制。
- 没有记忆锚点不发锁屏。
- 用户可以调节她的主动程度。

### 11.2 Live2D 变皮肤

解决：

- 每次关键选择都要映射到表情和动作。
- 心情状态影响待机。
- 剧情节点有专属 motion。
- 小组件使用 Live2D 快照保持同一角色存在感。

### 11.3 AI 编剧情质量不稳

解决：

- 关键剧情预制。
- AI 只做局部承接和个性化台词。
- 好感阈值、剧情节点、结局由状态机控制。

### 11.4 隐私边界模糊

解决：

- V1 不做屏幕读取。
- 摄像头只在用户主动打开时使用。
- 照片进入记忆前先摘要，不保存不必要原图。
- 所有“她知道的事”都能在回忆/记忆设置里查看和删除。

## 12. 下一步

建议下一步不是继续扩功能，而是改写 PRD 第一章：

1. 把“主动发言引擎”作为产品核心。
2. 把“她的一天”和“用户的一天”写成关系资产。
3. 把 Live2D 定义为关系反馈器，而不是视觉装饰。
4. 把小组件定义为低打扰存在感，而不是普通入口。
5. 把摄像头定义为“把现实递给她”，而不是视觉识别功能。

