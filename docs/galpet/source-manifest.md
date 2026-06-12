# GalPet 资料来源清单

整理时间：2026-06-10，Asia/Shanghai。版本判断规则：优先看文档/会议日期；同日资料再看源文件修改时间；冲突时以较新的明确结论为准。

## 产品与架构文档

| 项目内文件 | 原始来源 | 文档日期 | 源文件修改时间 | 状态 |
| --- | --- | --- | --- | --- |
| [product/2026-06-07-galgame-desktop-pet-mrd.md](product/2026-06-07-galgame-desktop-pet-mrd.md) | `/Users/yunshan/算力浪费指南内容/docs/product/2026-06-07-galgame-desktop-pet-mrd.md` | 2026-06-07 | 2026-06-08 13:41:10 +0800 | 早期 MRD，保留市场/用户/定位依据 |
| [product/2026-06-07-galgame-desktop-pet-prd.md](product/2026-06-07-galgame-desktop-pet-prd.md) | `/Users/yunshan/算力浪费指南内容/docs/product/2026-06-07-galgame-desktop-pet-prd.md` | 2026-06-07 | 2026-06-08 13:41:59 +0800 | 早期 PRD，部分范围被 6 月 9 日文档收窄 |
| [product/2026-06-08-deskpet-meeting-demo-path.md](product/2026-06-08-deskpet-meeting-demo-path.md) | `/Users/yunshan/算力浪费指南内容/docs/product/2026-06-08-deskpet-meeting-demo-path.md` | 2026-06-08 | 2026-06-08 17:14:03 +0800 | 15:02 会议后的 Demo 路径提取 |
| [product/2026-06-09-galpet-proactive-live2d-architecture.md](product/2026-06-09-galpet-proactive-live2d-architecture.md) | `/Users/yunshan/算力浪费指南内容/docs/product/2026-06-09-galpet-proactive-live2d-architecture.md` | 2026-06-09 | 2026-06-09 12:56:48 +0800 | 较早架构草案；小组件/摄像头/服务端范围被后续文档收窄 |
| [product/2026-06-09-galpet-key-usecases-pseudocode.md](product/2026-06-09-galpet-key-usecases-pseudocode.md) | `/Users/yunshan/算力浪费指南内容/docs/product/2026-06-09-galpet-key-usecases-pseudocode.md` | 2026-06-09 | 2026-06-09 13:57:28 +0800 | 用例和对象模型参考；部分用例不是当前 MVP 范围 |
| [product/2026-06-09-galpet-demo-version-plan.md](product/2026-06-09-galpet-demo-version-plan.md) | `/Users/yunshan/算力浪费指南内容/docs/product/2026-06-09-galpet-demo-version-plan.md` | 2026-06-09 | 2026-06-09 13:59:46 +0800 | 历史 Demo 分层计划；只作展示素材参考，不作为当前产品执行方案 |
| [product/2026-06-09-galpet-local-first-core-loop-architecture.md](product/2026-06-09-galpet-local-first-core-loop-architecture.md) | `/Users/yunshan/算力浪费指南内容/docs/product/2026-06-09-galpet-local-first-core-loop-architecture.md` | 2026-06-09 | 2026-06-09 14:45:21 +0800 | 替换/修正早期服务端、小组件、摄像头路线 |
| [product/2026-06-09-galpet-mvp-implementation-plan.md](product/2026-06-09-galpet-mvp-implementation-plan.md) | `/Users/yunshan/算力浪费指南内容/docs/product/2026-06-09-galpet-mvp-implementation-plan.md` | 2026-06-09 | 2026-06-09 15:09:28 +0800 | 已被真实核心闭环计划取代；保留为历史范围和反例参考 |
| [../superpowers/plans/2026-06-09-galpet-real-core-loop-mvp.md](../superpowers/plans/2026-06-09-galpet-real-core-loop-mvp.md) | 本项目内 2026-06-09 晚间收敛计划 | 2026-06-09 | 2026-06-09 晚间 | 当前执行计划；以 AI 日程、主动引擎、真实回复、TTS/Live2D 呈现为闭环 |
| [product/2026-06-10-galpet-real-product-development-plan.md](product/2026-06-10-galpet-real-product-development-plan.md) | 本项目内 2026-06-10 收敛计划 | 2026-06-10 | 2026-06-10 05:00 后 | 当前产品开发计划入口；含开源参考、真实用例、回复链路、主动链路、阶段验收和非 Demo 判定线 |
| [product/2026-06-09-galpet-tts-experiment-notes.md](product/2026-06-09-galpet-tts-experiment-notes.md) | 本项目内 2026-06-09 TTS 实验记录 | 2026-06-09 | 2026-06-09 晚间 | MiniMax、豆包、Qwen/CosyVoice 的音色复刻、情绪控制、枕边/RP 语音实测结论 |
| [product/2026-06-11-galpet-memory-backend-selection.md](product/2026-06-11-galpet-memory-backend-selection.md) | 2026-06-11 对 Open LLM Vtuber、Mem0、Letta、Graphiti 的调研和架构收敛 | 2026-06-11 | 2026-06-11 | 当前长期记忆后端选型结论；自研关系记忆为权威层，Mem0 只做候选/召回，Letta 作参考，Graphiti 作中长期时间图谱方向 |

## 会议转录

| 项目内文件 | 原始来源 | 会议时间 | 源文件修改时间 | 说明 |
| --- | --- | --- | --- | --- |
| [meetings/2026-06-08-1502-deskpet-meeting-transcript.md](meetings/2026-06-08-1502-deskpet-meeting-transcript.md) | `/Users/yunshan/Downloads/文字记录：桌宠的视频会议 2026年6月8日.md` | 2026-06-08 15:02-17:03 +0800 | 2026-06-08 17:07:38 +0800 | 第一场会议，讨论桌宠、小组件、主动消息、Galgame/关系/记忆 |
| [meetings/2026-06-08-2002-deskpet-meeting-transcript.md](meetings/2026-06-08-2002-deskpet-meeting-transcript.md) | `/Users/yunshan/Downloads/文字记录：桌宠的视频会议 2026年6月8日 (1).md` | 2026-06-08 20:02-22:22 +0800 | 2026-06-09 10:44:34 +0800 | 第二场会议，继续讨论独立 App、竞品、Demo 和执行感 |

## UI 原型与截图

| 项目内文件 | 原始来源 | 源文件修改时间 | 说明 |
| --- | --- | --- | --- |
| [ui-concepts/galpet-ui-concepts.html](ui-concepts/galpet-ui-concepts.html) | `/Users/yunshan/算力浪费指南内容/docs/product/ui-concepts/galpet-ui-concepts.html` | 2026-06-08 11:57:18 +0800 | 早期 UI 概念 HTML |
| [ui-concepts/galpet-ui-concepts.png](ui-concepts/galpet-ui-concepts.png) | `/Users/yunshan/算力浪费指南内容/docs/product/ui-concepts/galpet-ui-concepts.png` | 2026-06-08 11:58:08 +0800 | UI 概念截图 |
| [ui-concepts/galpet-ui-concepts-tight.png](ui-concepts/galpet-ui-concepts-tight.png) | `/Users/yunshan/算力浪费指南内容/docs/product/ui-concepts/galpet-ui-concepts-tight.png` | 2026-06-08 11:58:48 +0800 | 紧凑版 UI 概念截图 |
| [ui-concepts/galpet-touching-moments.html](ui-concepts/galpet-touching-moments.html) | `/Users/yunshan/算力浪费指南内容/docs/product/ui-concepts/galpet-touching-moments.html` | 2026-06-08 15:03:33 +0800 | 触动时刻原型 |
| [ui-concepts/galpet-touching-moments.png](ui-concepts/galpet-touching-moments.png) | `/Users/yunshan/算力浪费指南内容/docs/product/ui-concepts/galpet-touching-moments.png` | 2026-06-08 15:04:21 +0800 | 触动时刻截图 |
| [ui-concepts/galpet-lockscreen-route-demo.html](ui-concepts/galpet-lockscreen-route-demo.html) | `/Users/yunshan/算力浪费指南内容/docs/product/ui-concepts/galpet-lockscreen-route-demo.html` | 2026-06-08 18:01:22 +0800 | 锁屏路径 Demo HTML |
| [ui-concepts/galpet-lockscreen-route-demo.png](ui-concepts/galpet-lockscreen-route-demo.png) | `/Users/yunshan/算力浪费指南内容/docs/product/ui-concepts/galpet-lockscreen-route-demo.png` | 2026-06-08 17:58:00 +0800 | 锁屏路径截图 |
| [ui-concepts/galpet-lockscreen-route-demo-live.png](ui-concepts/galpet-lockscreen-route-demo-live.png) | `/Users/yunshan/算力浪费指南内容/docs/product/ui-concepts/galpet-lockscreen-route-demo-live.png` | 2026-06-08 18:02:24 +0800 | 锁屏路径 live 截图 |
| [ui-concepts/galpet-interest-resonance-demo.html](ui-concepts/galpet-interest-resonance-demo.html) | `/Users/yunshan/算力浪费指南内容/docs/product/ui-concepts/galpet-interest-resonance-demo.html` | 2026-06-08 18:13:37 +0800 | 兴趣共振 Demo HTML |
| [ui-concepts/galpet-interest-resonance-demo.png](ui-concepts/galpet-interest-resonance-demo.png) | `/Users/yunshan/算力浪费指南内容/docs/product/ui-concepts/galpet-interest-resonance-demo.png` | 2026-06-08 18:14:07 +0800 | 兴趣共振截图 |
