# GalPet TTS 实验结论

整理时间：2026-06-09，Asia/Shanghai。

本文记录 2026-06-09 对中文 TTS、复刻音色、情绪控制、枕边/亲密 RP 声音表现的实验结果。后续项目里接入 TTS 时，优先按本文结论走，避免重复试错。

## 结论先行

当前最可用方案是：

```text
MiniMax speech-2.8-hd
+ 授权参考音频克隆
+ 短句分段生成
+ interjection tags
+ pitch 固定 0
+ 轻量 speed / emotion
+ 拼接后做 stereo 近耳后处理
```

不要把“情绪控制”理解成只传 `emotion=happy/sad`。在克隆音色上，`emotion` 只是轻微语气偏移；真正有效的是“台词语义、短句节奏、语气词/声学标签、分段拼接和后处理”一起做。

当前最佳可听样本：

- 分段导演 + 枕边后处理：`outputs/minimax-segmented-bedside-director-2026-06-09/21-segmented-bedside-left.m4a`
- 同一批的干声拼接对照：`outputs/minimax-segmented-bedside-director-2026-06-09/20-segmented-dry-assembled.m4a`
- Interjection 全量试听：`outputs/minimax-all-interjection-adult-audition-2026-06-09/`
- 三供应商/音色网页对比：<http://aichaos.fun/demo/tts-test/>

## 已试过什么

### MiniMax

试验过：

- `speech-02-hd` / `speech-2.8-hd` TTS。
- 系统音色。
- 参考音频克隆。
- 同一克隆音色不同 `emotion`。
- `speed` / `pitch`。
- `(breath)`、`(sighs)`、`(laughs)` 等 interjection tags。
- 长段一次生成。
- 短句分段生成 + 后处理。

关键结论：

- MiniMax 是目前最适合继续接入 GalPet 的云 TTS。
- 克隆音色可以使用 `speech-2.8-hd` 的 interjection tags。
- `pitch` 非常容易破坏克隆音色身份；默认必须保持 `0`。
- `emotion` 在克隆音色上不够强，不能单独承担表演。
- 长段一次生成会变成朗读，感情平。
- 分段生成比长段生成更像“贴近说话”。
- 系统音色有角色声线，但也不是真正 galgame CV 演技，不能只靠系统音色解决“二次元味”。

推荐参数基线：

```json
{
  "model": "speech-2.8-hd",
  "voice_setting": {
    "voice_id": "<authorized-cloned-voice-id>",
    "speed": 0.60,
    "vol": 1.0,
    "pitch": 0,
    "emotion": "neutral"
  },
  "audio_setting": {
    "sample_rate": 32000,
    "bitrate": 128000,
    "format": "mp3",
    "channel": 1
  }
}
```

`speed` 建议：

- 普通对话：`0.82-1.0`
- 温柔/睡前：`0.68-0.82`
- 枕边碎句：`0.56-0.72`
- 生气/调侃：`0.9-1.05`

`pitch` 建议：

- 默认 `0`。
- 不建议再用 `-1/+1` 做风格变化。实测会明显不像原音色。

### MiniMax Interjection Tags

官方 `speech-2.8-hd` 支持的 19 个 tag 已经用克隆音色实测：

```text
(laughs)
(chuckle)
(coughs)
(clear-throat)
(groans)
(breath)
(pant)
(inhale)
(exhale)
(gasps)
(sniffs)
(sighs)
(snorts)
(burps)
(lip-smacking)
(humming)
(hissing)
(emm)
(sneezes)
```

实测结论：

- 推荐用于 RP/枕边：`(breath)`、`(emm)`、`(sighs)`、`(inhale)`、`(exhale)`、`(chuckle)`。
- 可以按场景少量使用：`(pant)`、`(groans)`、`(gasps)`、`(lip-smacking)`、`(hissing)`。
- 谨慎使用：`(laughs)` 容易变亮、跳脱；`(humming)` 容易异常或生成奇怪长音；`(burps)`、`(coughs)`、`(sneezes)` 更像特殊情境/喜剧用途。
- ASR 检查显示英文 tag 没有被直接读出。

推荐写法：

```text
(breath) 嗯……
别动。

(emm) 对……就这样。
再近一点。

(sighs) 今天已经结束了。
不用再撑着了。

(chuckle) 怎么还在看我呀。
好啦……不逗你了。
```

### 豆包

试验过：

- 旧 V1 `openspeech.bytedance.com/api/v1/tts`。
- V3 `openspeech.bytedance.com/api/v3/tts/unidirectional`。
- `seed-icl-2.0`。
- 声音复刻音色。
- `emotion` / `emotion_scale`。
- `speech_rate`。
- `context_texts`。
- 方括号标签、`<cot>` 标签、`use_tag_parser`。
- 豆包 ASR 回听验证。

关键结论：

- 豆包 V3 比旧 V1 更适合当前项目。
- 稳定可用的控制面是：正文语义改写 + 隐藏 `context_texts` + `speech_rate` + 少量 `emotion/emotion_scale`。
- `req_params.additions` 必须传 JSON 字符串，不是对象。
- 不要把 `[贴近耳边，轻轻吸气]` 这种标签放进正文，实测会被直接读出来。
- `<cot text="...">正文</cot>` 偶尔能过滤，但稳定性差，同一请求重复生成有时会读成 “cotangent text 等于...”，不能用于生产。
- 豆包整体更自然、更干净，但更像自然 TTS，不像强表演型 RP。

推荐豆包调用形态：

```json
{
  "req_params": {
    "text": "嗯……好像没有。除了我能看懂的干湿度以外，就一堆……看不懂的参数。",
    "speaker": "<configured-doubao-voice-id>",
    "audio_params": {
      "format": "mp3",
      "sample_rate": 24000,
      "speech_rate": -12,
      "emotion": "neutral",
      "emotion_scale": 3
    },
    "additions": "{\"context_texts\":[\"#贴近耳边、很轻、温柔、带一点犹豫；控制词不要读出来，只影响语气。\"]}"
  }
}
```

豆包适合作为：

- 稳定、干净、自然的通用语音备选。
- 不需要明显喘息/叹息/声学事件的普通陪伴语音。
- 对 MiniMax 失败或限流时的 fallback。

豆包不适合作为：

- 强 ASMR/枕边声学事件主力。
- 依赖内嵌标签的精细 RP 表演。

### Qwen / CosyVoice

调研结论：

- Qwen3-TTS 的能力拆分明显：`qwen3-tts-instruct-flash` 支持 instruction/emotion，但不支持 custom voice；`qwen3-tts-vc-*` 和 `qwen3-tts-vd-*` 支持自定义音色，但不支持同样强的 instruction control。
- 因此 Qwen 当前不适合“同一克隆音色 + 每句话动态情绪/气声/表演”这个目标。
- 阿里 CosyVoice SSML 可以控制 prosody、pause、rate、pitch 等，但不是同音色强情绪表演方案。

## 当前推荐接入方案

### V1 产品内 TTS Provider

建议实现统一接口：

```ts
type TTSStyle =
  | "neutral"
  | "soft"
  | "bedside"
  | "teasing"
  | "shy"
  | "sad"
  | "angry"
  | "comforting";

type TTSLine = {
  text: string;
  style: TTSStyle;
  tags?: Array<"breath" | "emm" | "sighs" | "chuckle" | "inhale" | "exhale" | "pant">;
  speed?: number;
};

type TTSResult = {
  audioUrlOrPath: string;
  durationMs?: number;
  provider: "minimax" | "doubao";
  debug?: unknown;
};
```

默认路由：

```text
普通语音：Doubao 或 MiniMax 均可
情绪/RP/枕边：MiniMax 优先
需要稳定干净、不读标签：Doubao
需要 interjection tags：MiniMax
```

### 枕边/亲密语音生成器

不要让模型一次生成 60-90 秒长段。建议做 `BedsideSpeechDirector`：

1. LLM 或规则把回复拆成 8-20 个短片段。
2. 每段独立决定 `speed`、`emotion`、interjection tag、停顿时长、目标音量。
3. MiniMax 分段生成。
4. 本地拼接，按片段调整音量和停顿。
5. 需要近耳感时做 stereo DSP 后处理。
6. 结果缓存，避免重复消耗和延迟。

片段示例：

```json
[
  {
    "text": "(breath) 嗯……",
    "speed": 0.62,
    "emotion": "neutral",
    "gain": 0.78,
    "pauseAfterSec": 0.72
  },
  {
    "text": "别动。就这样……靠着我。",
    "speed": 0.68,
    "emotion": "neutral",
    "gain": 0.92,
    "pauseAfterSec": 0.46
  }
]
```

### 延迟预期

实测 MiniMax 单条短句通常约 `0.6-1.5s` 返回，较长句约 `1-2s`。分段串行会变慢，所以交互场景建议：

- 前两句先生成并播放。
- 后续片段并行或排队生成。
- 播放队列边播边补。
- 高频语气词/短回应可以缓存。

豆包 V3 单条通常约 `0.8-1.8s`，自然语音 fallback 可用。

## 已证伪或不推荐

- 不推荐通过大幅 `pitch` 让声音更可爱或更低。实测会破坏克隆音色身份。
- 不推荐只传 `emotion` 期待强表演。克隆音色上变化不明显。
- 不推荐 MiniMax 长段一次生成做枕边 RP。会变成朗读。
- 不推荐直接把豆包语音标签写入正文。会被读出来。
- 不推荐依赖豆包 `<cot>` 标签解析。稳定性不足。
- 不推荐用自然参考音频克隆后强行 prompt 成二次元 CV。会变成“真人认真念二次元台词”，违和。
- MiniMax 系统音色有角色声线，但情绪仍平，不应作为强演技方案。

## 输出资产索引

网页对比：

- `site-demo/tts-test/`
- 线上地址：<http://aichaos.fun/demo/tts-test/>

主要实验输出：

| 目录 | 内容 |
| --- | --- |
| `outputs/minimax-rp-emotion-new-clone-2026-06-09/` | 新参考音频克隆后的 10 个 RP 情绪样本 |
| `outputs/tts-provider-rp-emotion-compare-2026-06-09/` | MiniMax、MiniMax + 声音分离、豆包三列对比源素材 |
| `outputs/minimax-anime-enhanced-rp-2026-06-09/` | MiniMax 二次元增强版；效果不佳，仅作反例 |
| `outputs/minimax-system-voice-anime-audition-2026-06-09/` | MiniMax 系统音色候选试听；角色声线有，但情绪平 |
| `outputs/minimax-bedside-dsp-test-2026-06-09/` | 长段 dry + stereo 枕边后处理；空间感改善但表演仍干 |
| `outputs/minimax-segmented-bedside-director-2026-06-09/` | 当前最佳：分段导演 + 拼接 + stereo 后处理 |
| `outputs/minimax-clone-interjection-test-2026-06-09/` | 克隆音色 interjection tags 初测 |
| `outputs/minimax-all-interjection-adult-audition-2026-06-09/` | 19 个 interjection tags 全量试听和 ASR 检查 |
| `outputs/doubao-v3-context-only-emotion-test-2026-06-09/` | 豆包稳定控制方式：context-only |
| `outputs/doubao-v3-tag-syntax-test-2026-06-09/` | 豆包标签语法反例测试 |
| `outputs/doubao-v3-cot-repeat-check-2026-06-09/` | 豆包 `<cot>` 不稳定性验证 |

## 合规和工程注意

- 只使用授权、成年、允许复刻和衍生生成的声音。
- 不要把 API key、token、App Secret 写入文档、源码或 summary。
- 供应商云 API 对成人内容的政策可能变化；当前实验以成人亲密、非露骨文本为主。
- 真正露骨成人 RP 如果要长期产品化，建议预留本地/自托管 TTS 或 VC 路线，避免完全依赖云服务政策。

## 下一步建议

1. 在 `apps/galpet-mvp` 里抽象 `TTSProvider`，先接 MiniMax + 豆包两个 adapter。
2. 做 `SpeechDirector`：把普通回复拆成可播短句，自动插入少量 tag 和停顿。
3. 做本地音频缓存，按 `provider + voiceId + text + style + speed + emotion` 建 key。
4. 对枕边/亲密场景使用 MiniMax 分段生成；普通场景用豆包或 MiniMax 直接生成。
5. 做 Debug Panel：展示原文、分段、tag、参数、生成耗时和音频链接。
6. 如果继续追求“会演”的二次元/成人 RP，需要找本身带强表演的授权参考音频，或者评估 TTS + RVC/VC 的二阶段链路。
