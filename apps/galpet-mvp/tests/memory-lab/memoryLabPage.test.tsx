import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MockAIClient } from '../../src/ai/MockAIClient'
import { CompanionLab } from '../../src/memory-lab/CompanionLab'
import { MemoryLab } from '../../src/memory-lab/MemoryLab'
import type { TTSAdapter } from '../../src/presentation/TTSAdapter'
import { saveLocalRuntimeConfig } from '../../src/runtime/localRuntimeConfig'
import { memoryLabTTSApiPrefix, ttsChatDemoStyles } from '../../src/tts-chat-demo/shared'

const originalFetch = globalThis.fetch
const memoryLabTabWorkspace: Record<string, string> = {
  数据源总览: '总览',
  对话与链路日志: '运行日志',
  本轮链路: '运行日志',
  全部日志: '运行日志',
  运行快照: '运行日志',
  主动候选池: '运行日志',
  触摸互动: '运行日志',
  状态总览: '状态库',
  角色日程: '状态库',
  用户记忆与关系: '状态库',
  用户画像与日程: '状态库',
  环境与信息圈: '状态库',
  剧情状态: '状态库',
  角色经历回填: '状态库',
  人物卡与传记库: '状态库',
  规划器与提示词: '配置',
  语音配置: '配置',
  图片与人设图: '配置',
  会议目标与差距: '目标与验收',
}

async function openMemoryLabTab(user: ReturnType<typeof userEvent.setup>, tabLabel: string): Promise<void> {
  const workspace = memoryLabTabWorkspace[tabLabel]
  if (workspace) {
    await user.click(screen.getByRole('button', { name: workspace }))
  }
  await user.click(screen.getByRole('button', { name: tabLabel === '对话与链路日志' ? '本轮链路' : tabLabel }))
}

afterEach(() => {
  globalThis.fetch = originalFetch
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('MemoryLab', () => {
  it('integrates free chat and touch reactions in the companion experience page', async () => {
    const user = userEvent.setup()
    render(<CompanionLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    expect(screen.getByRole('heading', { name: 'Nakojo Companion Lab' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '回她一句' }))
    expect(screen.getByLabelText('和她说话')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('和她说话'))
    await user.type(screen.getByLabelText('和她说话'), '感觉大家都在往前走，只有我一直停在原地。')
    await user.click(screen.getByRole('button', { name: '发送' }))

    expect((await screen.findAllByText('感觉大家都在往前走，只有我一直停在原地。')).length).toBeGreaterThan(0)
    expect((await screen.findAllByText('听起来你今天有点累。那我就不吵你，我们慢慢待一会儿。')).length).toBeGreaterThan(0)

    expect(await screen.findByRole('button', { name: '轻点她的笔记本' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '轻点她的笔记本' }))

    expect((await screen.findAllByText('别偷看啦，我还没写完呢。')).length).toBeGreaterThan(0)
    expect(screen.getByText(/haptic light_tick/)).toBeInTheDocument()
  })

  it('renders the companion page as a mobile-first presence surface with a bottom interaction drawer', async () => {
    render(<CompanionLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    expect(screen.getByRole('heading', { name: '古河渚' })).toBeInTheDocument()
    expect(screen.getByLabelText('当前生活状态')).toBeInTheDocument()
    expect(screen.getByText('现在')).toBeInTheDocument()
    expect(screen.getByText('可打扰程度')).toBeInTheDocument()
    expect(screen.getByLabelText('底部互动抽屉')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Companion navigation' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /私聊/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /她今天/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /动态/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /回忆/ })).toBeInTheDocument()
  })

  it('auto prepares touch hotspots so the stage is immediately interactive', async () => {
    render(<CompanionLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    expect(await screen.findByRole('button', { name: '轻点她的笔记本' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '点点手边物品' })).toBeInTheDocument()
  })

  it('renders playable voice controls in the companion current line when TTS is ready', async () => {
    const user = userEvent.setup()
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    render(<CompanionLab runtimeEnv={{}} testAIClient={new MockAIClient()} testTTSAdapter={new ReadyTestTTSAdapter()} />)

    await user.click(screen.getByRole('button', { name: '回她一句' }))
    await user.click(screen.getByRole('button', { name: '发送' }))

    const audio = await screen.findByLabelText('当前语音播放')
    expect(audio.tagName.toLowerCase()).toBe('audio')
    expect(audio).toHaveAttribute('src', expect.stringContaining('blob:'))
    expect(screen.getByText('voice ready')).toBeInTheDocument()
    expect(play).toHaveBeenCalled()
  })

  it('uses model display segments for the dialogue box and model voiceText for TTS', async () => {
    const user = userEvent.setup()
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const tts = new CapturingReadyTTSAdapter()
    render(<CompanionLab runtimeEnv={{}} testAIClient={new SegmentedVoiceAIClient()} testTTSAdapter={tts} />)

    await user.click(screen.getByRole('button', { name: '回她一句' }))
    await user.click(screen.getByRole('button', { name: '发送' }))

    const dialogueBox = await screen.findByLabelText('当前台词框')
    expect(within(dialogueBox).getByText('第一段，放在台词框里。')).toBeInTheDocument()
    expect(within(dialogueBox).getByText('第二段，不要挤成一大坨。')).toBeInTheDocument()
    expect(tts.lastInput?.text).toBe('语音只读这一句，和屏幕分段同义。')
  })

  it('presents the latest interaction as a galgame-style current line with choices', async () => {
    const user = userEvent.setup()
    render(<CompanionLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await user.click(await screen.findByRole('button', { name: '轻点她的笔记本' }))

    const dialogueBox = await screen.findByLabelText('当前台词框')
    expect(within(dialogueBox).getByText('你点了轻点她的笔记本')).toBeInTheDocument()
    expect(within(dialogueBox).getByText('古河渚')).toBeInTheDocument()
    expect(within(dialogueBox).getByText('别偷看啦，我还没写完呢。')).toBeInTheDocument()
    expect(within(dialogueBox).getByRole('button', { name: '顺手而已？' })).toBeInTheDocument()
    expect(within(dialogueBox).getByRole('button', { name: '那给我也看看' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '回她一句' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '回她一句' }))

    expect(screen.getByLabelText('和她说话')).toBeInTheDocument()
  })

  it('cools down repeated touch on the same hotspot instead of allowing infinite sweet reactions', async () => {
    const user = userEvent.setup()
    render(<CompanionLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    const notebook = await screen.findByRole('button', { name: '轻点她的笔记本' })

    await user.click(notebook)
    expect((await screen.findAllByText('别偷看啦，我还没写完呢。')).length).toBeGreaterThan(0)

    expect(screen.queryByRole('button', { name: '轻点她的笔记本' })).not.toBeInTheDocument()
    expect(screen.queryByText('她刚刚已经回应过这里了，先让这一下停一会儿。')).not.toBeInTheDocument()
  })

  it('lets Memory Lab inspect shared run logs created by the companion experience page', async () => {
    const user = userEvent.setup()
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const firstRender = render(<CompanionLab runtimeEnv={{}} testAIClient={new MockAIClient()} testTTSAdapter={new ReadyTestTTSAdapter()} />)

    await user.click(screen.getByRole('button', { name: '回她一句' }))
    await user.click(screen.getByRole('button', { name: '发送' }))
    expect((await screen.findAllByText('听起来你今天有点累。那我就不吵你，我们慢慢待一会儿。')).length).toBeGreaterThan(0)
    await user.click(await screen.findByRole('button', { name: '轻点她的手边' }))
    expect((await screen.findAllByText('现在还不太可以这样。先、先别闹。')).length).toBeGreaterThan(0)
    firstRender.unmount()

    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    expect(await screen.findByRole('heading', { name: '共享运行记录' })).toBeInTheDocument()
    expect(screen.getAllByText('体验页').length).toBeGreaterThan(0)
    expect(screen.getAllByText('被动回复').length).toBeGreaterThan(0)

    await user.selectOptions(screen.getByLabelText('运行类型过滤'), 'touch_input')

    expect(screen.getAllByText('触摸输入').length).toBeGreaterThan(0)
    expect(screen.getByText('TTS request text')).toBeInTheDocument()
    expect(screen.getAllByText('现在还不太可以这样。先、先别闹。').length).toBeGreaterThan(0)
    expect(screen.getByText('screen text')).toBeInTheDocument()
    expect(screen.getAllByText(/relationship stage acquaintance is below hotspot requirement friend/).length).toBeGreaterThan(0)
  })

  it('renders as an isolated real-chain lab without API key inputs or import hooks', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    expect(screen.getByRole('heading', { name: 'AiKanojo Memory Lab' })).toBeInTheDocument()
    expect(screen.getByText('隔离沙盒')).toBeInTheDocument()
    expect(screen.getAllByText('真实 LocalBrain').length).toBeGreaterThan(0)
    expect(screen.getByText('test-double direct')).toBeInTheDocument()
    expect(screen.queryByLabelText('DeepSeek API Key')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('AI API Key')).not.toBeInTheDocument()
    expect(screen.queryByText('导入')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('主动会话自由输入')).not.toBeInTheDocument()
    expect(screen.queryByText('我在。你慢慢说。')).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('测试场景'), 'interview_tomorrow')

    expect(screen.getByLabelText('自由输入')).toHaveValue('明天面试，有点害怕。')
  })

  it('organizes the Memory Lab console into primary workspaces with a persistent inspector', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    expect(screen.getByRole('button', { name: '总览' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '运行日志' })).toHaveClass('active')
    expect(screen.getByRole('button', { name: '状态库' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '配置' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '目标与验收' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '本轮链路' })).toHaveClass('active')
    expect(screen.getByLabelText('Memory Lab 控制区')).toHaveTextContent('沙盒与操作')
    expect(screen.getByLabelText('Memory Lab 检查器')).toHaveTextContent('检查器')

    await user.click(screen.getByRole('button', { name: '状态库' }))
    expect(screen.getByRole('button', { name: '状态总览' })).toHaveClass('active')
    expect(screen.getByRole('heading', { name: '状态库总览' })).toBeInTheDocument()

    await openMemoryLabTab(user, '规划器与提示词')

    expect(screen.getByRole('button', { name: '配置' })).toHaveClass('active')
    expect(screen.getByRole('button', { name: '规划器与提示词' })).toHaveClass('active')
  })

  it('runs passive free chat through LocalBrain and shows truthful layer, AI, prompt, and timing trace', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await user.click(screen.getByRole('button', { name: '发送被动回复' }))

    expect((await screen.findAllByText('听起来你今天有点累。那我就不吵你，我们慢慢待一会儿。')).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: '真实链路日志' })).toBeInTheDocument()
    expect(screen.getAllByText('LocalBrain.receiveUserMessage').length).toBeGreaterThan(0)
    expect(screen.getAllByText('本轮结论').length).toBeGreaterThan(0)
    expect(screen.getByText('被动 Agentic Runtime')).toBeInTheDocument()
    const agenticTrace = screen.getByLabelText('Passive agentic trace')
    expect(within(agenticTrace).getByText('Input Gate')).toBeInTheDocument()
    expect(within(agenticTrace).getByText('Decision Center')).toBeInTheDocument()
    expect(within(agenticTrace).getByText('Tool Registry')).toBeInTheDocument()
    expect(within(agenticTrace).getByText('Context Builder')).toBeInTheDocument()
    expect(within(agenticTrace).getByText('Replyer')).toBeInTheDocument()
    expect(within(agenticTrace).getByText('Presentation TTS')).toBeInTheDocument()
    expect(within(agenticTrace).getByText('MemoryExtractor')).toBeInTheDocument()
    expect(screen.getByText('规划与工具链路日志')).toBeInTheDocument()
    const chainLog = screen.getByLabelText('Planner tool execution log')
    expect(within(chainLog).getByText('Message Ingested')).toBeInTheDocument()
    expect(within(chainLog).getByText('ActionDecisionCenter')).toBeInTheDocument()
    expect(within(chainLog).getByText('Tool reply')).toBeInTheDocument()
    expect(within(chainLog).getByText('Replyer generateReply')).toBeInTheDocument()
    expect(within(chainLog).getByText('Presentation TTS')).toBeInTheDocument()
    expect(within(chainLog).getByText('MemoryExtractor')).toBeInTheDocument()
    expect(within(chainLog).getAllByText('reply').length).toBeGreaterThan(0)
    expect(screen.getByText('行动决策中枢')).toBeInTheDocument()
    expect(screen.getAllByText('reply_text / reply').length).toBeGreaterThan(0)
    expect(screen.getByText('记忆审计')).toBeInTheDocument()
    expect(screen.getByText('本地选中并送入 AI 的记忆')).toBeInTheDocument()
    expect(screen.getByText('模型自报依据')).toBeInTheDocument()
    expect(screen.getByText('耗时细分')).toBeInTheDocument()
    expect(screen.getAllByText('角色传记').length).toBeGreaterThan(0)
    expect(screen.getAllByText('用户记忆').length).toBeGreaterThan(0)
    expect(screen.getAllByText('AI 调用').length).toBeGreaterThan(0)
    expect(screen.getAllByText('reply ok').length).toBeGreaterThan(0)
    expect(screen.getAllByText('memory_extraction ok').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/\d+ ms/).length).toBeGreaterThan(0)
    expect(screen.getAllByText('提示词日志').length).toBeGreaterThan(0)
    expect(screen.getAllByText('reply ok').length).toBeGreaterThan(0)
  })

  it('lets Memory Lab prebuild and trigger touch reactions as realtime input', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await openMemoryLabTab(user, '触摸互动')
    await user.click(screen.getByRole('button', { name: '预制触摸反应' }))

    expect(await screen.findByText('当前触摸反应包')).toBeInTheDocument()
    expect(screen.getAllByText(/热点数/).length).toBeGreaterThan(0)
    await user.click(screen.getAllByRole('button', { name: '轻点' })[0])

    expect(await screen.findByText('最近触摸结果')).toBeInTheDocument()
    expect(screen.getAllByText(/震动意图/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/接受互动|边界提醒|躲开/).length).toBeGreaterThan(0)
  })

  it('prioritizes local prompt memories, model-reported grounding, and detailed timing in the debug workbench', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await user.click(screen.getByRole('button', { name: '发送被动回复' }))

    const summary = await screen.findByLabelText('Run summary')
    expect(within(summary).getByText('本轮结论')).toBeInTheDocument()
    expect(within(summary).getByText('动作')).toBeInTheDocument()

    const memoryAudit = screen.getByLabelText('Memory audit')
    expect(within(memoryAudit).getByText('记忆审计')).toBeInTheDocument()
    expect(within(memoryAudit).getByText('本地选中并送入 AI 的记忆')).toBeInTheDocument()
    expect(within(memoryAudit).getByText(/调用 DeepSeek 前/)).toBeInTheDocument()
    expect(within(memoryAudit).getByText('上下文来源层')).toBeInTheDocument()
    expect(within(memoryAudit).getByText('user_profile')).toBeInTheDocument()
    expect(within(memoryAudit).getByText('用户画像')).toBeInTheDocument()
    expect(within(memoryAudit).getByText('user_schedule')).toBeInTheDocument()
    expect(within(memoryAudit).getByText('story_state')).toBeInTheDocument()
    expect(within(memoryAudit).getByText('environment')).toBeInTheDocument()
    expect(within(memoryAudit).getAllByText(/planner 屏蔽/).length).toBeGreaterThan(0)
    expect(within(memoryAudit).getAllByText(/规划器屏蔽原因/).length).toBeGreaterThan(0)
    expect(within(memoryAudit).getAllByText('mem_user_falling_behind').length).toBeGreaterThan(0)
    expect(within(memoryAudit).getAllByText(/用户记忆/).length).toBeGreaterThan(0)
    expect(within(memoryAudit).getAllByText(/角色传记/).length).toBeGreaterThan(0)
    expect(within(memoryAudit).getByText('模型自报依据')).toBeInTheDocument()
    expect(within(memoryAudit).getByText('模型自报使用的记忆/上下文')).toBeInTheDocument()
    expect(within(memoryAudit).getByText('用户记忆：mem_user_falling_behind')).toBeInTheDocument()
    expect(within(memoryAudit).getByText('角色传记：nagisa_013_repeating_third_year')).toBeInTheDocument()
    expect(within(memoryAudit).getByText(/用户表达落后感/)).toBeInTheDocument()
    expect(within(memoryAudit).getByText('confidence 0.82')).toBeInTheDocument()
    expect(within(memoryAudit).getByText('本轮新增用户记忆')).toBeInTheDocument()
    expect(within(memoryAudit).getAllByText('无').length).toBeGreaterThan(0)

    const timing = await screen.findByLabelText('Timing summary')
    expect(within(timing).getByText('总耗时')).toBeInTheDocument()
    expect(within(timing).getByText('耗时细分')).toBeInTheDocument()
    expect(within(timing).getByText(/嵌套耗时，不是相加项/)).toBeInTheDocument()
    expect(within(timing).getByText('本地开销估算')).toBeInTheDocument()
    expect(within(timing).getByText('LocalBrain.receiveUserMessage')).toBeInTheDocument()
    expect(within(timing).getByText('reply prompt wrapper')).toBeInTheDocument()
    expect(within(timing).getByText('reply provider request')).toBeInTheDocument()
    expect(within(timing).getByText('memory_extraction prompt wrapper')).toBeInTheDocument()
    expect(within(timing).getByText('memory_extraction provider request')).toBeInTheDocument()
  })

  it('generates voice presentations for replies and shows the TTS chain in the trace', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} testTTSAdapter={new ReadyTestTTSAdapter()} />)

    await user.click(screen.getByRole('button', { name: '发送被动回复' }))

    expect((await screen.findAllByText('听起来你今天有点累。那我就不吵你，我们慢慢待一会儿。')).length).toBeGreaterThan(0)
    const audio = screen.getByLabelText('语音播放')
    expect(audio.tagName.toLowerCase()).toBe('audio')
    expect(audio).toHaveAttribute('controls')
    expect(audio).toHaveAttribute('src', expect.stringContaining('blob:'))
    expect(screen.getByText('voice ready')).toBeInTheDocument()
    expect(screen.getByText('test-tts')).toBeInTheDocument()

    const voiceTrace = screen.getByLabelText('Voice calls')
    expect(within(voiceTrace).getByText('tts ok')).toBeInTheDocument()
    expect(within(voiceTrace).getByText('req_tts_ready')).toBeInTheDocument()
    expect(within(voiceTrace).getByText('TTS request text')).toBeInTheDocument()
    expect(within(voiceTrace).getByText('听起来你今天有点累。那我就不吵你了，我们慢慢待一会儿。')).toBeInTheDocument()

    const timing = screen.getByLabelText('Timing summary')
    expect(within(timing).getByText('tts provider request')).toBeInTheDocument()
  })

  it('shows canonical runtime snapshots with tool calls and state mutations in the logs tab', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} testTTSAdapter={new ReadyTestTTSAdapter()} />)

    await user.click(screen.getByRole('button', { name: '发送被动回复' }))
    await screen.findByText('voice ready')
    await openMemoryLabTab(user, '运行快照')

    expect(screen.getByRole('heading', { name: '运行快照' })).toBeInTheDocument()
    expect(screen.getAllByText('被动回复').length).toBeGreaterThan(0)
    expect(screen.getByText('工具调用')).toBeInTheDocument()
    expect(screen.getByText('状态写入')).toBeInTheDocument()
    expect(screen.getByText('被压制或失败文本')).toBeInTheDocument()
    expect(screen.getAllByText(/ContextBuilder/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/replyPresentation/).length).toBeGreaterThan(0)
  })

  it('shows a readable all-logs timeline with filters and selected details', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} testTTSAdapter={new ReadyTestTTSAdapter()} />)

    await user.click(screen.getByRole('button', { name: '发送被动回复' }))
    await screen.findByText('voice ready')
    await openMemoryLabTab(user, '全部日志')

    expect(screen.getByRole('heading', { name: '全部日志' })).toBeInTheDocument()
    const allLogs = screen.getByLabelText('All runtime logs')
    expect(within(allLogs).getByRole('button', { name: '全部' })).toHaveClass('active')
    expect(within(allLogs).getByRole('button', { name: 'AI' })).toBeInTheDocument()
    expect(within(allLogs).getByRole('button', { name: 'TTS' })).toBeInTheDocument()
    expect(within(allLogs).getByRole('button', { name: '状态写入' })).toBeInTheDocument()
    const timeline = within(allLogs).getByLabelText('All runtime log timeline')
    expect(within(timeline).getByText(/运行开始/)).toBeInTheDocument()
    expect(within(timeline).getByText(/AI · 回复器/)).toBeInTheDocument()
    expect(within(timeline).getByText(/TTS · 语音合成/)).toBeInTheDocument()
    expect(within(timeline).getAllByText(/状态写入 · 新增 消息/).length).toBeGreaterThan(0)

    await user.click(within(allLogs).getByRole('button', { name: 'AI' }))
    const aiTimeline = within(allLogs).getByLabelText('All runtime log timeline')
    expect(within(aiTimeline).getByText(/AI · 回复器/)).toBeInTheDocument()
    expect(within(aiTimeline).queryByText(/状态写入 · 新增 消息/)).not.toBeInTheDocument()

    const detail = screen.getByLabelText('All runtime log detail')
    expect(within(detail).getByText('当前条目')).toBeInTheDocument()
    expect(within(detail).getByText('所属运行')).toBeInTheDocument()
    expect(within(detail).getByText('展开完整运行快照')).toBeInTheDocument()
  })

  it('shows missing Memory Lab voice config without probing the old demo services', async () => {
    const user = userEvent.setup()
    const requestedUrls: string[] = []
    globalThis.fetch = vi.fn(async (request) => {
      requestedUrls.push(String(request))
      return new Response('unexpected request', { status: 500 })
    })

    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await user.click(screen.getByRole('button', { name: '发送被动回复' }))

    expect((await screen.findAllByText('听起来你今天有点累。那我就不吵你，我们慢慢待一会儿。')).length).toBeGreaterThan(0)
    expect(requestedUrls).toEqual([])
    expect(screen.queryByLabelText('语音播放')).not.toBeInTheDocument()
    expect(screen.getByText('voice skipped')).toBeInTheDocument()
    expect(screen.getByText(/TTS skipped: minimax-demo - Memory Lab MiniMax TTS config missing: API Key/)).toBeInTheDocument()
    expect(screen.getAllByText('minimax-demo').length).toBeGreaterThan(0)

    const voiceTrace = screen.getByLabelText('Voice calls')
    expect(within(voiceTrace).getByText('tts skipped')).toBeInTheDocument()
  })

  it('preloads a usable MiniMax system voice id in the voice config tab', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await openMemoryLabTab(user, '语音配置')

    expect(screen.getByLabelText('MiniMax Voice ID')).toHaveValue('female-shaonv')
    expect(screen.getByLabelText('MiniMax Voice Label')).toHaveValue('MiniMax 少女声')
    expect(screen.getByText('MiniMax TTS 未就绪')).toBeInTheDocument()
  })

  it('loads Memory Lab MiniMax voice config from runtime env when no local config exists', async () => {
    const user = userEvent.setup()
    render(
      <MemoryLab
        runtimeEnv={{
          VITE_MEMORY_LAB_MINIMAX_API_KEY: 'env-minimax-key',
          VITE_MEMORY_LAB_MINIMAX_VOICE_ID: 'env_voice',
          VITE_MEMORY_LAB_MINIMAX_VOICE_LABEL: 'Env Voice',
          VITE_MEMORY_LAB_MINIMAX_TTS_MODEL: 'speech-env',
          VITE_MEMORY_LAB_MINIMAX_BASE_URL: 'https://env.minimax.test',
        }}
        testAIClient={new MockAIClient()}
      />,
    )

    await openMemoryLabTab(user, '语音配置')

    expect(screen.getByText('MiniMax TTS 已配置')).toBeInTheDocument()
    expect(screen.getByText('已保存')).toBeInTheDocument()
    expect(screen.getByLabelText('MiniMax Voice ID')).toHaveValue('env_voice')
    expect(screen.getByLabelText('MiniMax Voice Label')).toHaveValue('Env Voice')
    expect(screen.getByLabelText('MiniMax TTS Model')).toHaveValue('speech-env')
    expect(screen.getByLabelText('MiniMax Base URL')).toHaveValue('https://env.minimax.test')
  })

  it('shows image and persona reference configuration without a built-in Ark key', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await openMemoryLabTab(user, '图片与人设图')

    expect(screen.getByRole('heading', { name: '图片与人设图' })).toBeInTheDocument()
    expect(screen.getByLabelText('Ark Image API Key')).toHaveAttribute('type', 'password')
    expect(screen.getByLabelText('Ark Image API Key')).toHaveValue('')
    expect(screen.getByLabelText('Ark Image Model')).toHaveValue('doubao-seedream-5-0-260128')
    expect(screen.getByLabelText('人设参考图 URL')).toHaveValue('/memory-lab/nakojo-persona.png')
    expect(screen.getByAltText('当前人设参考图')).toHaveAttribute('src', '/memory-lab/nakojo-persona.png')
  })

  it('queries MiniMax voice ids from the voice config tab without showing the API key', async () => {
    const user = userEvent.setup()
    globalThis.fetch = vi.fn(async (request, init) => {
      if (String(request) === `${memoryLabTTSApiPrefix}/voices`) {
        expect(String(init?.body)).toContain('"minimaxApiKey":"local-secret"')
        return new Response(
          JSON.stringify({
            voices: [
              { id: 'nakojo_clone_20260609_190851', label: 'nakojo_clone_20260609_190851', category: 'voice_cloning', createdTime: '2026-06-09' },
              { id: 'female-shaonv', label: '少女音色', category: 'system_voice', createdTime: '1970-01-01' },
            ],
            counts: { systemVoice: 303, voiceCloning: 5, voiceGeneration: 0, musicGeneration: 0 },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return new Response('unexpected request', { status: 500 })
    })

    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await openMemoryLabTab(user, '语音配置')
    await user.type(screen.getByLabelText('MiniMax API Key'), 'local-secret')
    await user.click(screen.getByRole('button', { name: '查询声音 ID' }))

    expect(await screen.findByText('查到 2 个 voice：克隆 5，生成 0，系统 303。')).toBeInTheDocument()
    expect(screen.getAllByText('nakojo_clone_20260609_190851').length).toBeGreaterThan(0)
    expect(screen.getByText('少女音色')).toBeInTheDocument()
    expect(screen.queryByText('local-secret')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /nakojo_clone_20260609_190851/ }))

    expect(screen.getByLabelText('MiniMax Voice ID')).toHaveValue('nakojo_clone_20260609_190851')
    expect(screen.getByLabelText('MiniMax Voice Label')).toHaveValue('nakojo_clone_20260609_190851')
  })

  it('uses the saved Memory Lab MiniMax voice config before demo probing', async () => {
    const user = userEvent.setup()
    const requestedUrls: string[] = []
    globalThis.fetch = vi.fn(async (request, init) => {
      requestedUrls.push(String(request))
      if (String(request) === `${memoryLabTTSApiPrefix}/reply`) {
        const body = String(init?.body)
        expect(body).toContain('"voiceId":"voice-lab"')
        expect(body).toContain('"voiceConfig"')
        expect(body).toContain('"minimaxApiKey":"local-secret"')
        return new Response(
          JSON.stringify({
            assistantText: '听起来你今天有点累。那我就不吵你，我们慢慢待一会儿。',
            spokenText: '(breath) 我们慢慢待一会儿。',
            style: ttsChatDemoStyles.find((style) => style.id === 'soft') ?? ttsChatDemoStyles[0],
            voice: { id: 'voice-lab', label: 'Lab voice' },
            audio: { mimeType: 'audio/mpeg', base64: 'AQIDBA==', durationMs: 612 },
            timings: { aiMs: 100, ttsMs: 200, totalMs: 300 },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return new Response('unexpected request', { status: 500 })
    })

    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await openMemoryLabTab(user, '语音配置')
    await user.type(screen.getByLabelText('MiniMax API Key'), 'local-secret')
    await user.clear(screen.getByLabelText('MiniMax Voice ID'))
    await user.type(screen.getByLabelText('MiniMax Voice ID'), 'voice-lab')
    await user.clear(screen.getByLabelText('MiniMax Voice Label'))
    await user.type(screen.getByLabelText('MiniMax Voice Label'), 'Lab voice')
    await user.click(screen.getByRole('button', { name: '保存语音配置' }))

    expect(screen.getByText('MiniMax TTS 已配置')).toBeInTheDocument()
    expect(screen.getByText('已保存')).toBeInTheDocument()
    expect(screen.queryByText('local-secret')).not.toBeInTheDocument()
    requestedUrls.length = 0

    await openMemoryLabTab(user, '对话与链路日志')
    await user.click(screen.getByRole('button', { name: '发送被动回复' }))

    expect((await screen.findAllByText('听起来你今天有点累。那我就不吵你，我们慢慢待一会儿。')).length).toBeGreaterThan(0)
    expect(requestedUrls).toEqual([`${memoryLabTTSApiPrefix}/reply`])
    const audio = screen.getByLabelText('语音播放')
    expect(audio.tagName.toLowerCase()).toBe('audio')
    expect(audio).toHaveAttribute('controls')
    expect(audio).toHaveAttribute('src', expect.stringContaining('blob:'))
    expect(screen.getByText('voice ready')).toBeInTheDocument()
    expect(screen.getAllByText('minimax-demo').length).toBeGreaterThan(0)
  })

  it('shows skipped voice state when TTS is not configured instead of pretending audio exists', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await user.click(screen.getByRole('button', { name: '发送被动回复' }))

    expect((await screen.findAllByText('听起来你今天有点累。那我就不吵你，我们慢慢待一会儿。')).length).toBeGreaterThan(0)
    expect(screen.queryByLabelText('语音播放')).not.toBeInTheDocument()
    expect(screen.getByText('voice skipped')).toBeInTheDocument()
    expect(screen.getByText(/TTS skipped: minimax-demo - Memory Lab MiniMax TTS config missing: API Key/)).toBeInTheDocument()
    expect(screen.queryByText(/__tts_chat_demo/)).not.toBeInTheDocument()
  })

  it('lets the lab operator control relationship values before running the real reply chain', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await openMemoryLabTab(user, '用户记忆与关系')
    await user.selectOptions(await screen.findByLabelText('关系阶段'), 'close')
    await user.clear(screen.getByLabelText('好感度'))
    await user.type(screen.getByLabelText('好感度'), '88')
    await user.clear(screen.getByLabelText('信任度'))
    await user.type(screen.getByLabelText('信任度'), '77')
    await user.clear(screen.getByLabelText('熟悉度'))
    await user.type(screen.getByLabelText('熟悉度'), '66')

    await openMemoryLabTab(user, '对话与链路日志')
    await user.click(screen.getByRole('button', { name: '发送被动回复' }))

    const memoryAudit = await screen.findByLabelText('Memory audit')
    expect(within(memoryAudit).getByText('关系层')).toBeInTheDocument()
    expect(within(memoryAudit).getByText('close')).toBeInTheDocument()
    expect(within(memoryAudit).getByText('affection 88, trust 77, familiarity 66')).toBeInTheDocument()
  })

  it('lets the lab operator edit local user memories used by the next reply chain', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await openMemoryLabTab(user, '用户记忆与关系')
    const summary = await screen.findByLabelText('记忆摘要 mem_user_falling_behind')
    await user.clear(summary)
    await user.type(summary, '用户看到同龄人进展时会焦虑，需要被提醒不用急着追赶。')
    await user.selectOptions(screen.getByLabelText('记忆类型 mem_user_falling_behind'), 'preference')
    await user.clear(screen.getByLabelText('记忆置信度 mem_user_falling_behind'))
    await user.type(screen.getByLabelText('记忆置信度 mem_user_falling_behind'), '0.91')

    await openMemoryLabTab(user, '对话与链路日志')
    await user.click(screen.getByRole('button', { name: '发送被动回复' }))

    const memoryAudit = await screen.findByLabelText('Memory audit')
    expect(within(memoryAudit).getAllByText('用户看到同龄人进展时会焦虑，需要被提醒不用急着追赶。').length).toBeGreaterThan(0)
    expect(within(memoryAudit).getByText('用户记忆：mem_user_falling_behind')).toBeInTheDocument()
  })

  it('shows the complete character card and biography library in its own tab', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await openMemoryLabTab(user, '人物卡与传记库')

    expect(screen.getByRole('heading', { name: '人物卡与传记库' })).toBeInTheDocument()
    expect(screen.getByText('古河渚')).toBeInTheDocument()
    expect(screen.getByText('完整编年体事件 24 条')).toBeInTheDocument()
    expect(screen.getByText('nagisa_000_birth')).toBeInTheDocument()
    expect(screen.getByText('nagisa_023_small_family_future')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '会议目标与差距' })).not.toBeInTheDocument()
  })

  it('shows sandbox data sources with provenance in a dedicated overview tab', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await openMemoryLabTab(user, '数据源总览')

    expect(screen.getByRole('heading', { name: '数据源总览' })).toBeInTheDocument()
    expect(screen.getByText('角色卡')).toBeInTheDocument()
    expect(screen.getAllByText('内置').length).toBeGreaterThan(0)
    expect(screen.getByText('角色传记')).toBeInTheDocument()
    expect(screen.getByText('用户画像/日程')).toBeInTheDocument()
    expect(screen.getAllByText('测试种子').length).toBeGreaterThan(0)
    expect(screen.getByText('她的日程')).toBeInTheDocument()
    expect(screen.getByText('环境信号')).toBeInTheDocument()
    expect(screen.getByText('语音')).toBeInTheDocument()
    expect(screen.getAllByText('语音配置').length).toBeGreaterThan(0)
  })

  it('runs day planning from the character schedule tab and displays generated her-day events', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await openMemoryLabTab(user, '角色日程')
    expect(screen.getByRole('heading', { name: '角色日程' })).toBeInTheDocument()
    await user.click(within(screen.getByLabelText('Character schedule')).getByRole('button', { name: '生成日程' }))

    expect((await screen.findAllByText(/mock_event_walk/)).length).toBeGreaterThan(0)
    expect(screen.getByLabelText('角色日程标题 mock_event_walk')).toHaveValue('傍晚散步')
    expect(screen.getAllByText(/AI 生成/).length).toBeGreaterThan(0)
  })

  it('shows live feedback while day planning is still running', async () => {
    const user = userEvent.setup()
    let resolvePlan!: (value: Awaited<ReturnType<MockAIClient['planHerDay']>>) => void
    class DelayedPlanningAIClient extends MockAIClient {
      async planHerDay() {
        return new Promise<Awaited<ReturnType<MockAIClient['planHerDay']>>>((resolve) => {
          resolvePlan = resolve
        })
      }
    }
    render(<MemoryLab runtimeEnv={{}} testAIClient={new DelayedPlanningAIClient()} />)

    await user.click(screen.getByRole('button', { name: '生成日程' }))

    expect(await screen.findAllByText('生成日程 / day_planning 运行中')).toHaveLength(1)
    expect(screen.getByText(/只读取已存环境\/信息圈/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '正在生成日程' })).toBeDisabled()

    await openMemoryLabTab(user, '全部日志')
    const allLogs = screen.getByLabelText('All runtime logs')
    expect((await within(allLogs).findAllByText('运行开始')).length).toBeGreaterThan(0)
    expect(within(allLogs).getAllByText(/角色日程规划/).length).toBeGreaterThan(0)
    expect(within(allLogs).getAllByText('运行中').length).toBeGreaterThan(0)
    expect(within(allLogs).queryAllByText(/LocalBrain\.planHerDay/).length).toBeGreaterThan(0)
    expect((await within(allLogs).findAllByText(/AI · 角色日程规划/)).length).toBeGreaterThan(0)

    resolvePlan(await new MockAIClient().planHerDay({ systemPrompt: '', messages: [] }))
    expect(await screen.findByRole('button', { name: '生成日程' })).toBeEnabled()
  })

  it('exposes information collection as a separate control before day planning', async () => {
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    expect(screen.getByRole('button', { name: '信息收集' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '生成日程' })).toBeInTheDocument()
  })
  it('shows generated character lore candidates and lets accepted lore enter the next prompt layer', async () => {
    const user = userEvent.setup()
    render(
      <MemoryLab
        runtimeEnv={{}}
        testAIClient={{
          ...new MockAIClient(),
          async generateReply(input) {
            const reply = await new MockAIClient().generateReply(input)
            return {
              ...reply,
              characterLoreCandidateHints: [
                {
                  summary: '她小时候错过过幼儿园的合唱练习，所以会记得迟到带来的局促感。',
                  relatedBiographyIds: ['nagisa_004_kindergarten_group_games'],
                  contextIds: ['nagisa_004_kindergarten_group_games'],
                  confidence: 0.68,
                },
              ],
            }
          },
        }}
      />,
    )

    await user.click(screen.getByRole('button', { name: '发送被动回复' }))
    await openMemoryLabTab(user, '角色经历回填')

    expect(screen.getByRole('heading', { name: '角色经历回填' })).toBeInTheDocument()
    expect(screen.getByText('她小时候错过过幼儿园的合唱练习，所以会记得迟到带来的局促感。')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /接受 lore_/ }))

    await openMemoryLabTab(user, '对话与链路日志')
    await user.click(screen.getByRole('button', { name: '发送被动回复' }))

    const memoryAudit = await screen.findByLabelText('Memory audit')
    expect(within(memoryAudit).getByText('character_lore')).toBeInTheDocument()
    expect(within(memoryAudit).getAllByText('角色补充经历').length).toBeGreaterThan(0)
  })

  it('shows environment signals and character information-circle data in their own tab', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await openMemoryLabTab(user, '环境与信息圈')

    expect(screen.getByRole('heading', { name: '环境与信息圈' })).toBeInTheDocument()
    expect(screen.getByText('明天小雨')).toBeInTheDocument()
    expect(screen.getByText(/学校公告/)).toBeInTheDocument()
    expect(screen.getByText(/小镇天气/)).toBeInTheDocument()
  })

  it('shows meeting goals, gaps, and the chat-loop implementation plan in its own tab', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await openMemoryLabTab(user, '会议目标与差距')

    expect(screen.getByRole('heading', { name: '会议目标与差距' })).toBeInTheDocument()
    expect(screen.getByText('主动消息闭环')).toBeInTheDocument()
    expect(screen.getByText('聊天闭环实现计划')).toBeInTheDocument()
    expect(screen.getByText('1. 把用户画像补成一等公民')).toBeInTheDocument()
    expect(screen.getByText('2. 把角色卡拆成稳定人格配置')).toBeInTheDocument()
    expect(screen.getByText('6. 性能和成本观测')).toBeInTheDocument()
    expect(screen.getByText(/先把被动回复、主动消息、记忆分层/)).toBeInTheDocument()
  })

  it('does not display LocalBrain fallback as a successful AI reply when the provider fails', async () => {
    const user = userEvent.setup()
    render(
      <MemoryLab
        runtimeEnv={{}}
        testAIClient={{
          ...new MockAIClient(),
          async generateReply() {
            throw Object.assign(new Error('provider failed for lab'), {
              code: 'network_error',
              requestId: 'req_lab_failed',
              requestUrl: '/__galpet_ai_proxy/https%3A%2F%2Fapi.deepseek.com/chat/completions',
              cause: new TypeError('Failed to fetch'),
            })
          },
        }}
      />,
    )

    await user.click(screen.getByRole('button', { name: '发送被动回复' }))

    expect((await screen.findAllByText(/provider failed for lab/)).length).toBeGreaterThan(0)
    expect(screen.queryByText('我这边连接有点不稳，刚刚没能把话完整接住。你先别急，我还在。')).not.toBeInTheDocument()
    expect(screen.getByText('模型没有成功返回 reply JSON，所以没有 grounding；请看下方 AI 调用错误。')).toBeInTheDocument()
    const aiCalls = screen.getByLabelText('AI calls')
    expect(within(aiCalls).getByText('reply error')).toBeInTheDocument()
    expect(within(aiCalls).getByText('network_error')).toBeInTheDocument()
    expect(within(aiCalls).getByText('/__galpet_ai_proxy/https%3A%2F%2Fapi.deepseek.com/chat/completions')).toBeInTheDocument()
    expect(within(aiCalls).getByText('TypeError: Failed to fetch')).toBeInTheDocument()
    expect(screen.getAllByText('req_lab_failed').length).toBeGreaterThan(0)
  })

  it('runs proactive tick and opens the generated candidate from the same sandbox', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await user.selectOptions(screen.getByLabelText('测试场景'), 'active_care')
    await user.click(screen.getByRole('button', { name: '主动轮询' }))

    expect((await screen.findAllByText('candidate_ready')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('proactive_teaser ok').length).toBeGreaterThan(0)
    const tickChainLog = screen.getByLabelText('Planner tool execution log')
    expect(within(tickChainLog).getByText('Proactive Tick Gate')).toBeInTheDocument()
    expect(within(tickChainLog).getByText('ActionDecisionCenter')).toBeInTheDocument()
    expect(within(tickChainLog).getByText('Tool show_proactive_teaser')).toBeInTheDocument()
    expect(within(tickChainLog).getByText('ProactiveEngine')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '打开候选' }))

    expect((await screen.findAllByText('我刚走到河边，风有点凉。忽然想把这一小段时间分给你。')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('proactive_session ok').length).toBeGreaterThan(0)
    const openChainLog = screen.getByLabelText('Planner tool execution log')
    expect(within(openChainLog).getByText('ActionDecisionCenter')).toBeInTheDocument()
    expect(within(openChainLog).getByText('Tool open_proactive_chat')).toBeInTheDocument()
    expect(within(openChainLog).getByText('Presentation TTS')).toBeInTheDocument()

    await user.type(screen.getByLabelText('主动会话自由输入'), '我也想听你继续说。')
    await user.click(screen.getByRole('button', { name: '继续主动会话' }))

    expect((await screen.findAllByText('那这句我收下了，感觉像你真的陪在旁边。')).length).toBeGreaterThan(0)
    const continueChainLog = screen.getByLabelText('Planner tool execution log')
    expect(within(continueChainLog).getByText('Message Ingested')).toBeInTheDocument()
    expect(within(continueChainLog).getByText('Replyer generateReply')).toBeInTheDocument()
    expect(within(continueChainLog).getByText('Presentation TTS')).toBeInTheDocument()
  })

  it('dismisses a proactive candidate and shows ignored outbox state', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await user.selectOptions(screen.getByLabelText('测试场景'), 'active_care')
    await user.click(screen.getByRole('button', { name: '主动轮询' }))
    expect((await screen.findAllByText('candidate_ready')).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: '忽略候选' }))

    const outbox = await screen.findByLabelText('Proactive outbox')
    expect(within(outbox).getAllByText(/ignored/).length).toBeGreaterThan(0)
    const chainLog = screen.getByLabelText('Planner tool execution log')
    expect(within(chainLog).getByText('Proactive Outbox Delivery')).toBeInTheDocument()
    expect(within(chainLog).getByText(/outbox ignored/)).toBeInTheDocument()
  })

  it('shows proactive candidate pool with sources, score factors, blocked reasons, and final decisions', async () => {
    const user = userEvent.setup()
    render(<MemoryLab runtimeEnv={{}} testAIClient={new MockAIClient()} />)

    await user.selectOptions(screen.getByLabelText('测试场景'), 'active_care')
    await user.click(screen.getByRole('button', { name: '主动轮询' }))
    expect((await screen.findAllByText('candidate_ready')).length).toBeGreaterThan(0)

    await openMemoryLabTab(user, '主动候选池')

    const pool = await screen.findByLabelText('Proactive candidate pool')
    expect(within(pool).getByText('主动候选池')).toBeInTheDocument()
    expect(within(pool).getByText('mock_event_walk')).toBeInTheDocument()
    expect(within(pool).getAllByText('her_day').length).toBeGreaterThan(0)
    expect(within(pool).getAllByText('可发送').length).toBeGreaterThan(0)
    expect(within(pool).getAllByText('联系欲望').length).toBeGreaterThan(0)
    expect(within(pool).getAllByText('打扰风险').length).toBeGreaterThan(0)
    expect(within(pool).getAllByText('关系加成').length).toBeGreaterThan(0)
    expect(within(pool).getAllByText('冷却惩罚').length).toBeGreaterThan(0)
    expect(within(pool).getAllByText('无屏蔽原因').length).toBeGreaterThan(0)
  })

  it('shows the real day-planning error and request id in tick debug panels', async () => {
    const user = userEvent.setup()
    render(
      <MemoryLab
        runtimeEnv={{}}
        testAIClient={{
          ...new MockAIClient(),
          async planHerDay() {
            throw Object.assign(new Error('planner provider details'), { requestId: 'req_day_plan_failed' })
          },
        }}
      />,
    )

    await user.selectOptions(screen.getByLabelText('测试场景'), 'active_care')
    await user.click(screen.getByRole('button', { name: '主动轮询' }))

    expect((await screen.findAllByText('ai_day_planning_failed')).length).toBeGreaterThan(0)
    const chainLog = screen.getByLabelText('Planner tool execution log')
    expect(within(chainLog).getByText('Proactive Tick Gate')).toBeInTheDocument()
    expect(within(chainLog).getByText('ActionDecisionCenter')).toBeInTheDocument()
    expect(within(chainLog).getByText('Tool no_action')).toBeInTheDocument()
    expect(within(chainLog).getByText('ProactiveEngine')).toBeInTheDocument()

    const aiCalls = screen.getByLabelText('AI calls')
    expect(within(aiCalls).getByText('day_planning error')).toBeInTheDocument()
    expect(within(aiCalls).getByText('planner provider details')).toBeInTheDocument()
    expect(within(aiCalls).getByText('req_day_plan_failed')).toBeInTheDocument()

    const promptLogs = screen.getByLabelText('Prompt logs')
    expect(within(promptLogs).getByText('提示词日志 · 角色日程规划 · 错误')).toBeInTheDocument()
    expect(within(promptLogs).getByText(/planner provider details/)).toBeInTheDocument()
    expect(within(promptLogs).getByText('请求 req_day_plan_failed')).toBeInTheDocument()
  })

  it('uses saved main app AI config when no test AI client is injected', async () => {
    const user = userEvent.setup()
    let capturedRequest: RequestInfo | URL | undefined
    let capturedInit: RequestInit | undefined
    saveLocalRuntimeConfig({
      ai: {
        provider: 'deepseek',
        apiKey: 'test-key',
        model: 'deepseek-v4-flash',
      },
      tts: {
        appId: '',
        token: '',
        voiceType: '',
      },
      proactive: {
        quietHours: { enabled: false, startHour: 22, endHour: 7 },
      },
    })
    globalThis.fetch = vi.fn(async (request, init) => {
      capturedRequest = request
      capturedInit = init
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  text: '那我们给明天准备一句很小的咒语吧。',
                  emotion: 'concerned',
                  voiceStyle: 'soft',
                  motionHint: 'soft_talk',
                  relationshipDeltaSuggestion: { affection: 1, trust: 1 },
                  memoryCandidateHints: [],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    })

    render(<MemoryLab runtimeEnv={{}} />)

    expect(screen.getByText('DeepSeek')).toBeInTheDocument()
    expect(screen.getByText('deepseek-v4-flash')).toBeInTheDocument()
    expect(screen.getByText('本地同源 proxy')).toBeInTheDocument()
    expect(screen.getByText('/__galpet_ai_proxy/https%3A%2F%2Fapi.deepseek.com')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '发送被动回复' }))

    expect((await screen.findAllByText('那我们给明天准备一句很小的咒语吧。')).length).toBeGreaterThan(0)
    expect(String(capturedRequest)).toBe('/__galpet_ai_proxy/https%3A%2F%2Fapi.deepseek.com/chat/completions')
    expect((capturedInit?.headers as Record<string, string>).Authorization).toBe('Bearer test-key')
    expect(capturedInit?.body).toContain('"model":"deepseek-v4-flash"')

    const aiCalls = screen.getByLabelText('AI calls')
    expect(within(aiCalls).getByText('reply ok')).toBeInTheDocument()
  })
})

class ReadyTestTTSAdapter implements TTSAdapter {
  async synthesize() {
    return {
      provider: 'test-tts',
      status: 'ready' as const,
      requestId: 'req_tts_ready',
      audioBytes: new Uint8Array([1, 2, 3, 4]),
      mimeType: 'audio/mpeg',
      durationMs: 456,
    }
  }
}

class CapturingReadyTTSAdapter implements TTSAdapter {
  lastInput?: Parameters<TTSAdapter['synthesize']>[0]

  async synthesize(input: Parameters<TTSAdapter['synthesize']>[0]) {
    this.lastInput = input
    return {
      provider: 'test-tts',
      status: 'ready' as const,
      requestId: 'req_tts_ready',
      audioBytes: new Uint8Array([1, 2, 3, 4]),
      mimeType: 'audio/mpeg',
      durationMs: 456,
    }
  }
}

class SegmentedVoiceAIClient extends MockAIClient {
  async generateReply() {
    return {
      text: '第一段，放在台词框里。第二段，不要挤成一大坨。',
      displaySegments: ['第一段，放在台词框里。', '第二段，不要挤成一大坨。'],
      voiceText: '语音只读这一句，和屏幕分段同义。',
      emotion: 'smile' as const,
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
      relationshipDeltaSuggestion: { affection: 1 },
      memoryCandidateHints: [],
      characterLoreCandidateHints: [],
      grounding: {
        usedContextIds: [],
        reason: '测试 displaySegments 与 voiceText 分轨。',
        confidence: 0.9,
      },
    }
  }
}
