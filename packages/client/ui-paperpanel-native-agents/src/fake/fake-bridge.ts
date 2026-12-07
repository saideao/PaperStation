/**
 * A browser-only stand-in for `window.paperpanelNativeAgents` (#UI-design:#29, until Otto's Host lands): each
 * provider plays one scripted turn — thinking, text, search/read/edit/run tools with a diff and streamed output, an
 * approval, a to-do list, usage — so the panel can be tested and photographed. Never imported by the client entry;
 * tests import it and the test copy gets it through `tools/fake-native.js` (built from this file).
 */
import type {
  NativeAgentBridge, NativeAgentConversation, NativeAgentHistoryEntry, NativeAgentConversationId, NativeAgentEvent,
  NativeAgentEventEnvelope,
  NativeAgentInteractionId, NativeAgentOperations, NativeAgentPermissionOption, NativeAgentProjectId, NativeAgentProvider,
  NativeAgentProviderStatus, NativeAgentReply, NativeAgentTurnId, NativeAgentConfigOption, NativeAgentWorkspaceConversation,
} from '../client/contract.ts'

type ProviderId = NativeAgentProvider
type NativeEvent = NativeAgentEvent
type PermissionOption = NativeAgentPermissionOption

/** Fake options. */
/** PaperStation (#UI-design:#33): one conversation already in the fake's list. */
export interface FakeSeed {
  readonly title: string
  readonly providerId: ProviderId
  /** The Project it is filed under, or null for 「未归入 Project」. */
  readonly workspaceId: string | null
  readonly minutesAgo?: number
  /** An old `cli:` main chat (a dsh Session) rather than a PaperStation conversation. */
  readonly legacySessionId?: string
}

export interface FakeOptions {
  /** Milliseconds between scripted steps (0: all at once, for tests). */
  stepMs?: number
  /** Provider list override. */
  providers?: NativeAgentProviderStatus[]
  /** Clock (tests). */
  now?: () => Date
  /** Language of the scripted history (default Chinese). */
  zh?: boolean
  /** A sign-in finishes after this many ms (absent: it waits until cancelled). */
  loginMs?: number
  /** The new chat's settings arrive after this many ms (absent: at once). */
  prepareMs?: number
  /** Reading the new chat's settings fails (the menus show 重试). */
  prepareFails?: boolean
  /** A setting takes this many ms to apply (absent: at once). */
  configMs?: number
  /** Creating a conversation takes this many ms (absent: at once). */
  createMs?: number
  /** PaperStation (#UI-design:#33): the Host's kind per Workspace id (unnamed ones are the default Workspace). */
  kinds?: Record<string, 'paper' | 'default' | 'project'>
  /** PaperStation: each Code Agent Project's folder by Workspace id. */
  projects?: Record<string, string>
  /** PaperStation: conversations already listed (a Project's Workspace id, or null for 「未归入 Project」), newest last. */
  seed?: readonly FakeSeed[]
}

/** The default provider list (Max v1.1 section 1). */
export const FAKE_PROVIDERS: NativeAgentProviderStatus[] = [
  { providerId: 'claude-code', name: 'Claude Code', version: '2.1.323', state: 'ready',
    authMethods: [{ id: 'claude-login', label: 'Claude', kind: 'terminal' }], capabilities: { historyList: true, historyLoad: true } },
  { providerId: 'codex', name: 'Codex', version: '0.166.0', state: 'authRequired',
    authMethods: [{ id: 'chatgpt', label: 'ChatGPT', kind: 'browser' }, { id: 'apikey', label: 'API key', kind: 'apiKey' }],
    capabilities: { historyList: true, historyLoad: true } },
  { providerId: 'codebuddy', name: 'CodeBuddy', state: 'notInstalled', authMethods: [], capabilities: {} },
]

interface FakeConversation {
  providerId: ProviderId
  record: NativeAgentConversation
  /** PaperStation (#UI-design:#33): the Project the Host files it under (null: none). */
  workspaceId: string | null
  events: NativeAgentEventEnvelope[]
  config?: NativeAgentConfigOption[]
  turnSeq: number
  /** The running script, if any. */
  run?: { turnId: string; steps: Step[]; timer?: ReturnType<typeof setTimeout>; waiting?: string | undefined } | undefined
}

type Step = { event: NativeEvent; waitFor?: string } | { pause: true }

const ALLOW_CLAUDE: PermissionOption[] = [
  { id: 'reject', label: 'Reject', kind: 'reject_once', scope: 'once', action: 'denyAndContinue' },
  { id: 'allow', label: 'Allow once', kind: 'allow_once', scope: 'once', action: 'allowOnce' },
  { id: 'allow_always', label: 'Allow for session', kind: 'allow_always', scope: 'session', action: 'allowAlways' },
]
const CODEBUDDY_APPROVALS: PermissionOption[] = [
  { id: 'reject', label: 'Reject', kind: 'reject_once', scope: 'once', action: 'denyAndStop' },
  { id: 'allow', label: 'Allow once', kind: 'allow_once', scope: 'once', action: 'allowOnce' },
]

const METHOD_OLD = 'We enrolled 8,412 patients between 2019 and 2023.\nof the 8,412 participants, 6.1\\% had\n'
const METHOD_NEW = 'We enrolled 8,437 patients between 2019 and 2023.\nof the 8,437 participants, 6.1\\% had\n'
const LATEX_OUT = [
  'Latexmk: applying rule \'pdflatex\'...\n',
  'This is pdfTeX, Version 3.141592653-2.6-1.40.26\n',
  '(./main.tex (./sections/method.tex [7] [8]\n',
  'Output written on main.pdf (18 pages, 412337 bytes).\n',
  'Latexmk: All targets (main.pdf) are up-to-date\n',
]

const HOUR = 3_600_000

/** Each agent's own settings as its native session reports them (Max v1.1 section 5). */
function fakeConfig(providerId: ProviderId, zh: boolean): NativeAgentConfigOption[] {
  const l = (cn: string, en: string): string => zh ? cn : en
  if (providerId === 'codex') {
    return [
      { key: 'model', category: 'model', label: l('模型', 'Model'), currentValue: 'gpt-6-luna', options: [
        { id: 'gpt-6-luna', label: 'GPT-6 Luna' }, { id: 'gpt-6-luna-mini', label: 'GPT-6 Luna mini' }] },
      { key: 'effort', category: 'thought_level', label: l('思考强度', 'Thinking'), currentValue: 'medium', options: [
        { id: 'low', label: l('低', 'Low') }, { id: 'medium', label: l('中', 'Med') }, { id: 'high', label: l('高', 'High') }] },
      { key: 'sandbox', category: 'sandbox', label: l('沙箱', 'Sandbox'), currentValue: 'workspace-write', options: [
        { id: 'read-only', label: l('只读', 'Read only'), description: l('只能看文件', 'Can only read files') },
        { id: 'workspace-write', label: l('工作区可写', 'Workspace write'), description: l('能改这个目录里的文件', 'Can edit files in this folder') },
        { id: 'danger-full-access', label: l('完全访问', 'Full access'), description: l('不限目录，可联网', 'Any folder, network on'), dangerous: true }] },
      { key: 'approvalPolicy', category: 'approval', label: l('审批', 'Approvals'), currentValue: 'on-request', options: [
        { id: 'untrusted', label: l('都先问', 'Ask for everything') },
        { id: 'on-request', label: l('按需询问', 'On request') },
        { id: 'never', label: l('从不询问', 'Never ask'), dangerous: true }] },
    ]
  }
  return [
    { key: 'model', category: 'model', label: l('模型', 'Model'), currentValue: 'opus', options: [
      { id: 'default', label: l('默认模型', 'Default model') }, { id: 'opus', label: 'Opus 5.5' }, { id: 'sonnet', label: 'Sonnet 5.5' },
      { id: 'haiku', label: 'Haiku 5.5' }] },
    { key: 'thought_level', category: 'thought_level', label: l('思考强度', 'Thinking'), currentValue: 'medium', options: [
      { id: 'low', label: l('低', 'Low') }, { id: 'medium', label: l('中', 'Med') }, { id: 'high', label: l('高', 'High') }] },
    { key: 'mode', category: 'mode', label: l('模式', 'Mode'), currentValue: 'default', options: [
      { id: 'default', label: l('默认', 'Default'), description: l('改文件、跑命令前都问你', 'Asks before edits and commands') },
      { id: 'acceptEdits', label: l('自动接受编辑', 'Accept edits'), description: l('改文件不问，跑命令还问', 'Edits without asking; still asks for commands') },
      { id: 'auto', label: 'Auto', description: 'Claude decides which actions need your OK' },
      { id: 'plan', label: l('计划', 'Plan'), description: l('只看不改，先给你计划', 'Reads only and proposes a plan') },
      { id: 'bypassPermissions', label: l('跳过确认', 'Bypass permissions'), description: l('什么都不问，直接执行', 'Never asks; runs everything'), dangerous: true }] },
  ]
}

const FAKE_COMMANDS = [
  { name: 'compact', description: 'Clear conversation history but keep a summary in context' },
  { name: 'review', description: 'Review the current changes' },
  { name: 'init', description: 'Initialize a CLAUDE.md file with codebase documentation' },
  { name: 'cost', description: 'Show the total cost and duration of the current session' },
]

/** Each agent's sessions in the fake project (Max v1.1 section 6); CodeBuddy offers no list. */
function fakeHistory(providerId: ProviderId, now: number, zh: boolean): { entries: NativeAgentHistoryEntry[]; available: boolean } {
  if (providerId === 'codebuddy') return { entries: [], available: false }
  const cwd = '/example/workspace/heat-cluster'
  const entries: NativeAgentHistoryEntry[] = [
    { id: 'h1', title: zh ? '帮我把图 3 的配色换成色盲友好的' : 'Make Figure 3 colour-blind friendly', cwd, origin: 'terminal', updatedAt: now - 2 * HOUR, messageCount: 38, externalBusy: true },
    { id: 'h2', title: zh ? '统一样本量并编译' : 'Unify sample size and compile', cwd, origin: 'paperstation', updatedAt: now - 26 * HOUR, messageCount: 21 },
    { id: 'h3', title: zh ? 'refs.bib 去重' : 'Deduplicate refs.bib', cwd, origin: 'terminal', updatedAt: now - 4 * 24 * HOUR, messageCount: 9 },
  ]
  for (let index = 4; index <= 12; index += 1) {
    entries.push({ id: `h${index}`, title: zh ? `第 ${index} 个旧会话` : `Older session ${index}`, cwd, origin: index % 2 === 0 ? 'terminal' : 'paperstation', updatedAt: now - index * 24 * HOUR, messageCount: index * 3 })
  }
  return { entries, available: true }
}

/** 「fixture: question」: two questions (Max v1.1 section 4). */
function questionScript(zh: boolean): Step[] {
  return [
    { event: { type: 'turn.state', phase: 'running' } },
    { event: { type: 'message.delta', messageId: 'q0', blockId: 'b0', role: 'assistant', text: zh ? '动手前先确认两件事。' : 'Two things before I start.' } },
    { event: { type: 'turn.state', phase: 'awaitingInput' } },
    { event: { type: 'input.requested', requestId: 'q1' as NativeAgentInteractionId, message: zh ? '缺失值说明' : 'Missing-data note', fields: [
      { id: 'where', type: 'single', label: zh ? '缺失值的说明放在哪里？' : 'Where should the missing-data note go?', required: true, allowOther: true, options: [
        { id: 's32', label: zh ? '3.2 节末尾' : 'End of §3.2', description: zh ? '紧跟样本量，审稿人最先看到' : 'Right after the sample size, where reviewers look first' },
        { id: 'appB', label: zh ? '附录 B' : 'Appendix B', description: zh ? '正文只留一句，细节放附录' : 'One line in the text, details in the appendix' },
      ] },
      { id: 'tables', type: 'multi', label: zh ? '哪些表要一起核对？' : 'Which tables should I check too?', options: [
        { id: 't1', label: zh ? '表 1 基线特征' : 'Table 1, baseline' },
        { id: 't2', label: zh ? '表 2 主要结果' : 'Table 2, main results' },
        { id: 't3', label: zh ? '补充表 S1' : 'Supplementary Table S1' },
      ] },
    ] }, waitFor: 'q1' },
    { event: { type: 'turn.state', phase: 'running' } },
    { event: { type: 'message.delta', messageId: 'q2', blockId: 'b0', role: 'assistant', text: zh ? '好，按你选的来。' : 'Got it, going with your choices.' } },
    { event: { type: 'turn.ended', reason: 'completed', durationMs: 6_000 } },
  ]
}

/** 「fixture: plan」: Claude's plan-mode exit (Max v1.1 4b) with its own three choices. */
function planScript(zh: boolean): Step[] {
  const plan = zh
    ? '### 统一样本量并补缺失值说明\n\n1. 把摘要和 3.2 节的 8,412 改为 8,437\n2. 3.2 节末尾补一句缺失值处理\n3. 编译并核对表 2 合计'
    : '### Unify sample size and add a missing-data note\n\n1. Change 8,412 to 8,437 in the abstract and §3.2\n2. Add one sentence on missing data at the end of §3.2\n3. Build and check Table 2 totals'
  return [
    { event: { type: 'turn.state', phase: 'running' } },
    { event: { type: 'tool.upsert', toolId: 'plan', kind: 'think', title: 'ExitPlanMode', status: 'pending' } },
    { event: { type: 'turn.state', phase: 'awaitingPermission' } },
    { event: { type: 'permission.requested', requestId: 'pl1' as NativeAgentInteractionId, toolId: 'plan', title: 'ExitPlanMode', planText: plan, options: [
      // As the bundled Claude ACP 0.109.1 offers them (Otto 9e9cf987), in its order.
      { id: 'exit-plan-default', label: 'Approve edits manually', kind: 'allow_once', scope: 'once', planAction: 'startAsk' },
      { id: 'exit-plan-auto', label: 'Use auto mode', kind: 'allow_always', scope: 'session', planAction: 'startAutoMode' },
      { id: 'reject', label: 'Keep planning', kind: 'reject_once', scope: 'once', planAction: 'keepPlanning' },
    ] }, waitFor: 'pl1' },
    { event: { type: 'turn.ended', reason: 'completed', durationMs: 3_000 } },
  ]
}

/** The scripted reply to one prompt. */
function script(providerId: ProviderId, zh: boolean): Step[] {
  const say = (id: string, text: string): NativeEvent => ({ type: 'message.delta', messageId: id, blockId: 'b0', role: 'assistant', text })
  const think = (text: string): NativeEvent => ({ type: 'message.delta', messageId: 'th1', blockId: 'b0', role: 'thought', text })
  const options = providerId === 'codebuddy' ? CODEBUDDY_APPROVALS : ALLOW_CLAUDE
  return [
    { event: { type: 'turn.state', phase: 'running' } },
    { event: think(zh ? '样本量在摘要和方法里都出现过，' : 'The sample size appears in the abstract and the methods; ') },
    { event: think(zh ? '先全局搜一下 8,412。' : 'search for 8,412 first.') },
    { event: { type: 'message.final', messageId: 'th1', blockId: 'b0', role: 'thought', durationMs: 8_000, text: zh ? '样本量在摘要和方法里都出现过，先全局搜一下 8,412。' : 'The sample size appears in the abstract and the methods; search for 8,412 first.' } },
    { event: say('m1', zh ? '先找出所有写样本量的' : 'First, let me find every place ') },
    { event: say('m1', zh ? '地方。' : 'the sample size appears.') },
    { event: { type: 'plan.changed', planId: 'p1', entries: [
      { id: 'e1', text: zh ? '找出所有写样本量的地方' : 'Find every mention of the sample size', status: 'inProgress' },
      { id: 'e2', text: zh ? '改 method.tex 和 abstract.tex' : 'Edit method.tex and abstract.tex', status: 'pending' },
      { id: 'e3', text: zh ? '编译 PDF' : 'Build the PDF', status: 'pending' },
      { id: 'e4', text: zh ? '核对表 2 的合计' : 'Check the totals in Table 2', status: 'pending' },
    ] } },
    { event: { type: 'tool.upsert', toolId: 't1', kind: 'search', title: '"8,412"', status: 'inProgress' } },
    { event: { type: 'tool.upsert', toolId: 't1', status: 'completed', content: [{ type: 'text', text: 'sections/method.tex:42\nsections/method.tex:45\nabstract.tex:3' }] } },
    { event: { type: 'tool.upsert', toolId: 't2', kind: 'read', title: 'sections/method.tex', status: 'completed', locations: [{ path: 'sections/method.tex' }] } },
    { event: { type: 'tool.upsert', toolId: 't3', kind: 'edit', title: 'sections/method.tex', status: 'completed', locations: [{ path: 'sections/method.tex', line: 42 }],
      content: [{ type: 'diff', path: 'sections/method.tex', oldText: METHOD_OLD, newText: METHOD_NEW }] } },
    { event: { type: 'tool.upsert', toolId: 't4', kind: 'edit', title: 'abstract.tex', status: 'pending', locations: [{ path: 'abstract.tex', line: 3 }],
      content: [{ type: 'diff', path: 'abstract.tex', oldText: 'In a cohort of 8,412 patients,\n', newText: 'In a cohort of 8,437 patients,\n' }] } },
    { event: { type: 'turn.state', phase: 'awaitingPermission' } },
    { event: { type: 'permission.requested', requestId: 'r1' as NativeAgentInteractionId, toolId: 't4', title: 'abstract.tex',
      description: zh ? '把摘要里的样本量改成 8,437' : 'Change the sample size in the abstract to 8,437', options }, waitFor: 'r1' },
    { event: { type: 'turn.state', phase: 'running' } },
    { event: { type: 'plan.changed', planId: 'p1', entries: [
      { id: 'e1', text: zh ? '找出所有写样本量的地方' : 'Find every mention of the sample size', status: 'completed' },
      { id: 'e2', text: zh ? '改 method.tex 和 abstract.tex' : 'Edit method.tex and abstract.tex', status: 'completed' },
      { id: 'e3', text: zh ? '编译 PDF' : 'Build the PDF', status: 'inProgress' },
      { id: 'e4', text: zh ? '核对表 2 的合计' : 'Check the totals in Table 2', status: 'pending' },
    ] } },
    { event: { type: 'tool.upsert', toolId: 't5', kind: 'execute', title: 'latexmk -pdf main.tex', command: 'latexmk -pdf main.tex', status: 'inProgress' } },
    ...LATEX_OUT.map((text, index): Step => ({ event: { type: 'tool.outputDelta', toolId: 't5', stream: 'stdout', offset: LATEX_OUT.slice(0, index).join('').length, text } })),
    { event: { type: 'tool.upsert', toolId: 't5', status: 'completed', exitCode: 0, durationMs: 14_000 } },
    { event: { type: 'plan.changed', planId: 'p1', entries: [
      { id: 'e1', text: zh ? '找出所有写样本量的地方' : 'Find every mention of the sample size', status: 'completed' },
      { id: 'e2', text: zh ? '改 method.tex 和 abstract.tex' : 'Edit method.tex and abstract.tex', status: 'completed' },
      { id: 'e3', text: zh ? '编译 PDF' : 'Build the PDF', status: 'completed' },
      { id: 'e4', text: zh ? '核对表 2 的合计' : 'Check the totals in Table 2', status: 'inProgress' },
    ] } },
    { event: say('m2', zh ? '改好了：摘要和 3.2 节现在都是 8,437，PDF 编译通过（18 页）。' : 'Done: the abstract and §3.2 both say 8,437 now, and the PDF builds (18 pages).') },
    { event: { type: 'usage.updated', scope: 'turn', input: 41_000, output: 2_300, durationMs: 48_000 } },
    { event: { type: 'usage.updated', scope: 'context', used: 124_000, limit: 200_000 } },
    { event: { type: 'turn.ended', reason: 'completed', durationMs: 48_000 } },
  ]
}

/**
 * Make a fake bridge.
 * @param options - timing and providers.
 * @returns the bridge plus a test hook to see its conversations.
 */
export function createFakeBridge(options: FakeOptions = {}): NativeAgentBridge & { conversations: Map<string, FakeConversation> } {
  const stepMs = options.stepMs ?? 450
  const now = options.now ?? (() => new Date())
  // Mutable copies: sign-in and keys change them.
  const providers: NativeAgentProviderStatus[] = (options.providers ?? FAKE_PROVIDERS).map(status => ({ ...status }))
  const setStatus = (providerId: ProviderId, change: Partial<NativeAgentProviderStatus>): void => {
    const index = providers.findIndex(status => status.providerId === providerId)
    const status = providers[index]
    if (status !== undefined) providers[index] = { ...status, ...change }
  }
  const logins = new Map<string, { providerId: ProviderId; timer?: ReturnType<typeof setTimeout> }>()
  const conversations = new Map<string, FakeConversation>()
  let ids = 0

  const push = (conversationId: string, conversation: FakeConversation, turnId: string | undefined, event: NativeEvent): void => {
    conversation.events.push({
      schemaVersion: 1, conversationId: conversationId as NativeAgentConversationId, seq: conversation.events.length + 1,
      at: now().getTime(), ...(turnId === undefined ? {} : { turnId: turnId as NativeAgentTurnId }), event,
    })
  }

  const advance = (conversationId: string): void => {
    const conversation = conversations.get(conversationId)
    const run = conversation?.run
    if (conversation === undefined || run === undefined || run.waiting !== undefined) return
    const step = run.steps.shift()
    if (step === undefined) { conversation.run = undefined; return }
    if (!('pause' in step)) {
      push(conversationId, conversation, run.turnId, step.event)
      if (step.waitFor !== undefined) { run.waiting = step.waitFor; return }
    }
    schedule(conversationId)
  }
  const schedule = (conversationId: string): void => {
    const run = conversations.get(conversationId)?.run
    if (run === undefined) return
    if (stepMs === 0) { advance(conversationId); return }
    run.timer = setTimeout(() => { advance(conversationId) }, stepMs)
  }

  const ok = <T>(value: T): NativeAgentReply<T> => ({ ok: true, value })
  const fail = <T>(code: 'BUSY' | 'SESSION_UNAVAILABLE' | 'UNSUPPORTED' | 'INVALID_REQUEST'): NativeAgentReply<T> =>
    ({ ok: false, error: { code, messageKey: code, retryable: false } })
  const project = { id: 'heat-cluster' as NativeAgentProjectId, cwd: '/example/workspace/heat-cluster' }
  // PaperStation (#UI-design:#33): conversations already in the list, filed under their Projects or nowhere.
  const legacyRows: NativeAgentWorkspaceConversation[] = []
  for (const seeded of options.seed ?? []) {
    if (seeded.legacySessionId !== undefined) {
      legacyRows.push({
        kind: 'legacy', workspaceId: seeded.workspaceId, sessionId: seeded.legacySessionId, providerId: seeded.providerId,
        title: seeded.title, updatedAt: now().getTime() - (seeded.minutesAgo ?? 0) * 60_000,
      })
      continue
    }
    ids += 1
    const conversationId = `fake-${ids}` as NativeAgentConversationId
    const workspaceId = seeded.workspaceId
    const record: NativeAgentConversation = {
      conversationId, providerId: seeded.providerId, authMode: 'native', title: seeded.title,
      updatedAt: now().getTime() - (seeded.minutesAgo ?? 0) * 60_000,
      project: workspaceId === null
        ? project
        : { id: `fake:${workspaceId}` as NativeAgentProjectId, cwd: options.projects?.[workspaceId] ?? `/example/workspace/${workspaceId}` },
      capabilities: providers.find(candidate => candidate.providerId === seeded.providerId)?.capabilities ?? {},
    }
    conversations.set(conversationId, { providerId: seeded.providerId, record, workspaceId, events: [], turnSeq: 1 })
  }

  const archivedRows = new Set<string>()
  const rowKey = (row: NativeAgentWorkspaceConversation) =>
    row.kind === 'native' ? row.conversation.conversationId : `legacy:${row.sessionId}`
  const listedRows = (): NativeAgentWorkspaceConversation[] => [
    ...[...conversations.values()].reverse().filter(item => item.turnSeq > 0)
      .map(item => ({ kind: 'native' as const, workspaceId: item.workspaceId, conversation: item.record })),
    ...legacyRows,
  ]
  const listFiltered: (args: NativeAgentOperations['conversations.listByWorkspace']['args']) => NativeAgentWorkspaceConversation[] =
    ({ workspaceId, archive = 'active' }) => listedRows().filter(row =>
      (workspaceId === undefined || row.workspaceId === workspaceId) && (archive === 'all' || archivedRows.has(rowKey(row)) === (archive === 'archived')))
  type Handlers = { [K in keyof NativeAgentOperations]?: (args: NativeAgentOperations[K]['args']) => NativeAgentReply<NativeAgentOperations[K]['value']> }
  const handlers: Handlers = {
    'providers.probe': ({ providerId }) => {
      const status = providers.find(candidate => candidate.providerId === providerId)
      return status === undefined ? fail('UNSUPPORTED') : ok(status)
    },
    'projects.pick': () => ok(project),
    // A Project's folder: the fake's `projects` option names it, else a made-up one.
    'projects.open': ({ workspaceId }) => ok({
      id: `fake:${workspaceId}` as NativeAgentProjectId, cwd: options.projects?.[workspaceId] ?? `/example/workspace/${workspaceId}`, workspaceId,
    }),
    // The Code Agent tree: conversations with a message, newest first, then the old `cli:` chats; filtered when asked.
    'conversations.listByWorkspace': args => ok(listFiltered(args)),
    'conversations.search': ({ query, archive = 'all', workspaceId }) => ok(listFiltered({ archive, ...(workspaceId === undefined ? {} : { workspaceId }) })
      .flatMap((row) => {
        const record = row.kind === 'native' ? row.conversation : row
        const excerpt = record.title
        const key = query.trim().toLowerCase()
        const start = excerpt.toLowerCase().indexOf(key)
        if (key === '' || start < 0) return []
        return [{ row, match: 'title' as const, excerpt, ranges: [[start, start + key.length] as const],
          archived: archivedRows.has(rowKey(row)), updatedAt: record.updatedAt }]
      }).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 20)),
    'conversations.setArchived': (ref) => {
      const key = ref.kind === 'native' ? ref.conversationId : `legacy:${ref.sessionId}`
      if (!listedRows().some(row => rowKey(row) === key)) return fail('SESSION_UNAVAILABLE')
      if (ref.archived) archivedRows.add(key)
      else archivedRows.delete(key)
      return ok(null)
    },
    // The fake's `kinds` option classifies; a Workspace it does not name is the default one.
    'workspaces.classify': ({ workspaceIds }) => ok(workspaceIds.map(workspaceId => ({
      workspaceId, kind: options.kinds?.[workspaceId] ?? 'default' as const,
    }))),
    // Sign-in as Otto's signed-out fixture plays it: checking while it waits, then ready — or back to signed out.
    'providers.beginLogin': ({ providerId }) => {
      ids += 1
      const loginId = `login-${ids}`
      setStatus(providerId, { state: 'checking' })
      const login: { providerId: ProviderId; timer?: ReturnType<typeof setTimeout> } = { providerId }
      if (options.loginMs !== undefined) {
        login.timer = setTimeout(() => { logins.delete(loginId); setStatus(providerId, { state: 'ready' }) }, options.loginMs)
      }
      logins.set(loginId, login)
      return ok({ loginId })
    },
    'providers.cancelLogin': ({ providerId, loginId }) => {
      const login = logins.get(loginId)
      if (login?.timer !== undefined) clearTimeout(login.timer)
      logins.delete(loginId)
      setStatus(providerId, { state: 'authRequired' })
      return ok(null)
    },
    'providers.setApiKey': ({ providerId, key }) => {
      if (key.trim() === '') return ok({ configured: false })
      setStatus(providerId, { apiKeyConfigured: true })
      return ok({ configured: true })
    },
    'conversations.create': ({ providerId, projectId }) => {
      ids += 1
      const conversationId = `fake-${ids}` as NativeAgentConversationId
      // A Project's folder (projects.open) files the conversation under it; the picked folder files it nowhere.
      const workspaceId = projectId?.startsWith('fake:') === true ? projectId.slice('fake:'.length) : null
      const record: NativeAgentConversation = {
        conversationId, providerId, authMode: 'native', title: '', updatedAt: now().getTime(),
        project: workspaceId === null
          ? project
          : { id: `fake:${workspaceId}` as NativeAgentProjectId, cwd: options.projects?.[workspaceId] ?? `/example/workspace/${workspaceId}` },
        capabilities: providers.find(candidate => candidate.providerId === providerId)?.capabilities ?? {},
      }
      const conversation: FakeConversation = { providerId, record, workspaceId, events: [], turnSeq: 0 }
      conversations.set(conversationId, conversation)
      const zh = options.zh ?? true
      conversation.config = fakeConfig(providerId, zh)
      push(conversationId, conversation, undefined, { type: 'config.changed', options: conversation.config })
      if (providerId !== 'codex') push(conversationId, conversation, undefined, { type: 'commands.changed', commands: FAKE_COMMANDS })
      return ok(record)
    },
    // An unsent new chat is dropped; one with a message stays (Otto 16cbc843).
    'conversations.discard': ({ conversationId }) => {
      const conversation = conversations.get(conversationId)
      if (conversation !== undefined && conversation.turnSeq === 0) conversations.delete(conversationId)
      return ok(null)
    },
    // The new chat's settings before its first message (Otto e94afa5fdb).
    'draftConfig.warm': () => ok(null),
    'draftConfig.catalog': () => ok(null),
    'prepareConfig': ({ conversationId }) => {
      const conversation = conversations.get(conversationId)
      if (conversation?.config === undefined || options.prepareFails === true) return fail('SESSION_UNAVAILABLE')
      return ok(conversation.config)
    },
    'setConfig': ({ conversationId, key, value }) => {
      const conversation = conversations.get(conversationId)
      if (conversation?.config === undefined) return fail('SESSION_UNAVAILABLE')
      // Codex applies sandbox and approval on the next turn (Otto design 2): pending until then.
      const nextTurn = conversation.providerId === 'codex' && (key === 'sandbox' || key === 'approvalPolicy')
      conversation.config = conversation.config.map(option => option.key !== key ? option
        : nextTurn ? { ...option, pendingValue: value } : { ...option, currentValue: value })
      push(conversationId, conversation, undefined, { type: 'config.changed', options: conversation.config })
      return ok(null)
    },
    // Newest first; the later-made one first when two share a millisecond.
    // Only conversations with a message (a new chat's settings alone do not list it — Otto 18f236fc).
    'conversations.list': () => ok([...conversations.values()].reverse().filter(item => item.turnSeq > 0).map(item => item.record)
      .sort((a, b) => b.updatedAt - a.updatedAt)),
    'history.preview': ({ providerId }) => {
      const { entries } = fakeHistory(providerId, now().getTime(), options.zh ?? true)
      return ok({ hasTerminal: entries.some(entry => entry.origin === 'terminal') })
    },
    'history.list': ({ providerId, cursor }) => {
      const { entries, available } = fakeHistory(providerId, now().getTime(), options.zh ?? true)
      const start = cursor === undefined ? 0 : Number(cursor)
      const page = entries.slice(start, start + 5)
      return ok({ entries: page, nextCursor: start + 5 < entries.length ? String(start + 5) : null, available })
    },
    'openHistory': ({ providerId, historyId }) => {
      const entry = fakeHistory(providerId, now().getTime(), options.zh ?? true).entries.find(candidate => candidate.id === historyId)
      if (entry === undefined) return fail('SESSION_UNAVAILABLE')
      ids += 1
      const conversationId = `fake-${ids}` as NativeAgentConversationId
      const record: NativeAgentConversation = {
        conversationId, project, providerId, authMode: 'native', title: entry.title, updatedAt: entry.updatedAt,
        capabilities: providers.find(candidate => candidate.providerId === providerId)?.capabilities ?? {},
      }
      const conversation: FakeConversation = { providerId, record, workspaceId: null, events: [], turnSeq: 1 }
      conversations.set(conversationId, conversation)
      // The native replay: one earlier turn, marked as replayed.
      push(conversationId, conversation, 'turn-0', { type: 'turn.started', messageId: 'r0', source: 'replay' })
      push(conversationId, conversation, 'turn-0', { type: 'message.final', messageId: 'r0', blockId: 'b0', role: 'user', text: entry.title })
      push(conversationId, conversation, 'turn-0', { type: 'message.final', messageId: 'r1', blockId: 'b0', role: 'assistant',
        text: options.zh ?? true ? '图 3 换成了 viridis 配色，图例也改成了在灰度下能分清的线型。' : 'Figure 3 now uses viridis, and the legend line styles stay distinct in greyscale.' })
      push(conversationId, conversation, 'turn-0', { type: 'turn.ended', reason: 'completed' })
      return ok(record)
    },
    // An old `cli:` main chat resumes as Claude Code; a Session id containing "missing" has lost its native session.
    'continueLegacy': ({ sessionId }) => {
      if (sessionId.includes('missing')) return fail('SESSION_UNAVAILABLE')
      ids += 1
      const conversationId = `fake-${ids}` as NativeAgentConversationId
      const record: NativeAgentConversation = {
        conversationId, project, providerId: 'claude-code', authMode: 'native', title: options.zh ?? true ? '接着上次的对话' : 'Earlier chat',
        updatedAt: now().getTime(), capabilities: providers.find(candidate => candidate.providerId === 'claude-code')?.capabilities ?? {},
      }
      const conversation: FakeConversation = { providerId: 'claude-code', record, workspaceId: null, events: [], turnSeq: 1 }
      conversations.set(conversationId, conversation)
      push(conversationId, conversation, 'turn-0', { type: 'turn.started', messageId: 'l0', source: 'replay' })
      push(conversationId, conversation, 'turn-0', { type: 'message.final', messageId: 'l0', blockId: 'b0', role: 'user', text: record.title })
      push(conversationId, conversation, 'turn-0', { type: 'turn.ended', reason: 'completed' })
      return ok(record)
    },
    'readEvents': ({ conversationId, afterSeq, limit }) => {
      const conversation = conversations.get(conversationId)
      if (conversation === undefined) return fail('SESSION_UNAVAILABLE')
      // As the Host (ipc.ts): at most 128 per read, 32 when not asked.
      if (limit !== undefined && limit > 128) return fail('INVALID_REQUEST')
      const events = conversation.events.filter(event => event.seq > afterSeq).slice(0, limit ?? 32)
      const last = events.at(-1)?.seq ?? afterSeq
      return ok({ events, watermark: conversation.events.length, nextCursor: last < conversation.events.length ? last : null })
    },
    'prompt': ({ conversationId, text }) => {
      const conversation = conversations.get(conversationId)
      if (conversation === undefined) return fail('SESSION_UNAVAILABLE')
      if (conversation.run !== undefined) return fail('BUSY')
      if (conversation.config?.some(option => option.pendingValue !== undefined) === true) {
        conversation.config = conversation.config.map(({ pendingValue, ...option }) =>
          pendingValue === undefined ? option : { ...option, currentValue: pendingValue })
        push(conversationId, conversation, undefined, { type: 'config.changed', options: conversation.config })
      }
      conversation.turnSeq += 1
      conversation.record = { ...conversation.record, title: conversation.record.title === '' ? text : conversation.record.title, updatedAt: now().getTime() }
      const turnId = `turn-${conversation.turnSeq}`
      push(conversationId, conversation, turnId, { type: 'turn.started', messageId: `u${conversation.turnSeq}`, source: 'local' })
      push(conversationId, conversation, turnId, { type: 'message.final', messageId: `u${conversation.turnSeq}`, blockId: 'b0', role: 'user', text })
      const zh = /[一-鿿]/u.test(text) || (options.zh ?? true)
      conversation.run = {
        turnId,
        steps: text.includes('fixture: question') ? questionScript(zh) : text.includes('fixture: plan') ? planScript(zh)
          : script(conversation.providerId, /[一-鿿]/u.test(text)),
      }
      schedule(conversationId)
      return ok({ accepted: true as const, turnId: turnId as NativeAgentTurnId })
    },
    'cancel': ({ conversationId, turnId }) => {
      const conversation = conversations.get(conversationId)
      const run = conversation?.run
      if (conversation === undefined || run === undefined || run.turnId !== turnId) return ok(null)
      if (run.timer !== undefined) clearTimeout(run.timer)
      conversation.run = undefined
      push(conversationId, conversation, turnId, { type: 'turn.state', phase: 'stopping' })
      if (run.waiting !== undefined) {
        push(conversationId, conversation, turnId, { type: 'interaction.resolved', requestId: run.waiting as NativeAgentInteractionId, result: 'cancelled' })
      }
      const finish = (): void => {
        const open = new Set<string>()
        for (const event of conversation.events) {
          if (event.turnId !== turnId || event.event.type !== 'tool.upsert') continue
          if (event.event.status === 'inProgress' || event.event.status === 'pending') open.add(event.event.toolId)
          else if (event.event.status !== undefined) open.delete(event.event.toolId)
        }
        for (const toolId of open) push(conversationId, conversation, turnId, { type: 'tool.upsert', toolId, status: 'cancelled' })
        push(conversationId, conversation, turnId, { type: 'turn.ended', reason: 'stopped' })
      }
      if (stepMs === 0) finish(); else setTimeout(finish, stepMs * 2)
      return ok(null)
    },
    'respondPermission': ({ conversationId, requestId, optionId }) => {
      const conversation = conversations.get(conversationId)
      const run = conversation?.run
      if (conversation === undefined || run?.waiting !== requestId) return ok(null)
      const rejected = optionId.startsWith('reject')
      const toolId = requestId === 'pl1' ? 'plan' : 't4'
      push(conversationId, conversation, run.turnId, { type: 'interaction.resolved', requestId, result: rejected ? 'denied' : 'allowed' })
      push(conversationId, conversation, run.turnId, { type: 'tool.upsert', toolId, status: rejected ? 'cancelled' : 'completed' })
      if (rejected && conversation.providerId === 'codebuddy' && requestId === 'r1') {
        conversation.run = undefined
        push(conversationId, conversation, run.turnId, { type: 'turn.ended', reason: 'stopped' })
        return ok(null)
      }
      run.waiting = undefined
      schedule(conversationId)
      return ok(null)
    },
    'respondInput': ({ conversationId, requestId, answer }) => {
      const conversation = conversations.get(conversationId)
      const run = conversation?.run
      if (conversation === undefined || run?.waiting !== requestId) return ok(null)
      push(conversationId, conversation, run.turnId, { type: 'interaction.resolved', requestId, result: answer === null ? 'cancelled' : 'answered' })
      run.waiting = undefined
      schedule(conversationId)
      return ok(null)
    },
  }

  return {
    conversations,
    request: (op, args) => {
      const handler = handlers[op] as ((input: typeof args) => NativeAgentReply<never>) | undefined
      const delay = op === 'prepareConfig' ? options.prepareMs : op === 'setConfig' ? options.configMs
        : op === 'conversations.create' ? options.createMs : undefined
      const answer = (): NativeAgentReply<never> => handler === undefined ? fail<never>('UNSUPPORTED') : handler(args)
      return delay === undefined ? Promise.resolve(answer()) : new Promise((resolve) => { setTimeout(() => { resolve(answer()) }, delay) })
    },
  }
}

/**
 * Put the fake on `globalThis.paperpanelNativeAgents` (test copy only).
 * @param options - fake options.
 * @returns the fake.
 */
export function installFakeNativeAgents(options?: FakeOptions): ReturnType<typeof createFakeBridge> {
  const fake = createFakeBridge(options)
  ;(globalThis as { paperpanelNativeAgents?: NativeAgentBridge }).paperpanelNativeAgents = fake
  return fake
}
