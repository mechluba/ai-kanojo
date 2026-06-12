# GalPet Demo 版本计划

日期：2026-06-09

> **历史 Demo 文档。** 本文件用于保留早期展示路线和视频表达思路，不作为当前真实产品闭环的执行计划。当前产品实现以 [../../superpowers/plans/2026-06-09-galpet-real-core-loop-mvp.md](../../superpowers/plans/2026-06-09-galpet-real-core-loop-mvp.md) 为准：主动消息由 AI 日程和主动引擎控制，不能用固定路线状态机伪装。

## 0. Demo 总目标

Demo 不是完整产品，也不是技术炫技。Demo 要证明一件事：

> 她不是等你打开 App 才回复你，而是会带着“你们之间的理由”主动来到你的手机上。

所有版本都围绕这个核心闭环：

用户昨晚说过一句话 -> 她记住 -> 她第二天真的做了点什么 -> 锁屏/小组件主动出现 -> 用户点开 -> Live2D 女主分享照片/情绪 -> 用户选择 -> 好感和心情变化 -> 她发动态 -> 用户点赞 -> 她再次私聊回流。

## 1. Demo 分层策略

### Demo 0：故事型点击 Demo

目标：让投资人和团队在 3 分钟内理解产品差异。

形态：

- 继续沿用当前 HTML Demo。
- 用手机壳界面模拟锁屏、聊天、照片弹窗、选择肢、QQ 空间。
- Live2D 先用立绘差分或动效假装，不接真实 Live2D。
- 主动发言用预置状态机，不接真实服务端。

必须展示：

- 锁屏：“猜猜我现在在哪里？”
- 点开：“你昨晚不是说，焦虑的时候可以吃点甜的吗？我现在在甜品店哦。”
- 甜品照片弹窗，有保存按钮，再点图片关闭。
- “看着还不错吧？”
- 3 个回复选择肢，其中一个是自由输入。
- 选择后好感/心情即时变化。
- 聊天结束后出现输入框和 QQ 空间按钮。
- QQ 空间点赞后，她二次私聊。

不做：

- 不做真实账号。
- 不做真实推送。
- 不做真实 AI。
- 不做真实 Live2D。

验收标准：

- 用户能在 2 分钟内走完整条路径。
- 看完的人能复述：她主动找我，是因为她记得我昨天说过的话。
- 不需要讲解“这是 AI 聊天产品”，用户自然理解为“住在手机里的角色”。

建议周期：1-2 天。

## 2. Demo 1：可试玩的 App 壳 Demo

目标：从“视频概念”升级成“我可以拿手机试玩”的体验。

形态：

- Capacitor / PWA App 壳。
- 竖屏移动端体验。
- App 内首页是 Live2D 房间的占位版本。
- 使用静态立绘差分 + CSS 动效模拟 Live2D。
- 本地 JSON 状态机管理剧情、好感、心情、动态。
- 桌面小组件先用 App 内模拟页展示，不做原生 widget。

新增能力：

```pseudo
local_state = {
  affection: 42,
  mood: 58,
  trust: 20,
  current_route: "dessert",
  feed_liked: false,
  memories: [
    "用户昨晚说焦虑的时候可以吃点甜的"
  ]
}
```

关键用例：

- 甜品店锁屏路线。
- QQ 空间点赞回流。
- 自由输入后，她能用 2-3 条预置回应承接。
- 桌面小组件模拟：显示“刚到甜品店”“我有件事想给你看”。

不做：

- 不做后端。
- 不做真实推送。
- 不做真实摄像头。
- 不接 LLM。

验收标准：

- 可以部署到 Web 或打包到手机预览。
- 所有状态变化都不是假文字，而是来自同一份本地状态。
- 选择后表情、心情、好感、动态状态同步变化。

建议周期：3-5 天。

## 3. Demo 2：Live2D 角色演出 Demo

目标：证明“女主角不是 UI 图，而是关系反馈器”。

形态：

- 在 App 壳里接入真实 Live2D。
- 推荐路线：PixiJS + pixi-live2d-display + Capacitor WebView。
- Live2D 可以先用可商用测试模型或内部临时模型。
- 每个剧情节点绑定表情和 motion。

新增能力：

```pseudo
function apply_relationship_effect(effect):
  relationship.affection += effect.affection
  relationship.mood += effect.mood
  relationship.trust += effect.trust

  live2d_state = map_relationship_to_live2d(
    mood = relationship.mood,
    affection_delta = effect.affection,
    scene = current_scene
  )

  live2d.play_expression(live2d_state.expression)
  live2d.play_motion(live2d_state.motion)
```

关键演出：

- 她发甜品照片前：害羞、期待。
- 用户关心她：微笑、靠近。
- 用户说下次带她点别的：脸红、别过头。
- 用户敷衍：短暂沉默或不满。
- 动态回流：有点得意地靠近。

不做：

- 不追求完整换装系统。
- 不做复杂触摸区域。
- 不做嘴型和语音同步，除非已有资产。

验收标准：

- 用户做选择后，Live2D 反应必须在 300ms 内出现。
- 至少 5 个表情状态、3 个 motion。
- 小组件使用同一套角色状态生成静态快照概念图。

建议周期：5-8 天。

## 4. Demo 3：主动发言引擎 Mock 服务 Demo

目标：证明“主动”不是硬编码剧情，而是一个可扩展机制。

形态：

- 轻量后端或本地 mock service。
- 输入：记忆、她的一天、关系状态、时间、动态互动。
- 输出：主动候选、渠道、文案、deep link。

核心流程：

```pseudo
function demo_proactive_tick():
  context = {
    memory: "用户昨晚说焦虑可以吃甜的",
    her_day: "她今天 15:20 去了甜品店",
    relationship: { affection: 42, mood: 58, trust: 20 },
    now: "15:31",
    quiet_hours: false
  }

  candidate = ProactiveEngine.pick_best(context)

  assert candidate.channel == "notification"
  assert candidate.reason contains "用户昨晚"
  assert candidate.memory_anchor exists
  assert candidate.her_day_anchor exists

  send_demo_notification(candidate)
```

必须支持的主动来源：

- 昨晚记忆 -> 今日行动。
- 动态点赞 -> 私聊回流。
- 兴趣记忆 -> 热点吐槽。
- 生日日期 -> 记忆礼物。
- 小组件低打扰状态。

不做：

- 不做复杂推荐系统。
- 不接真实互联网热点，先用假新闻池。
- 不做生产级 APNs/FCM。

验收标准：

- 每条主动消息都能展示 reason、memory_anchor、her_day_anchor。
- 可以在调试面板里看到“为什么她现在找你”。
- 用户看不到调试理由，只看到自然台词。

建议周期：4-6 天。

## 5. Demo 4：摄像头“给她看一眼” Demo

目标：证明双向生活交换：她给你看她的一天，你也能把你的世界拿给她看。

形态：

- App 内相机/相册入口。
- 用户拍一张照片或选择图片。
- 先用 mock vision，也可以接多模态模型。
- 她根据画面做角色化回应。

核心流程：

```pseudo
function on_user_show_photo(photo):
  show_user_photo_in_chat(photo)

  visual_summary = Vision.describe(photo)

  heroine_reply = CharacterReply.generate(
    intent = "react_to_user_world",
    visual_summary = visual_summary,
    relationship = current_relationship,
    recent_context = recent_chat
  )

  heroine_say(heroine_reply)

  if visual_summary.is_personal_or_repeated_interest:
    Memory.save("用户给我看过：" + visual_summary.safe_summary)
```

演示样例：

- 用户拍晚霞：她说“原来你那边现在是这样的啊。”
- 用户拍晚饭：她接上甜品店路线，“我们今天算不算一起吃甜的了？”
- 用户拍模型店：她记住用户对高达/模型的偏好。

不做：

- 不做后台摄像头。
- 不做实时视频陪看。
- 不做敏感人物识别。

验收标准：

- 摄像头必须由用户主动打开。
- 照片进入聊天流。
- 她的回应必须像角色，不像图像识别报告。
- 至少一条照片摘要能进入后续记忆。

建议周期：3-5 天。

## 6. Demo 5：投资人展示版

目标：把前面能力剪成一个完整、打动人的 5 分钟展示。

推荐演示脚本：

1. 前一晚，用户和她聊焦虑。
2. 用户说：“焦虑的时候可以吃点甜的。”
3. 第二天下午，桌面小组件显示：“刚到一个地方。”
4. 锁屏消息：“猜猜我现在在哪里？”
5. 点开 App，Live2D 女主说：“你昨晚不是说，焦虑的时候可以吃点甜的吗？我现在在甜品店哦。”
6. 她发甜品照片，用户保存。
7. 用户选择“下次我带你点别的。”
8. 好感、心情、Live2D 表情变化。
9. 她发 QQ 空间动态。
10. 用户点赞。
11. 她私聊回流：“你还点赞，看来你真的觉得这家可以？”
12. 用户晚上拍晚霞给她看。
13. 她说：“原来你那边现在是这样的啊。”
14. 结尾展示主动发言调试面板：每次找用户都有 reason 和 memory_anchor。

这个脚本要让观众记住一句话：

> 她有她的一天，也在意你的一天。

建议周期：2-3 天打磨。

## 7. 版本路线总表

| 版本 | 名称 | 证明什么 | 主要交付 | 周期 |
| --- | --- | --- | --- | --- |
| Demo 0 | 故事型点击 Demo | 核心故事打动人 | HTML 点击路线 | 1-2 天 |
| Demo 1 | App 壳 Demo | 手机内体验成立 | PWA/Capacitor 壳 + 本地状态机 | 3-5 天 |
| Demo 2 | Live2D 演出 Demo | 女主是关系反馈器 | Live2D 表情/motion 接剧情 | 5-8 天 |
| Demo 3 | 主动引擎 Demo | 主动不是硬编码 | Mock Proactive Engine | 4-6 天 |
| Demo 4 | 给她看一眼 Demo | 双向交换一天 | 相机/相册 + 图像回应 | 3-5 天 |
| Demo 5 | 投资人展示版 | 可讲、可录、可传播 | 5 分钟完整脚本 | 2-3 天 |

## 8. 我建议的实际执行顺序

不要严格按编号串行做。推荐：

1. 先完成 Demo 0 的表达打磨。
2. 并行启动 Demo 2 的 Live2D 技术验证。
3. Demo 1 把 Demo 0 搬进 App 壳。
4. Demo 3 用 mock service 替换硬编码主动逻辑。
5. Demo 4 加入摄像头，形成“双向一天”。
6. 最后统一剪成 Demo 5。

原因：

- Live2D 是最大未知数，要早验证。
- 主动引擎可以先 mock，不要让后端拖住体验。
- 摄像头很动人，但不是第一条核心闭环，放在展示路线成立后加。

## 9. Demo 成功标准

### 情绪标准

- 用户会说：“她真的记得我昨天说的话。”
- 用户会说：“她像有自己的生活。”
- 用户会说：“这不是普通 AI 聊天。”

### 产品标准

- 主动消息打开率在测试中明显高于普通 App 提醒。
- 用户愿意走完“锁屏 -> 聊天 -> 动态 -> 私聊回流”。
- 用户能理解小组件是低打扰存在感，不是普通入口。
- 用户愿意主动拍照给她看。

### 工程标准

- 状态机清晰。
- 关键用例可重复演示。
- Live2D 表情和关系数值联动。
- 主动候选有可解释 reason。
- 不依赖真实屏幕读取。

## 10. 当前最应该立刻做的 Demo

我建议下一步做：

> Demo 1.5：App 壳 + Live2D 最小演出 + 本地主动状态机。

它不是完整 Demo 2，也不是完整 Demo 3，而是最适合快速证明产品感的一版。

范围：

- Capacitor/PWA 竖屏 App。
- 一个 Live2D 或 Live2D 占位角色。
- 当前甜品店完整路线。
- QQ 空间点赞回流。
- 一个小组件模拟页。
- 一个主动引擎调试面板，只展示给团队。

这版做出来后，就能比较清楚地判断：这个东西是真的有关系感，还是只是漂亮的交互幻灯片。
