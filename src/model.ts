export type TaskStatus = 'queued' | 'running' | 'review' | 'done' | 'blocked';
export type TaskAction = 'start' | 'submit' | 'approve' | 'reject' | 'retry';
export type Tone = 'green' | 'blue' | 'amber' | 'muted';
export const agentColors = ['teal', 'blue', 'violet', 'amber', 'rose', 'slate'] as const;
export type AgentColor = typeof agentColors[number];

export type Agent = { id: string; name: string; role: string; source: string; color: AgentColor };
export type Project = { id: string; name: string };
export type Task = { id: string; title: string; description: string; project: string; agent: string; status: TaskStatus; createdAt: number; updatedAt: number };
export type Activity = { id: string; message: string; at: number; tone: Tone };

export const agentLimitOptions = [8, 12, 18, 25] as const;
export type AgentLimit = typeof agentLimitOptions[number];
export const themes = ['light', 'dark'] as const;
export type Theme = typeof themes[number];
export const themeLabels: Record<Theme, string> = { light: 'Terang', dark: 'Gelap' };
export const tokenThresholds = [10, 20, 25] as const;
export type TokenThreshold = typeof tokenThresholds[number];
export const tokenActions = ['stop', 'review', 'warn'] as const;
export type TokenAction = typeof tokenActions[number];
export const tokenActionLabels: Record<TokenAction, string> = { stop: 'Stop', review: 'Ajukan review', warn: 'Beri tanda' };
export const tokenActionNotes: Record<TokenAction, string> = {
  stop: 'Hentikan pengerjaan dan biarkan tugas di status saat ini.',
  review: 'Hentikan pengerjaan lalu ajukan hasilnya untuk review.',
  warn: 'Tetap lanjut bekerja sambil menampilkan tanda peringatan.',
};
export type TokenGuard = { remainingPercent: TokenThreshold; action: TokenAction };
export type WorkspaceSettings = { agentLimit: AgentLimit; theme: Theme; tokenGuard: TokenGuard };
export type Workspace = { seq: number; taskSeq: number; settings: WorkspaceSettings; agents: Agent[]; projects: Project[]; tasks: Task[]; events: Activity[] };
export const MAX_AGENTS = agentLimitOptions[agentLimitOptions.length - 1];

export const LIMITS = { name: 40, role: 60, source: 60, title: 100, description: 500, agents: 12, projects: 12, tasks: 200, events: 50 } as const;
export const colorLabels: Record<AgentColor, string> = { teal: 'Hijau toska', blue: 'Biru', violet: 'Ungu', amber: 'Kuning tua', rose: 'Merah muda', slate: 'Abu-abu' };
export const statusLabels: Record<TaskStatus, string> = { queued: 'Antre', running: 'Dikerjakan', review: 'Butuh review', blocked: 'Perlu revisi', done: 'Selesai' };
export const actionLabels: Record<TaskAction, string> = { start: 'Mulai', submit: 'Ajukan review', approve: 'Setujui', reject: 'Minta revisi', retry: 'Antrekan lagi' };

const transitions: Record<TaskAction, { from: TaskStatus; to: TaskStatus; tone: Tone; verb: string }> = {
  start: { from: 'queued', to: 'running', tone: 'blue', verb: 'Mulai dikerjakan' },
  submit: { from: 'running', to: 'review', tone: 'amber', verb: 'Menunggu review' },
  approve: { from: 'review', to: 'done', tone: 'green', verb: 'Disetujui' },
  reject: { from: 'review', to: 'blocked', tone: 'amber', verb: 'Diminta revisi' },
  retry: { from: 'blocked', to: 'queued', tone: 'muted', verb: 'Masuk antrean lagi' },
};

const defaultTokenGuard = (): TokenGuard => ({ remainingPercent: 20, action: 'stop' });

export function makeWorkspace(): Workspace {
  return { seq: 0, taskSeq: 0, settings: { agentLimit: LIMITS.agents, theme: 'light', tokenGuard: defaultTokenGuard() }, agents: [], projects: [], tasks: [], events: [] };
}

export function actionsFor(status: TaskStatus): TaskAction[] {
  return (Object.keys(transitions) as TaskAction[]).filter(action => transitions[action].from === status);
}

const line = (value: string) => value.trim().replace(/\s+/g, ' ');
const sameName = (a: string, b: string) => a.toLocaleLowerCase('id') === b.toLocaleLowerCase('id');
const KEY_PREFIX = /^(sk-|ghp_|gho_|ghs_|github_pat_|aiza|xox[abp]-)/i;

// The AI source is a plain label; anything shaped like a credential is refused so a pasted key never reaches storage.
export function isSourceLabel(text: string): boolean {
  return text.length <= LIMITS.source && /^[\p{L}\p{N} ._:/+()-]*$/u.test(text) && text.split(' ').every(word => word.length <= 32 && !KEY_PREFIX.test(word));
}

// Every change takes one event; entity ids and event ids share the same counter so they never repeat, even after deletions.
function record(state: Workspace, patch: Partial<Workspace>, message: string, tone: Tone, now: number): Workspace {
  const seq = (patch.seq ?? state.seq) + 1;
  return { ...state, ...patch, seq, events: [{ id: `e${seq}`, message, at: now, tone }, ...state.events].slice(0, LIMITS.events) };
}

const isAgentLimit = (value: unknown): value is AgentLimit => typeof value === 'number' && (agentLimitOptions as readonly number[]).includes(value);
const isTheme = (value: unknown): value is Theme => typeof value === 'string' && (themes as readonly string[]).includes(value);

function readTokenGuard(value: unknown): TokenGuard | null {
  if (!isRecord(value)) return null;
  const { remainingPercent, action } = value;
  if (typeof remainingPercent !== 'number' || !(tokenThresholds as readonly number[]).includes(remainingPercent)) return null;
  if (typeof action !== 'string' || !(tokenActions as readonly string[]).includes(action)) return null;
  return { remainingPercent: remainingPercent as TokenThreshold, action: action as TokenAction };
}

export function setAgentLimit(state: Workspace, agentLimit: number, now = Date.now()): Workspace {
  if (!isAgentLimit(agentLimit) || agentLimit < state.agents.length || agentLimit === state.settings.agentLimit) return state;
  return record(state, { settings: { ...state.settings, agentLimit } }, `Batas agent diubah menjadi ${agentLimit}`, 'muted', now);
}

// The token policy is only stored here; the optional runtime has to enforce it when connected later.
export function updateSettings(state: Workspace, next: WorkspaceSettings, now = Date.now()): Workspace {
  if (!isRecord(next) || !isAgentLimit(next.agentLimit) || next.agentLimit < state.agents.length || !isTheme(next.theme)) return state;
  const tokenGuard = readTokenGuard(next.tokenGuard);
  if (!tokenGuard) return state;
  const settings: WorkspaceSettings = { agentLimit: next.agentLimit, theme: next.theme, tokenGuard };
  const old = state.settings;
  const changes: string[] = [];
  if (old.agentLimit !== settings.agentLimit) changes.push(`batas agent ${settings.agentLimit}`);
  if (old.theme !== settings.theme) changes.push(`tema ${themeLabels[settings.theme].toLowerCase()}`);
  if (old.tokenGuard.remainingPercent !== tokenGuard.remainingPercent) changes.push(`token tersisa ${tokenGuard.remainingPercent}%`);
  if (old.tokenGuard.action !== tokenGuard.action) changes.push(`aksi token ${tokenActionLabels[tokenGuard.action].toLowerCase()}`);
  if (!changes.length) return state;
  return record(state, { settings }, `Pengaturan diperbarui: ${changes.join(', ')}`, 'muted', now);
}

export type AgentInput = { name: string; role: string; source: string; color: string };

function cleanAgent(agents: Agent[], input: AgentInput, selfId?: string): Omit<Agent, 'id'> | null {
  const name = line(input.name);
  const role = line(input.role);
  const source = line(input.source);
  const color = agentColors.find(item => item === input.color);
  if (!name || name.length > LIMITS.name || role.length > LIMITS.role || !isSourceLabel(source) || !color) return null;
  if (agents.some(agent => agent.id !== selfId && sameName(agent.name, name))) return null;
  return { name, role, source, color };
}

export function addAgent(state: Workspace, input: AgentInput, now = Date.now()): Workspace {
  const agent = cleanAgent(state.agents, input);
  if (!agent || state.agents.length >= state.settings.agentLimit) return state;
  const seq = state.seq + 1;
  return record(state, { seq, agents: [...state.agents, { id: `a${seq}`, ...agent }] }, `Agent ditambahkan: ${agent.name}`, 'muted', now);
}

export function updateAgent(state: Workspace, id: string, input: AgentInput, now = Date.now()): Workspace {
  const agent = cleanAgent(state.agents, input, id);
  if (!agent || !state.agents.some(item => item.id === id)) return state;
  return record(state, { agents: state.agents.map(item => item.id === id ? { id, ...agent } : item) }, `Agent diperbarui: ${agent.name}`, 'muted', now);
}

// An agent or project that still has unfinished tasks cannot be removed; finished tasks keep their history.
export function removeAgent(state: Workspace, id: string, now = Date.now()): Workspace {
  const agent = state.agents.find(item => item.id === id);
  if (!agent || state.tasks.some(task => task.agent === id && task.status !== 'done')) return state;
  return record(state, { agents: state.agents.filter(item => item.id !== id) }, `Agent dihapus: ${agent.name}`, 'muted', now);
}

export function addProject(state: Workspace, input: { name: string }, now = Date.now()): Workspace {
  const name = line(input.name);
  if (!name || name.length > LIMITS.name || state.projects.length >= LIMITS.projects || state.projects.some(project => sameName(project.name, name))) return state;
  const seq = state.seq + 1;
  return record(state, { seq, projects: [...state.projects, { id: `p${seq}`, name }] }, `Proyek ditambahkan: ${name}`, 'muted', now);
}

export function removeProject(state: Workspace, id: string, now = Date.now()): Workspace {
  const project = state.projects.find(item => item.id === id);
  if (!project || state.tasks.some(task => task.project === id && task.status !== 'done')) return state;
  return record(state, { projects: state.projects.filter(item => item.id !== id) }, `Proyek dihapus: ${project.name}`, 'muted', now);
}

export function addTask(state: Workspace, input: { title: string; description: string; project: string; agent: string }, now = Date.now()): Workspace {
  const title = line(input.title);
  const description = input.description.trim();
  if (!title || title.length > LIMITS.title || description.length > LIMITS.description || state.tasks.length >= LIMITS.tasks) return state;
  if (!state.projects.some(item => item.id === input.project) || !state.agents.some(item => item.id === input.agent)) return state;
  const taskSeq = state.taskSeq + 1;
  const task: Task = { id: `T-${String(taskSeq).padStart(3, '0')}`, title, description, project: input.project, agent: input.agent, status: 'queued', createdAt: now, updatedAt: now };
  return record(state, { taskSeq, tasks: [task, ...state.tasks] }, `Tugas baru ${task.id}: ${title}`, 'muted', now);
}

export function moveTask(state: Workspace, id: string, action: TaskAction, now = Date.now()): Workspace {
  const task = state.tasks.find(item => item.id === id);
  const step = transitions[action];
  if (!task || !step || task.status !== step.from) return state;
  return record(state, { tasks: state.tasks.map(item => item.id === id ? { ...item, status: step.to, updatedAt: now } : item) }, `${step.verb}: ${task.title}`, step.tone, now);
}

export function removeTask(state: Workspace, id: string, now = Date.now()): Workspace {
  const task = state.tasks.find(item => item.id === id);
  if (!task) return state;
  return record(state, { tasks: state.tasks.filter(item => item.id !== id) }, `Tugas dihapus ${task.id}: ${task.title}`, 'muted', now);
}

export function filterTasks(state: Workspace, query: string, project: string, status: string): Task[] {
  const term = query.trim().toLocaleLowerCase('id');
  return state.tasks.filter(task => {
    const agent = state.agents.find(item => item.id === task.agent)?.name ?? '';
    return (project === 'all' || task.project === project) && (status === 'all' || task.status === status) && `${task.id} ${task.title} ${agent}`.toLocaleLowerCase('id').includes(term);
  });
}

export function summarize(state: Workspace): { agents: number; active: number; review: number; blocked: number; done: number } {
  const count = (...statuses: TaskStatus[]) => state.tasks.filter(task => statuses.includes(task.status)).length;
  return { agents: state.agents.length, active: count('queued', 'running'), review: count('review'), blocked: count('blocked'), done: count('done') };
}

export type OfficeZone = 'desk' | 'review' | 'lounge';
export type OfficeActivity = 'working' | 'queued' | 'waiting' | 'blocked' | 'idle';
export type Presence = { agent: Agent; zone: OfficeZone; activity: OfficeActivity; task: Task | null };
export const zoneLabels: Record<OfficeZone, string> = { desk: 'Meja kerja', review: 'Meja review', lounge: 'Ruang istirahat' };
export const zoneNotes: Record<OfficeZone, string> = { desk: 'Agent yang punya tugas antre atau sedang dikerjakan.', review: 'Agent yang hasilnya menunggu keputusan kamu.', lounge: 'Agent tanpa tugas terbuka.' };
export const activityLabels: Record<OfficeActivity, string> = { working: 'Bekerja', queued: 'Bersiap', waiting: 'Menunggu review', blocked: 'Menunggu revisi', idle: 'Santai' };

// An agent stays at its desk while it has work it can do alone; it moves to the review table only when everything left is waiting on the owner.
export function officePresence(state: Workspace): Presence[] {
  return state.agents.map(agent => {
    const latest = (status: TaskStatus) => state.tasks.reduce<Task | null>((best, item) => item.agent === agent.id && item.status === status && (!best || item.updatedAt > best.updatedAt) ? item : best, null);
    const running = latest('running');
    if (running) return { agent, zone: 'desk', activity: 'working', task: running };
    const queued = latest('queued');
    if (queued) return { agent, zone: 'desk', activity: 'queued', task: queued };
    const review = latest('review');
    if (review) return { agent, zone: 'review', activity: 'waiting', task: review };
    const blocked = latest('blocked');
    if (blocked) return { agent, zone: 'review', activity: 'blocked', task: blocked };
    return { agent, zone: 'lounge', activity: 'idle', task: null };
  });
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
// JavaScript Date only supports ±8.64e15 ms; larger timestamps would throw when rendered.
const MAX_TIME = 8.64e15;
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_TIME;
const isLine = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max && value === line(value);
const tones: Tone[] = ['green', 'blue', 'amber', 'muted'];

// Saved or imported data is untrusted: one invalid entry rejects the whole file instead of loading a half-valid workspace.
export function parseWorkspace(raw: string | null): Workspace | null {
  if (!raw || raw.length > 2_000_000) return null;
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!isRecord(data) || !isCount(data.seq) || !isCount(data.taskSeq)) return null;
  const { agents, projects, tasks, events } = data;
  if (!Array.isArray(agents) || !Array.isArray(projects) || !Array.isArray(tasks) || !Array.isArray(events)) return null;
  if (projects.length > LIMITS.projects || tasks.length > LIMITS.tasks || events.length > LIMITS.events) return null;

  let settings: WorkspaceSettings = makeWorkspace().settings;
  if (data.settings !== undefined) {
    const saved = data.settings;
    if (!isRecord(saved) || !isAgentLimit(saved.agentLimit) || agents.length > saved.agentLimit) return null;
    const theme = saved.theme === undefined ? settings.theme : isTheme(saved.theme) ? saved.theme : null;
    const tokenGuard = saved.tokenGuard === undefined ? settings.tokenGuard : readTokenGuard(saved.tokenGuard);
    if (!theme || !tokenGuard) return null;
    settings = { agentLimit: saved.agentLimit, theme, tokenGuard };
  } else if (agents.length > settings.agentLimit) return null;

  const result = makeWorkspace();
  result.settings = settings;
  const ids = new Set<string>();
  const numbers: number[] = [data.seq];
  const fresh = (id: unknown, pattern: RegExp): id is string => {
    if (typeof id !== 'string' || !pattern.test(id) || ids.has(id)) return false;
    ids.add(id);
    return true;
  };

  for (const item of agents) {
    if (!isRecord(item) || !fresh(item.id, /^a\d{1,9}$/) || !isLine(item.name, LIMITS.name) || typeof item.role !== 'string' || typeof item.source !== 'string' || typeof item.color !== 'string') return null;
    const agent = cleanAgent(result.agents, { name: item.name, role: item.role, source: item.source, color: item.color });
    if (!agent || agent.role !== item.role || agent.source !== item.source) return null;
    result.agents.push({ id: item.id, ...agent });
    numbers.push(Number(item.id.slice(1)));
  }
  for (const item of projects) {
    if (!isRecord(item) || !fresh(item.id, /^p\d{1,9}$/) || !isLine(item.name, LIMITS.name) || result.projects.some(project => sameName(project.name, item.name as string))) return null;
    result.projects.push({ id: item.id, name: item.name });
    numbers.push(Number(item.id.slice(1)));
  }
  let taskSeq = data.taskSeq;
  for (const item of tasks) {
    if (!isRecord(item) || !fresh(item.id, /^T-\d{3,9}$/) || !isLine(item.title, LIMITS.title) || typeof item.description !== 'string' || item.description.length > LIMITS.description) return null;
    const status = (Object.keys(statusLabels) as TaskStatus[]).find(value => value === item.status);
    if (!status || typeof item.project !== 'string' || typeof item.agent !== 'string' || !isTime(item.createdAt) || !isTime(item.updatedAt)) return null;
    if (status !== 'done' && (!result.projects.some(project => project.id === item.project) || !result.agents.some(agent => agent.id === item.agent))) return null;
    result.tasks.push({ id: item.id, title: item.title, description: item.description, project: item.project, agent: item.agent, status, createdAt: item.createdAt, updatedAt: item.updatedAt });
    taskSeq = Math.max(taskSeq, Number(item.id.slice(2)));
  }
  for (const item of events) {
    const tone = isRecord(item) ? tones.find(value => value === item.tone) : undefined;
    if (!isRecord(item) || !tone || !fresh(item.id, /^e\d{1,9}$/) || typeof item.message !== 'string' || !item.message || item.message.length > 200 || !isTime(item.at)) return null;
    result.events.push({ id: item.id, message: item.message, at: item.at, tone });
    numbers.push(Number(item.id.slice(1)));
  }
  result.seq = Math.max(...numbers);
  result.taskSeq = taskSeq;
  return result;
}
