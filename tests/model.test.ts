import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LIMITS, MAX_AGENTS, setAgentLimit, actionsFor, addAgent, addProject, addTask, filterTasks, isSourceLabel, makeWorkspace, moveTask, officePresence, parseWorkspace, removeAgent, removeProject, removeTask, summarize, updateAgent, updateSettings } from '../src/model.ts';
import type { TaskAction, Workspace, WorkspaceSettings } from '../src/model.ts';

const agent = (name: string, extra: Partial<{ role: string; source: string; color: string }> = {}) => ({ name, role: '', source: '', color: 'teal', ...extra });

function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

// Two agents (a1 Riset, a3 Penulis) and one project (p5 Website); every state is frozen so any mutation throws.
function seed(): Workspace {
  let ws = makeWorkspace();
  ws = addAgent(ws, agent('Riset'), 1000);
  ws = addAgent(ws, agent('Penulis', { color: 'blue' }), 2000);
  ws = addProject(ws, { name: 'Website' }, 3000);
  return freeze(ws);
}
const task = (ws: Workspace, title: string, agentId = 'a1', now = 5000) => freeze(addTask(ws, { title, description: '', project: 'p5', agent: agentId }, now));
const walk = (ws: Workspace, id: string, actions: TaskAction[], now = 6000) => freeze(actions.reduce((state, action, index) => moveTask(state, id, action, now + index), ws));

describe('empty workspace', () => {
  it('starts with no agents, projects, tasks or events', () => {
    assert.deepEqual(makeWorkspace(), { seq: 0, taskSeq: 0, settings: { agentLimit: 12, theme: 'light', tokenGuard: { remainingPercent: 20, action: 'stop' } }, agents: [], projects: [], tasks: [], events: [] });
  });
  it('summarizes and places nobody', () => {
    assert.deepEqual(summarize(makeWorkspace()), { agents: 0, active: 0, review: 0, blocked: 0, done: 0 });
    assert.deepEqual(officePresence(makeWorkspace()), []);
  });
});

describe('agents', () => {
  it('adds an agent with cleaned text and logs it', () => {
    const ws = addAgent(makeWorkspace(), { name: '  Riset   Pasar ', role: ' Analis ', source: ' Model lokal ', color: 'violet' }, 1000);
    assert.deepEqual(ws.agents, [{ id: 'a1', name: 'Riset Pasar', role: 'Analis', source: 'Model lokal', color: 'violet' }]);
    assert.deepEqual(ws.events, [{ id: 'e2', message: 'Agent ditambahkan: Riset Pasar', at: 1000, tone: 'muted' }]);
  });
  it('rejects invalid input and returns the same state', () => {
    const ws = seed();
    for (const input of [agent(''), agent('   '), agent('x'.repeat(LIMITS.name + 1)), agent('Baru', { role: 'x'.repeat(LIMITS.role + 1) }), agent('Baru', { color: 'neon' }), agent('riset'), agent('PENULIS')]) {
      assert.equal(addAgent(ws, input), ws);
    }
  });
  it('refuses anything shaped like a credential as the AI source', () => {
    const ws = seed();
    for (const source of ['sk-example-not-a-real-key', 'Platform sk-example', 'AIzaExampleExample', 'xoxb-example', 'ghp_example', 'a'.repeat(33), '<b>x</b>', 'a"b']) {
      assert.equal(isSourceLabel(source), false, source);
      assert.equal(addAgent(ws, agent('Baru', { source })), ws, source);
    }
    for (const source of ['', 'Model lokal', 'Platform A model-x', 'vendor/model-name:1.5 (uji)']) assert.equal(isSourceLabel(source), true, source);
  });
  it('stops at the agent limit', () => {
    let ws = makeWorkspace();
    for (let index = 0; index < LIMITS.agents; index++) ws = addAgent(ws, agent(`Agent ${index}`));
    assert.equal(ws.agents.length, LIMITS.agents);
    assert.equal(addAgent(ws, agent('Lebih')), ws);
  });
  it('updates an agent, allows keeping its own name, and blocks taking another name', () => {
    const ws = seed();
    const next = updateAgent(ws, 'a1', agent('Riset', { role: 'Analis', source: 'Model lokal' }), 4000);
    assert.deepEqual(next.agents[0], { id: 'a1', name: 'Riset', role: 'Analis', source: 'Model lokal', color: 'teal' });
    assert.equal(next.agents[1], ws.agents[1]);
    assert.equal(updateAgent(ws, 'a1', agent('penulis')), ws);
    assert.equal(updateAgent(ws, 'a99', agent('Lain')), ws);
  });
  it('removes an agent only when it has no unfinished task', () => {
    const open = task(seed(), 'Tulis artikel');
    assert.equal(removeAgent(open, 'a1'), open);
    const done = walk(open, 'T-001', ['start', 'submit', 'approve']);
    const removed = removeAgent(done, 'a1', 9000);
    assert.deepEqual(removed.agents.map(item => item.id), ['a3']);
    assert.equal(removed.tasks.length, 1);
    assert.equal(removeAgent(done, 'a99'), done);
  });
});

describe('agent capacity settings', () => {
  it('changes the limit immutably and records the change', () => {
    const ws = seed();
    const next = setAgentLimit(ws, 25, 4000);
    assert.equal(next.settings.agentLimit, 25);
    assert.equal(next.settings.theme, 'light');
    assert.deepEqual(next.settings.tokenGuard, ws.settings.tokenGuard);
    assert.equal(ws.settings.agentLimit, 12);
    assert.equal(next.agents, ws.agents);
    assert.equal(next.tasks, ws.tasks);
    assert.deepEqual(next.events[0], { id: `e${ws.seq + 1}`, message: 'Batas agent diubah menjadi 25', at: 4000, tone: 'muted' });
    assert.equal(setAgentLimit(next, 25), next);
  });
  it('accepts only the 8, 12, 18 and 25 presets', () => {
    const ws = seed();
    assert.deepEqual([8, 12, 18, 25].map(limit => setAgentLimit(ws, limit).settings.agentLimit), [8, 12, 18, 25]);
    for (const limit of [0, -1, 1, 2, 4, 10, 13, 24, 30, 100, -8, 8.5, 12.25, MAX_AGENTS + 1, NaN, Infinity, '18' as unknown as number]) {
      assert.equal(setAgentLimit(ws, limit), ws, String(limit));
    }
    assert.equal(MAX_AGENTS, 25);
  });
  it('rejects a preset smaller than the existing team', () => {
    let ws = seed();
    for (let index = 2; index < 8; index++) ws = addAgent(ws, agent(`Anggota ${index}`));
    assert.equal(ws.agents.length, 8);
    assert.equal(setAgentLimit(ws, 8).settings.agentLimit, 8);
    ws = addAgent(ws, agent('Anggota 9'));
    assert.equal(setAgentLimit(ws, 8), ws);
    assert.equal(setAgentLimit(ws, 12).settings.agentLimit, 12);
  });
  it('allows more than 12 agents only after raising the limit', () => {
    let ws = setAgentLimit(makeWorkspace(), 25);
    for (let index = 0; index < 25; index++) ws = freeze(addAgent(ws, agent(`Agent ${index}`)));
    assert.equal(ws.agents.length, 25);
    assert.equal(addAgent(ws, agent('Lebih')), ws);
    assert.deepEqual(parseWorkspace(JSON.stringify(ws)), ws);
    assert.equal(officePresence(ws).length, 25);
  });
  it('keeps a completed workspace when lowering the limit to the current count', () => {
    let ws = seed();
    for (let index = 2; index < 8; index++) ws = addAgent(ws, agent(`Anggota ${index}`));
    ws = walk(task(ws, 'Satu'), 'T-001', ['start', 'submit', 'approve']);
    const next = setAgentLimit(ws, 8);
    assert.equal(next.settings.agentLimit, 8);
    assert.equal(next.tasks, ws.tasks);
    assert.equal(next.projects, ws.projects);
    assert.equal(next.agents, ws.agents);
    assert.deepEqual(parseWorkspace(JSON.stringify(next)), next);
  });
  it('updates theme and token policy in one immutable change', () => {
    const ws = seed();
    const settings: WorkspaceSettings = { agentLimit: 18, theme: 'dark', tokenGuard: { remainingPercent: 10, action: 'review' } };
    const next = updateSettings(ws, settings, 4000);
    assert.deepEqual(next.settings, settings);
    assert.equal(next.agents, ws.agents);
    assert.equal(next.tasks, ws.tasks);
    assert.equal(ws.settings.theme, 'light');
    assert.equal(ws.settings.tokenGuard.action, 'stop');
    assert.equal(next.events[0].message, 'Pengaturan diperbarui: batas agent 18, tema gelap, token tersisa 10%, aksi token ajukan review');
    assert.equal(updateSettings(next, { ...settings, tokenGuard: { ...settings.tokenGuard } }), next);
    assert.deepEqual(parseWorkspace(JSON.stringify(next)), next);
  });
  it('rejects invalid theme, token policy or capacity in updateSettings', () => {
    const ws = seed();
    const base: WorkspaceSettings = ws.settings;
    const invalid: unknown[] = [
      null,
      { ...base, agentLimit: 13 },
      { ...base, agentLimit: 8, theme: 'blue' },
      { ...base, theme: undefined },
      { ...base, tokenGuard: null },
      { ...base, tokenGuard: { remainingPercent: 15, action: 'stop' } },
      { ...base, tokenGuard: { remainingPercent: 20, action: 'continue' } },
      { ...base, tokenGuard: { remainingPercent: '20', action: 'stop' } },
    ];
    invalid.forEach((value, index) => assert.equal(updateSettings(ws, value as WorkspaceSettings), ws, `case ${index}`));
    let eight = ws;
    for (let index = 2; index < 8; index++) eight = addAgent(eight, agent(`Anggota ${index}`));
    assert.equal(updateSettings(eight, { ...eight.settings, agentLimit: 8, theme: 'dark' }).settings.agentLimit, 8);
    eight = addAgent(eight, agent('Anggota 9'), 5000);
    assert.equal(updateSettings(eight, { ...eight.settings, agentLimit: 8, theme: 'dark' }), eight);
  });
});

describe('projects', () => {
  it('adds a project and rejects blank, duplicate or overlong names', () => {
    const ws = seed();
    assert.deepEqual(ws.projects, [{ id: 'p5', name: 'Website' }]);
    for (const name of ['', '  ', 'website', 'x'.repeat(LIMITS.name + 1)]) assert.equal(addProject(ws, { name }), ws);
  });
  it('stops at the project limit', () => {
    let ws = makeWorkspace();
    for (let index = 0; index < LIMITS.projects; index++) ws = addProject(ws, { name: `Proyek ${index}` });
    assert.equal(addProject(ws, { name: 'Lebih' }), ws);
  });
  it('removes a project only when it has no unfinished task', () => {
    const open = task(seed(), 'Tulis artikel');
    assert.equal(removeProject(open, 'p5'), open);
    const done = walk(open, 'T-001', ['start', 'submit', 'approve']);
    assert.deepEqual(removeProject(done, 'p5').projects, []);
  });
});

describe('tasks', () => {
  it('adds a queued task for an existing agent and project', () => {
    const ws = addTask(seed(), { title: '  Tulis   artikel ', description: '  baris 1\nbaris 2 ', project: 'p5', agent: 'a3' }, 5000);
    assert.deepEqual(ws.tasks, [{ id: 'T-001', title: 'Tulis artikel', description: 'baris 1\nbaris 2', project: 'p5', agent: 'a3', status: 'queued', createdAt: 5000, updatedAt: 5000 }]);
    assert.equal(ws.events[0].message, 'Tugas baru T-001: Tulis artikel');
  });
  it('rejects a task without a title, with overlong text, or with an unknown agent or project', () => {
    const ws = seed();
    const base = { title: 'Tugas', description: '', project: 'p5', agent: 'a1' };
    for (const input of [{ ...base, title: ' ' }, { ...base, title: 'x'.repeat(LIMITS.title + 1) }, { ...base, description: 'x'.repeat(LIMITS.description + 1) }, { ...base, project: 'p99' }, { ...base, agent: 'a99' }, { ...base, agent: 'p5' }]) {
      assert.equal(addTask(ws, input), ws);
    }
  });
  it('never reuses a task number after a deletion', () => {
    let ws = task(task(seed(), 'Satu'), 'Dua');
    ws = removeTask(ws, 'T-002');
    ws = task(ws, 'Tiga');
    assert.deepEqual(ws.tasks.map(item => item.id), ['T-003', 'T-001']);
  });
  it('follows queue, work, review and approval', () => {
    const ws = walk(task(seed(), 'Tulis artikel'), 'T-001', ['start', 'submit', 'approve']);
    assert.equal(ws.tasks[0].status, 'done');
    assert.equal(ws.tasks[0].updatedAt, 6002);
    assert.deepEqual(ws.events.slice(0, 3).map(event => [event.message, event.tone]), [['Disetujui: Tulis artikel', 'green'], ['Menunggu review: Tulis artikel', 'amber'], ['Mulai dikerjakan: Tulis artikel', 'blue']]);
  });
  it('sends a rejected task back through the queue', () => {
    const ws = walk(task(seed(), 'Tulis artikel'), 'T-001', ['start', 'submit', 'reject']);
    assert.equal(ws.tasks[0].status, 'blocked');
    assert.equal(walk(ws, 'T-001', ['retry']).tasks[0].status, 'queued');
  });
  it('ignores actions that do not fit the current status', () => {
    const queued = task(seed(), 'Tulis artikel');
    for (const action of ['submit', 'approve', 'reject', 'retry'] as TaskAction[]) assert.equal(moveTask(queued, 'T-001', action), queued);
    assert.equal(moveTask(queued, 'T-999', 'start'), queued);
    assert.equal(moveTask(queued, 'T-001', 'delete' as TaskAction), queued);
    const done = walk(queued, 'T-001', ['start', 'submit', 'approve']);
    for (const action of ['start', 'submit', 'approve', 'reject', 'retry'] as TaskAction[]) assert.equal(moveTask(done, 'T-001', action), done);
  });
  it('offers only the actions that fit each status', () => {
    assert.deepEqual(actionsFor('queued'), ['start']);
    assert.deepEqual(actionsFor('running'), ['submit']);
    assert.deepEqual(actionsFor('review'), ['approve', 'reject']);
    assert.deepEqual(actionsFor('blocked'), ['retry']);
    assert.deepEqual(actionsFor('done'), []);
  });
  it('removes one task and leaves the rest', () => {
    const ws = task(task(seed(), 'Satu'), 'Dua');
    assert.deepEqual(removeTask(ws, 'T-001').tasks.map(item => item.id), ['T-002']);
    assert.equal(removeTask(ws, 'T-999'), ws);
  });
  it('stops at the task limit', () => {
    let ws = seed();
    for (let index = 0; index < LIMITS.tasks; index++) ws = addTask(ws, { title: `Tugas ${index}`, description: '', project: 'p5', agent: 'a1' });
    assert.equal(ws.tasks.length, LIMITS.tasks);
    assert.equal(addTask(ws, { title: 'Lebih', description: '', project: 'p5', agent: 'a1' }), ws);
  });
  it('keeps the newest events only, each with a unique id', () => {
    let ws = seed();
    for (let index = 0; index < 40; index++) ws = addTask(ws, { title: `Tugas ${index}`, description: '', project: 'p5', agent: 'a1' });
    for (let index = 1; index <= 40; index++) ws = moveTask(ws, `T-${String(index).padStart(3, '0')}`, 'start');
    assert.equal(ws.events.length, LIMITS.events);
    assert.equal(new Set(ws.events.map(event => event.id)).size, LIMITS.events);
    assert.equal(ws.events[0].message, 'Mulai dikerjakan: Tugas 39');
  });
  it('filters by text, project and status', () => {
    let ws = addProject(seed(), { name: 'Konten' });
    ws = addTask(ws, { title: 'Tulis artikel', description: '', project: 'p5', agent: 'a3' });
    ws = addTask(ws, { title: 'Riset kata kunci', description: '', project: 'p7', agent: 'a1' });
    ws = moveTask(ws, 'T-002', 'start');
    assert.deepEqual(filterTasks(ws, '', 'all', 'all').map(item => item.id), ['T-002', 'T-001']);
    assert.deepEqual(filterTasks(ws, ' ARTIKEL ', 'all', 'all').map(item => item.id), ['T-001']);
    assert.deepEqual(filterTasks(ws, 'penulis', 'all', 'all').map(item => item.id), ['T-001']);
    assert.deepEqual(filterTasks(ws, 't-002', 'all', 'all').map(item => item.id), ['T-002']);
    assert.deepEqual(filterTasks(ws, '', 'p7', 'all').map(item => item.id), ['T-002']);
    assert.deepEqual(filterTasks(ws, '', 'all', 'queued').map(item => item.id), ['T-001']);
    assert.deepEqual(filterTasks(ws, '', 'p5', 'running'), []);
  });
  it('counts tasks by state', () => {
    let ws = task(task(task(task(seed(), 'A'), 'B'), 'C'), 'D');
    ws = walk(ws, 'T-001', ['start', 'submit', 'approve']);
    ws = walk(ws, 'T-002', ['start', 'submit']);
    ws = walk(ws, 'T-003', ['start']);
    assert.deepEqual(summarize(ws), { agents: 2, active: 2, review: 1, blocked: 0, done: 1 });
  });
});

describe('office presence', () => {
  const place = (ws: Workspace) => officePresence(ws).map(entry => [entry.agent.name, entry.zone, entry.activity, entry.task?.id ?? null]);
  it('puts agents without open tasks in the lounge', () => {
    assert.deepEqual(place(seed()), [['Riset', 'lounge', 'idle', null], ['Penulis', 'lounge', 'idle', null]]);
  });
  it('seats an agent at the desk for queued or running work', () => {
    const queued = task(seed(), 'Satu');
    assert.deepEqual(place(queued)[0], ['Riset', 'desk', 'queued', 'T-001']);
    assert.deepEqual(place(walk(queued, 'T-001', ['start']))[0], ['Riset', 'desk', 'working', 'T-001']);
  });
  it('moves an agent to review only when everything left waits on the owner', () => {
    const review = walk(task(seed(), 'Satu'), 'T-001', ['start', 'submit']);
    assert.deepEqual(place(review)[0], ['Riset', 'review', 'waiting', 'T-001']);
    assert.deepEqual(place(walk(review, 'T-001', ['reject']))[0], ['Riset', 'review', 'blocked', 'T-001']);
    assert.deepEqual(place(task(review, 'Dua'))[0], ['Riset', 'desk', 'queued', 'T-002']);
    assert.deepEqual(place(walk(review, 'T-001', ['approve']))[0], ['Riset', 'lounge', 'idle', null]);
  });
  it('lists every agent exactly once and does not move other agents', () => {
    const ws = walk(task(task(seed(), 'Satu'), 'Dua'), 'T-001', ['start']);
    assert.deepEqual(place(ws), [['Riset', 'desk', 'working', 'T-001'], ['Penulis', 'lounge', 'idle', null]]);
  });
});

describe('saved data', () => {
  const full = () => walk(task(task(seed(), 'Satu', 'a1'), 'Dua', 'a3'), 'T-001', ['start', 'submit']);
  const edit = (change: (data: any) => void) => {
    const data = JSON.parse(JSON.stringify(full()));
    change(data);
    return parseWorkspace(JSON.stringify(data));
  };
  it('round-trips a workspace unchanged', () => {
    assert.deepEqual(parseWorkspace(JSON.stringify(full())), full());
    assert.deepEqual(parseWorkspace(JSON.stringify(makeWorkspace())), makeWorkspace());
  });
  it('rejects text that is not a workspace', () => {
    for (const raw of [null, '', 'bukan json', 'null', '[]', '{}', '{"seq":0,"taskSeq":0,"agents":{},"projects":[],"tasks":[],"events":[]}', '{"seq":-1,"taskSeq":0,"agents":[],"projects":[],"tasks":[],"events":[]}']) {
      assert.equal(parseWorkspace(raw), null, String(raw));
    }
  });
  it('rejects the whole file when one entry is invalid', () => {
    const broken: ((data: any) => void)[] = [
      data => { data.agents[0].name = ''; },
      data => { data.agents[0].name = ' Riset'; },
      data => { data.agents[0].color = 'neon'; },
      data => { data.agents[0].source = 'sk-example-not-a-real-key'; },
      data => { data.agents[1].name = 'riset'; },
      data => { data.agents[1].id = 'a1'; },
      data => { data.agents[0].id = '__proto__'; },
      data => { data.projects[0].name = 5; },
      data => { data.tasks[0].status = 'archived'; },
      data => { data.tasks[0].title = 'x'.repeat(LIMITS.title + 1); },
      data => { data.tasks[0].agent = 'a99'; },
      data => { data.tasks[0].project = 'p99'; },
      data => { data.tasks[0].updatedAt = '6000'; },
      data => { data.tasks[1].id = data.tasks[0].id; },
      data => { data.events[0].tone = 'red'; },
      data => { data.events[0].message = 'x'.repeat(201); },
      data => { data.events.push(...Array.from({ length: LIMITS.events }, (_, index) => ({ id: `e${900 + index}`, message: 'x', at: 1, tone: 'muted' }))); },
    ];
    broken.forEach((change, index) => assert.equal(edit(change), null, `case ${index}`));
  });
  it('keeps a finished task whose agent or project was removed', () => {
    const done = walk(task(seed(), 'Satu'), 'T-001', ['start', 'submit', 'approve']);
    const ws = removeProject(removeAgent(done, 'a1'), 'p5');
    assert.deepEqual(parseWorkspace(JSON.stringify(ws)), ws);
  });
  it('repairs counters that are behind so new ids cannot collide', () => {
    const ws = edit(data => { data.seq = 0; data.taskSeq = 0; })!;
    assert.equal(ws.seq, full().seq);
    assert.equal(ws.taskSeq, 2);
    const next = addTask(addAgent(ws, agent('Baru')), { title: 'Tiga', description: '', project: 'p5', agent: 'a1' });
    assert.equal(new Set(next.agents.map(item => item.id)).size, 3);
    assert.equal(next.tasks[0].id, 'T-003');
    assert.equal(new Set(next.events.map(event => event.id)).size, next.events.length);
  });
  it('loads older backups without settings using the original defaults', () => {
    assert.deepEqual(edit(data => { delete data.settings; }), full());
  });
  it('fills the new theme and token defaults for a backup with only an agent limit', () => {
    const ws = edit(data => { delete data.settings.theme; delete data.settings.tokenGuard; });
    assert.deepEqual(ws?.settings, { agentLimit: 12, theme: 'light', tokenGuard: { remainingPercent: 20, action: 'stop' } });
    assert.deepEqual(ws, edit(() => {}));
  });
  it('rejects invalid settings without silently replacing them', () => {
    for (const settings of [
      null, [], {}, '25', { agentLimit: 0 }, { agentLimit: 1 }, { agentLimit: 13 }, { agentLimit: 24 }, { agentLimit: 100 },
      { agentLimit: 1.5 }, { agentLimit: MAX_AGENTS + 1 }, { agentLimit: '25' },
      { agentLimit: 12, theme: 'blue' }, { agentLimit: 12, theme: null },
      { agentLimit: 12, theme: 'dark', tokenGuard: null },
      { agentLimit: 12, tokenGuard: { remainingPercent: 15, action: 'stop' } },
      { agentLimit: 12, tokenGuard: { remainingPercent: 20, action: 'continue' } },
      { agentLimit: 12, tokenGuard: { remainingPercent: '20', action: 'stop' } },
    ]) {
      assert.equal(edit(data => { data.settings = settings; }), null, JSON.stringify(settings));
    }
  });
  it('rejects timestamps outside the valid Date range', () => {
    for (const value of [8.64e15 + 1, 1e20, Number.MAX_SAFE_INTEGER, -1]) {
      assert.equal(edit(data => { data.events[0].at = value; }), null, `event ${value}`);
      assert.equal(edit(data => { data.tasks[0].createdAt = value; }), null, `createdAt ${value}`);
      assert.equal(edit(data => { data.tasks[0].updatedAt = value; }), null, `updatedAt ${value}`);
    }
  });
  it('rejects a backup whose team exceeds its saved or default limit', () => {
    let ws = setAgentLimit(makeWorkspace(), 25);
    for (let index = 0; index < 13; index++) ws = addAgent(ws, agent(`Agent ${index}`));
    const data = JSON.parse(JSON.stringify(ws));
    data.settings.agentLimit = 12;
    assert.equal(parseWorkspace(JSON.stringify(data)), null);
    delete data.settings;
    assert.equal(parseWorkspace(JSON.stringify(data)), null);
  });
  it('drops unknown fields instead of keeping them', () => {
    const ws = edit(data => { data.extra = 'x'; data.agents[0].apiKey = 'x'; data.settings.extra = 'x'; data.settings.tokenGuard.extra = 'x'; })!;
    assert.deepEqual(ws, full());
  });
});
