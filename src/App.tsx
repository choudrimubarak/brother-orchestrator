import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import { Activity as ActivityIcon, BookOpen, Bot, Building2, Check, Download, LayoutDashboard, ListChecks, Pencil, Plus, Settings, Trash2, Upload, Users } from 'lucide-react';
import { LIMITS, actionLabels, actionsFor, activityLabels, addAgent, addProject, addTask, agentColors, agentLimitOptions, colorLabels, filterTasks, makeWorkspace, moveTask, officePresence, parseWorkspace, removeAgent, removeProject, removeTask, statusLabels, summarize, themeLabels, themes, tokenActionLabels, tokenActionNotes, tokenActions, tokenThresholds, updateAgent, updateSettings, zoneLabels, zoneNotes } from './model.ts';
import type { Activity, Agent, AgentInput, OfficeZone, TaskStatus, Theme, TokenAction, TokenThreshold, Workspace, WorkspaceSettings } from './model.ts';
import { Figure } from './office.tsx';

const STORAGE_KEY = 'brother-orchestrator:workspace:v1';

function readStored(): { workspace: Workspace; unreadable: boolean } {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = parseWorkspace(raw);
    return { workspace: parsed ?? makeWorkspace(), unreadable: raw !== null && !parsed };
  } catch {
    return { workspace: makeWorkspace(), unreadable: false };
  }
}

type Page = 'overview' | 'agents' | 'tasks' | 'virtual-office' | 'office' | 'activity' | 'guide' | 'settings';
type Confirm = { title: string; body: string; action: string; run: () => void };
type PageProps = { ws: Workspace; commit: (next: Workspace) => boolean; ask: (confirm: Confirm) => void; go: (page: Page) => void; saveFailed: boolean };

const navItems: { id: Page; label: string; icon: typeof Bot; note: string }[] = [
  { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard, note: 'Jumlah agent dan tugas, hasil yang menunggu keputusan kamu, serta aktivitas terbaru.' },
  { id: 'agents', label: 'Agent', icon: Bot, note: 'Daftar agent kamu: nama, peran, dan label sumber AI yang dipakai. Tambah, ubah, atau hapus di sini.' },
  { id: 'tasks', label: 'Tugas', icon: ListChecks, note: 'Buat proyek dan tugas, lalu gerakkan statusnya: Antre, Dikerjakan, Butuh review, Selesai, atau Perlu revisi.' },
  { id: 'virtual-office', label: 'Virtual Office', icon: Users, note: 'Papan tim per ruang: lihat peran, status, dan tugas tiap agent, lalu buka Tugas untuk menggerakkannya.' },
  { id: 'office', label: 'Kantor', icon: Building2, note: 'Denah visual tiga ruang yang menunjukkan posisi agent di meja kerja, meja review, atau ruang istirahat.' },
  { id: 'activity', label: 'Aktivitas', icon: ActivityIcon, note: `Catatan ${LIMITS.events} perubahan terakhir di ruang kerja ini.` },
  { id: 'guide', label: 'Panduan', icon: BookOpen, note: 'Penjelasan menu, langkah setup, serta ekspor, impor, dan hapus data.' },
  { id: 'settings', label: 'Pengaturan', icon: Settings, note: 'Pilih batas agent (8, 12, 18, 25), tema terang atau gelap, dan aturan saat token hampir habis.' },
];

const timeFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const agentName = (ws: Workspace, id: string) => ws.agents.find(agent => agent.id === id)?.name ?? 'Agent dihapus';
const projectName = (ws: Workspace, id: string) => ws.projects.find(project => project.id === id)?.name ?? 'Proyek dihapus';

function PageHead({ title, note, children }: { title: string; note: string; children?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        <p>{note}</p>
      </div>
      {children}
    </header>
  );
}

function Avatar({ agent }: { agent: Agent }) {
  return <span className="avatar" data-color={agent.color} aria-hidden="true">{agent.name.slice(0, 1).toLocaleUpperCase('id')}</span>;
}

function EventList({ events }: { events: Activity[] }) {
  return (
    <ul className="rows">
      {events.map(event => (
        <li className="row event" key={event.id}>
          <i className={`dot ${event.tone}`} aria-hidden="true" />
          <span className="row-main">{event.message}</span>
          <time dateTime={new Date(event.at).toISOString()}>{timeFormat.format(event.at)}</time>
        </li>
      ))}
    </ul>
  );
}

function OverviewPage({ ws, commit, go }: PageProps) {
  const totals = summarize(ws);
  const review = ws.tasks.filter(task => task.status === 'review');
  const steps: { done: boolean; title: string; note: string; page: Page; action: string }[] = [
    { done: ws.agents.length > 0, title: 'Tambah agent pertama', note: 'Beri nama, peran, dan label sumber AI yang dipakai.', page: 'agents', action: 'Buka Agent' },
    { done: ws.projects.length > 0, title: 'Buat proyek', note: 'Kelompokkan pekerjaan, misalnya Website atau Konten.', page: 'tasks', action: 'Buka Tugas' },
    { done: ws.tasks.length > 0, title: 'Buat tugas pertama', note: 'Pilih proyek dan agent, lalu ikuti statusnya sampai selesai.', page: 'tasks', action: 'Buka Tugas' },
  ];
  const stats = [
    { label: 'Agent', value: totals.agents },
    { label: 'Tugas aktif', value: totals.active },
    { label: 'Butuh review', value: totals.review },
    { label: 'Perlu revisi', value: totals.blocked },
    { label: 'Selesai', value: totals.done },
  ];
  return (
    <>
      <PageHead title="Ringkasan" note="Kondisi ruang kerja kamu saat ini." />
      <dl className="stats">
        {stats.map(stat => (
          <div className="panel" key={stat.label}>
            <dt>{stat.label}</dt>
            <dd>{stat.value}</dd>
          </div>
        ))}
      </dl>
      {steps.some(step => !step.done) && (
        <section className="panel">
          <h2 className="panel-head">Mulai dari sini</h2>
          <ol className="rows">
            {steps.map((step, index) => (
              <li className="row" key={step.title}>
                <span className={step.done ? 'step-mark done' : 'step-mark'}>{step.done ? <Check size={14} aria-label="Selesai" /> : index + 1}</span>
                <div className="row-main">
                  <strong>{step.title}</strong>
                  <span>{step.note}</span>
                </div>
                {!step.done && <button className="secondary" onClick={() => go(step.page)}>{step.action}</button>}
              </li>
            ))}
          </ol>
        </section>
      )}
      <section className="panel">
        <h2 className="panel-head">Butuh keputusan kamu</h2>
        {review.length ? (
          <ul className="rows">
            {review.map(task => (
              <li className="row" key={task.id}>
                <code>{task.id}</code>
                <div className="row-main">
                  <strong>{task.title}</strong>
                  <small>{agentName(ws, task.agent)} · {projectName(ws, task.project)}</small>
                </div>
                <div className="row-actions">
                  <button className="primary" aria-label={`${actionLabels.approve} ${task.id}`} onClick={() => commit(moveTask(ws, task.id, 'approve'))}>{actionLabels.approve}</button>
                  <button className="secondary" aria-label={`${actionLabels.reject} ${task.id}`} onClick={() => commit(moveTask(ws, task.id, 'reject'))}>{actionLabels.reject}</button>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="empty">Belum ada hasil yang menunggu review.</p>}
      </section>
      <section className="panel">
        <div className="panel-head split">
          <h2>Aktivitas terbaru</h2>
          {ws.events.length > 5 && <button className="ghost" onClick={() => go('activity')}>Lihat semua</button>}
        </div>
        {ws.events.length ? <EventList events={ws.events.slice(0, 5)} /> : <p className="empty">Belum ada aktivitas.</p>}
      </section>
    </>
  );
}

const emptyAgent: AgentInput = { name: '', role: '', source: '', color: agentColors[0] };

function AgentsPage({ ws, commit, ask, go }: PageProps) {
  const [form, setForm] = useState(emptyAgent);
  const [editing, setEditing] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [listError, setListError] = useState('');
  const nameInput = useRef<HTMLInputElement>(null);
  const presence = officePresence(ws);
  const full = !editing && ws.agents.length >= ws.settings.agentLimit;

  function closeForm() {
    setForm(emptyAgent);
    setEditing(null);
    setFormError('');
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!commit(editing ? updateAgent(ws, editing, form) : addAgent(ws, form))) {
      setFormError('Belum tersimpan. Nama wajib diisi dan belum dipakai agent lain. Sumber AI hanya berupa label seperti nama platform dan model, bukan API key.');
      return;
    }
    closeForm();
  }
  function remove(agent: Agent) {
    if (ws.tasks.some(task => task.agent === agent.id && task.status !== 'done')) {
      setListError(`${agent.name} masih punya tugas yang belum selesai. Selesaikan atau hapus tugasnya dulu.`);
      return;
    }
    setListError('');
    ask({
      title: `Hapus ${agent.name}?`,
      body: 'Agent ini hilang dari daftar dan kantor. Tugas yang sudah selesai tetap tersimpan sebagai riwayat.',
      action: 'Hapus agent',
      run: () => {
        if (editing === agent.id) closeForm();
        commit(removeAgent(ws, agent.id));
      },
    });
  }

  return (
    <>
      <PageHead title="Agent" note={`${ws.agents.length} dari maksimum ${ws.settings.agentLimit} agent.`} />
      <form className="panel form" onSubmit={submit}>
        <h2>{editing ? `Ubah ${agentName(ws, editing)}` : 'Tambah agent'}</h2>
        <div className="fields">
          <label>Nama
            <input ref={nameInput} value={form.name} maxLength={LIMITS.name} required onChange={event => setForm({ ...form, name: event.target.value })} />
          </label>
          <label>Peran
            <input value={form.role} maxLength={LIMITS.role} placeholder="Contoh: Riset" onChange={event => setForm({ ...form, role: event.target.value })} />
          </label>
          <label>Sumber AI (label)
            <input value={form.source} maxLength={LIMITS.source} placeholder="Contoh: nama platform dan model" aria-describedby="source-note" onChange={event => setForm({ ...form, source: event.target.value })} />
          </label>
          <label>Warna
            <select value={form.color} onChange={event => setForm({ ...form, color: event.target.value })}>
              {agentColors.map(color => <option key={color} value={color}>{colorLabels[color]}</option>)}
            </select>
          </label>
        </div>
        <p className="form-note" id="source-note">Sumber AI hanya keterangan untuk kamu sendiri. Jangan isi API key atau kata sandi.</p>
        {formError && <p className="form-error" role="alert">{formError}</p>}
        <div className="form-actions">
          <button className="primary" type="submit" disabled={full}><Plus size={15} />{editing ? 'Simpan perubahan' : 'Tambah agent'}</button>
          {editing && <button className="ghost" type="button" onClick={closeForm}>Batal</button>}
          {full && <>
            <span className="form-note">Batas {ws.settings.agentLimit} agent tercapai.</span>
            <button className="secondary" type="button" onClick={() => go('settings')}>Buka Pengaturan</button>
          </>}
        </div>
      </form>
      <section className="panel">
        <h2 className="panel-head">Daftar agent</h2>
        {listError && <p className="form-error inset" role="alert">{listError}</p>}
        {presence.length ? (
          <ul className="rows">
            {presence.map(({ agent, activity }) => (
              <li className="row" key={agent.id}>
                <Avatar agent={agent} />
                <div className="row-main">
                  <strong>{agent.name}</strong>
                  <span>{agent.role || 'Peran belum diisi'}</span>
                </div>
                <span className="row-meta">{agent.source || 'Sumber AI belum diisi'}</span>
                <span className={`badge ${activity}`}>{activityLabels[activity]}</span>
                <div className="row-actions">
                  <button className="ghost" aria-label={`Ubah ${agent.name}`} onClick={() => { setForm({ name: agent.name, role: agent.role, source: agent.source, color: agent.color }); setEditing(agent.id); setFormError(''); nameInput.current?.focus(); }}><Pencil size={15} />Ubah</button>
                  <button className="ghost danger" aria-label={`Hapus ${agent.name}`} onClick={() => remove(agent)}><Trash2 size={15} />Hapus</button>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="empty">Belum ada agent. Isi formulir di atas untuk menambah agent pertama.</p>}
      </section>
    </>
  );
}

function TasksPage({ ws, commit, ask, go }: PageProps) {
  const [newProject, setNewProject] = useState('');
  const [projectError, setProjectError] = useState('');
  const [form, setForm] = useState({ title: '', description: '', project: '', agent: '' });
  const [formError, setFormError] = useState('');
  const [query, setQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const formProject = ws.projects.some(project => project.id === form.project) ? form.project : ws.projects[0]?.id ?? '';
  const formAgent = ws.agents.some(agent => agent.id === form.agent) ? form.agent : ws.agents[0]?.id ?? '';
  const activeProject = ws.projects.some(project => project.id === projectFilter) ? projectFilter : 'all';
  const visible = filterTasks(ws, query, activeProject, statusFilter);
  const ready = ws.agents.length > 0 && ws.projects.length > 0;

  function submitProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!commit(addProject(ws, { name: newProject }))) {
      setProjectError(`Belum tersimpan. Nama proyek wajib diisi, belum dipakai, dan maksimum ${LIMITS.projects} proyek.`);
      return;
    }
    setNewProject('');
    setProjectError('');
  }
  function removeProjectAt(id: string, name: string) {
    if (ws.tasks.some(task => task.project === id && task.status !== 'done')) {
      setProjectError(`Proyek ${name} masih punya tugas yang belum selesai. Selesaikan atau hapus tugasnya dulu.`);
      return;
    }
    setProjectError('');
    ask({ title: `Hapus proyek ${name}?`, body: 'Tugas yang sudah selesai di proyek ini tetap tersimpan sebagai riwayat.', action: 'Hapus proyek', run: () => commit(removeProject(ws, id)) });
  }
  function submitTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!commit(addTask(ws, { ...form, project: formProject, agent: formAgent }))) {
      setFormError(`Belum tersimpan. Judul wajib diisi (maksimum ${LIMITS.title} karakter) dan jumlah tugas maksimum ${LIMITS.tasks}.`);
      return;
    }
    setForm({ title: '', description: '', project: formProject, agent: formAgent });
    setFormError('');
  }

  return (
    <>
      <PageHead title="Tugas" note="Buat tugas untuk agent, lalu gerakkan statusnya sesuai pekerjaan yang sebenarnya." />
      <section className="panel">
        <h2 className="panel-head">Proyek</h2>
        <div className="panel-body">
          {ws.projects.length ? (
            <ul className="chips">
              {ws.projects.map(project => (
                <li key={project.id}>
                  {project.name}
                  <button className="icon-button" aria-label={`Hapus proyek ${project.name}`} onClick={() => removeProjectAt(project.id, project.name)}><Trash2 size={14} /></button>
                </li>
              ))}
            </ul>
          ) : <p className="form-note">Belum ada proyek.</p>}
          <form className="inline-form" onSubmit={submitProject}>
            <label>Nama proyek baru
              <input value={newProject} maxLength={LIMITS.name} required onChange={event => setNewProject(event.target.value)} />
            </label>
            <button className="secondary" type="submit"><Plus size={15} />Tambah proyek</button>
          </form>
          {projectError && <p className="form-error" role="alert">{projectError}</p>}
        </div>
      </section>
      {ready ? (
        <form className="panel form" onSubmit={submitTask}>
          <h2>Tugas baru</h2>
          <div className="fields">
            <label className="wide">Judul
              <input value={form.title} maxLength={LIMITS.title} required onChange={event => setForm({ ...form, title: event.target.value })} />
            </label>
            <label>Proyek
              <select value={formProject} onChange={event => setForm({ ...form, project: event.target.value })}>
                {ws.projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
            </label>
            <label>Agent
              <select value={formAgent} onChange={event => setForm({ ...form, agent: event.target.value })}>
                {ws.agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
              </select>
            </label>
          </div>
          <label>Catatan (opsional)
            <textarea value={form.description} maxLength={LIMITS.description} rows={2} onChange={event => setForm({ ...form, description: event.target.value })} />
          </label>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <div className="form-actions">
            <button className="primary" type="submit"><Plus size={15} />Tambah tugas</button>
          </div>
        </form>
      ) : (
        <section className="panel">
          <h2 className="panel-head">Tugas baru</h2>
          <div className="panel-body">
            <p className="form-note">Tugas butuh minimal satu agent dan satu proyek.</p>
            {!ws.agents.length && <button className="secondary" onClick={() => go('agents')}>Tambah agent dulu</button>}
          </div>
        </section>
      )}
      <section className="panel">
        <div className="panel-head split">
          <h2>Daftar tugas</h2>
          <span className="count">{visible.length} dari {ws.tasks.length}</span>
        </div>
        <div className="filters">
          <label>Cari
            <input type="search" value={query} placeholder="Judul, nomor, atau agent" onChange={event => setQuery(event.target.value)} />
          </label>
          <label>Proyek
            <select value={activeProject} onChange={event => setProjectFilter(event.target.value)}>
              <option value="all">Semua proyek</option>
              {ws.projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
          </label>
          <label>Status
            <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
              <option value="all">Semua status</option>
              {(Object.keys(statusLabels) as TaskStatus[]).map(status => <option key={status} value={status}>{statusLabels[status]}</option>)}
            </select>
          </label>
        </div>
        {visible.length ? (
          <ul className="rows">
            {visible.map(task => (
              <li className="row" key={task.id}>
                <code>{task.id}</code>
                <div className="row-main">
                  <strong>{task.title}</strong>
                  {task.description && <span>{task.description}</span>}
                  <small>{agentName(ws, task.agent)} · {projectName(ws, task.project)}</small>
                </div>
                <span className={`badge ${task.status}`}>{statusLabels[task.status]}</span>
                <div className="row-actions">
                  {actionsFor(task.status).map(action => (
                    <button className="secondary" key={action} aria-label={`${actionLabels[action]} ${task.id}`} onClick={() => commit(moveTask(ws, task.id, action))}>{actionLabels[action]}</button>
                  ))}
                  <button className="icon-button" aria-label={`Hapus ${task.id}`} onClick={() => ask({ title: `Hapus ${task.id}?`, body: `"${task.title}" dihapus dari daftar tugas. Catatan di Aktivitas tetap ada.`, action: 'Hapus tugas', run: () => commit(removeTask(ws, task.id)) })}><Trash2 size={15} /></button>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="empty">{ws.tasks.length ? 'Tidak ada tugas yang cocok dengan filter.' : 'Belum ada tugas.'}</p>}
      </section>
    </>
  );
}

function OfficePage({ ws, go }: PageProps) {
  const presence = officePresence(ws);
  const zones: OfficeZone[] = ['desk', 'review', 'lounge'];
  return (
    <>
      <PageHead title="Kantor" note="Posisi agent mengikuti status tugasnya. Ubah status di menu Tugas untuk memindahkan agent." />
      {presence.length ? (
        <div className="office">
          {zones.map(zone => {
            const seats = presence.filter(entry => entry.zone === zone);
            return (
              <section className={`zone zone-${zone}`} key={zone} aria-label={zoneLabels[zone]}>
                <h2>{zoneLabels[zone]} <span className="count">{seats.length}</span></h2>
                <p className="form-note">{zoneNotes[zone]}</p>
                {seats.length ? (
                  <ul className="seats">
                    {seats.map(({ agent, activity, task }) => (
                      <li key={agent.id}>
                        <Figure zone={zone} color={agent.color} />
                        <strong>{agent.name}</strong>
                        <span className={`badge ${activity}`}>{activityLabels[activity]}</span>
                        {task && <small>{task.id} · {task.title}</small>}
                      </li>
                    ))}
                  </ul>
                ) : <p className="zone-empty">Kosong</p>}
              </section>
            );
          })}
        </div>
      ) : (
        <section className="panel">
          <p className="empty">Kantor masih kosong. Tambah agent untuk melihatnya di sini.</p>
          <div className="panel-body"><button className="secondary" onClick={() => go('agents')}>Buka Agent</button></div>
        </section>
      )}
    </>
  );
}

function VirtualOfficePage({ ws, go }: PageProps) {
  const presence = officePresence(ws);
  const zones: OfficeZone[] = ['desk', 'review', 'lounge'];
  return (
    <>
      <PageHead title="Virtual Office" note="Papan tim per ruang untuk melihat peran, status, dan tugas tiap agent. Untuk denah visualnya, buka menu Kantor.">
        {presence.length > 0 && <button className="secondary" onClick={() => go('tasks')}>Buka Tugas</button>}
      </PageHead>
      {presence.length ? (
        <div className="vo-board">
          {zones.map(zone => {
            const seats = presence.filter(entry => entry.zone === zone);
            return (
              <section className={`panel vo-zone vo-zone-${zone}`} key={zone} aria-label={zoneLabels[zone]}>
                <div className="panel-head split">
                  <h2>{zoneLabels[zone]}</h2>
                  <span className="count">{seats.length} agent</span>
                </div>
                <p className="form-note vo-note">{zoneNotes[zone]}</p>
                {seats.length ? (
                  <ul className="vo-list">
                    {seats.map(({ agent, activity, task }) => (
                      <li className="vo-card" key={agent.id}>
                        <div className="vo-person">
                          <Avatar agent={agent} />
                          <div className="row-main">
                            <strong>{agent.name}</strong>
                            <span>{agent.role || 'Peran belum diisi'}</span>
                          </div>
                          <span className={`badge ${activity}`}>{activityLabels[activity]}</span>
                        </div>
                        {task ? (
                          <div className="vo-task">
                            <small>{task.id} · {statusLabels[task.status]}</small>
                            <span>{task.title}</span>
                          </div>
                        ) : <p className="vo-idle">Belum ada tugas terbuka.</p>}
                      </li>
                    ))}
                  </ul>
                ) : <p className="zone-empty">Kosong</p>}
              </section>
            );
          })}
        </div>
      ) : (
        <section className="panel">
          <p className="empty">Virtual Office masih kosong. Tambah agent untuk melihat papan tim di sini.</p>
          <div className="panel-body"><button className="secondary" onClick={() => go('agents')}>Buka Agent</button></div>
        </section>
      )}
    </>
  );
}

function ActivityPage({ ws }: PageProps) {
  return (
    <>
      <PageHead title="Aktivitas" note={`${LIMITS.events} perubahan terakhir, yang terbaru di atas.`} />
      <section className="panel">
        {ws.events.length ? <EventList events={ws.events} /> : <p className="empty">Belum ada aktivitas.</p>}
      </section>
    </>
  );
}

function GuidePage({ ws, ask, replace }: PageProps & { replace: (next: Workspace) => void }) {
  const [message, setMessage] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  function exportData() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(ws, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'brother-orchestrator.json';
    link.click();
    URL.revokeObjectURL(url);
    setMessage('Berkas cadangan dibuat. Simpan di tempat yang aman.');
  }
  async function importData(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const parsed = file.size > 2_000_000 ? null : parseWorkspace(await file.text().catch(() => null));
    if (!parsed) {
      setMessage('Berkas tidak dikenali sebagai cadangan Brother Orchestrator. Data kamu tidak diubah.');
      return;
    }
    ask({
      title: 'Ganti data dengan isi berkas?',
      body: `Berkas berisi ${parsed.agents.length} agent, ${parsed.projects.length} proyek, dan ${parsed.tasks.length} tugas, dengan batas ${parsed.settings.agentLimit} agent. Data dan pengaturan di browser ini akan diganti seluruhnya.`,
      action: 'Ganti data',
      run: () => { replace(parsed); setMessage('Data dari berkas sudah dimuat.'); },
    });
  }

  return (
    <>
      <PageHead title="Panduan" note="Cara memakai Brother Orchestrator dan mengelola data kamu." />
      <section className="panel">
        <h2 className="panel-head">Isi tiap menu</h2>
        <ul className="rows">
          {navItems.map(item => (
            <li className="row" key={item.id}>
              <item.icon size={17} aria-hidden="true" />
              <div className="row-main">
                <strong>{item.label}</strong>
                <span>{item.note}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="panel">
        <h2 className="panel-head">Langkah setup</h2>
        <ol className="guide-steps">
          <li>Buka menu Agent, lalu tambah agent yang kamu pakai beserta peran dan label sumber AI-nya.</li>
          <li>Buka menu Tugas, buat minimal satu proyek.</li>
          <li>Buat tugas, pilih proyek dan agent penanggung jawabnya.</li>
          <li>Tekan Mulai saat agent mengerjakan, lalu Ajukan review saat hasilnya siap.</li>
          <li>Periksa hasilnya, lalu Setujui atau Minta revisi dari Ringkasan atau Tugas.</li>
          <li>Pantau posisi tim di Virtual Office atau denahnya di Kantor.</li>
          <li>Ekspor data secara berkala sebagai cadangan.</li>
        </ol>
      </section>
      <section className="panel">
        <h2 className="panel-head">Data kamu</h2>
        <div className="panel-body">
          <p>Semua data tersimpan di browser ini saja dan tidak dikirim ke server mana pun. Membersihkan data browser atau pindah perangkat akan menghilangkannya, jadi simpan cadangan lewat ekspor.</p>
          <div className="form-actions">
            <button className="secondary" onClick={exportData}><Download size={15} />Ekspor JSON</button>
            <button className="secondary" onClick={() => fileInput.current?.click()}><Upload size={15} />Impor JSON</button>
            <input ref={fileInput} className="sr-only" type="file" accept="application/json,.json" tabIndex={-1} aria-label="Berkas cadangan JSON" onChange={importData} />
            <button className="ghost danger" disabled={ws.seq === 0} onClick={() => ask({ title: 'Hapus semua data?', body: 'Semua agent, proyek, tugas, dan aktivitas di browser ini dihapus. Batas agent kembali ke 12, tema ke Terang, dan aturan token ke nilai awal. Tindakan ini tidak bisa dibatalkan.', action: 'Hapus semua', run: () => { replace(makeWorkspace()); setMessage('Semua data sudah dihapus.'); } })}><Trash2 size={15} />Hapus semua data</button>
          </div>
          {message && <p className="form-note" role="status">{message}</p>}
        </div>
      </section>
      <section className="panel">
        <h2 className="panel-head">Yang perlu kamu tahu</h2>
        <div className="panel-body">
          <p>Brother Orchestrator mencatat dan menampilkan pekerjaan tim agent kamu. Aplikasi ini tidak menjalankan AI: status tugas digerakkan oleh kamu, dan tombol Setujui hanya mengubah status di sini.</p>
          <p>Aturan saat token hampir habis di menu Pengaturan baru berupa kebijakan yang disimpan. Template ini belum membaca pemakaian token dan belum menghentikan agent; runtime yang kamu hubungkan nanti yang menjalankan kebijakan itu.</p>
          <p>Tidak ada formulir API key. Jangan menaruh API key, token, atau kata sandi di kolom mana pun. Cara menghubungkan runtime agent kamu sendiri dijelaskan di berkas README.</p>
        </div>
      </section>
    </>
  );
}

function SettingsPage({ ws, commit, go, saveFailed }: PageProps) {
  const [draft, setDraft] = useState<WorkspaceSettings>(ws.settings);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const dirty = draft.agentLimit !== ws.settings.agentLimit || draft.theme !== ws.settings.theme || draft.tokenGuard.remainingPercent !== ws.settings.tokenGuard.remainingPercent || draft.tokenGuard.action !== ws.settings.tokenGuard.action;

  function change(next: Partial<WorkspaceSettings>) {
    setDraft(current => ({ ...current, ...next }));
    setError('');
    setMessage('');
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!commit(updateSettings(ws, draft))) {
      setError('Pengaturan belum berubah atau tidak dapat dipakai. Periksa pilihan lalu coba lagi.');
      return;
    }
    setError('');
    setMessage('Pengaturan diterapkan.');
  }

  return (
    <>
      <PageHead title="Pengaturan" note="Atur kapasitas agent, tampilan, dan aturan token untuk ruang kerja ini." />
      <form className="panel form settings-form" onSubmit={submit}>
        <fieldset className="setting-group">
          <legend>Kapasitas agent</legend>
          <p className="form-note">{ws.agents.length} agent terdaftar · batas saat ini {ws.settings.agentLimit}.</p>
          <div className="choice-grid four">
            {agentLimitOptions.map(option => {
              const tooSmall = option < ws.agents.length;
              return (
                <label className={`choice${tooSmall ? ' is-disabled' : ''}`} key={option}>
                  <input type="radio" name="agentLimit" value={option} checked={draft.agentLimit === option} disabled={tooSmall} onChange={() => change({ agentLimit: option })} />
                  <span className="choice-copy"><strong>{option}</strong><small>{tooSmall ? 'Terlalu kecil' : 'agent'}</small></span>
                </label>
              );
            })}
          </div>
          <p className="form-note">{ws.agents.length > 0 ? `Ada ${ws.agents.length} agent terdaftar, jadi pilihan yang lebih kecil dinonaktifkan.` : 'Belum ada agent terdaftar.'} Mengubah batas tidak menghapus agent atau tugas.</p>
        </fieldset>

        <fieldset className="setting-group">
          <legend>Tampilan</legend>
          <p className="form-note">Tema berlaku untuk seluruh ruang kerja setelah pengaturan disimpan.</p>
          <div className="choice-grid two">
            {themes.map(theme => (
              <label className="choice" key={theme}>
                <input type="radio" name="theme" value={theme} checked={draft.theme === theme} onChange={() => change({ theme: theme as Theme })} />
                <span className="choice-copy"><strong>{themeLabels[theme]}</strong><small>{theme === 'light' ? 'Latar terang' : 'Latar gelap'}</small></span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="setting-group">
          <legend>Batas pengerjaan token</legend>
          <p className="form-note" id="token-note">Aturan ini disimpan sebagai kebijakan untuk runtime agent yang nanti dihubungkan. Template ini belum membaca pemakaian token dan belum bisa menghentikan agent sungguhan.</p>
          <label className="capacity-field">Sisa token saat aturan aktif
            <select value={draft.tokenGuard.remainingPercent} aria-describedby="token-note" onChange={event => change({ tokenGuard: { ...draft.tokenGuard, remainingPercent: Number(event.target.value) as TokenThreshold } })}>
              {tokenThresholds.map(value => <option key={value} value={value}>Sisa {value}%</option>)}
            </select>
          </label>
          <div className="field-block">
            <p className="field-label" id="token-action-label">Aksi saat token hampir habis</p>
            <div className="choice-grid three" role="radiogroup" aria-labelledby="token-action-label">
              {tokenActions.map(action => (
                <label className="choice" key={action}>
                  <input type="radio" name="tokenAction" value={action} checked={draft.tokenGuard.action === action} onChange={() => change({ tokenGuard: { ...draft.tokenGuard, action: action as TokenAction } })} />
                  <span className="choice-copy"><strong>{tokenActionLabels[action]}</strong><small>{tokenActionNotes[action]}</small></span>
                </label>
              ))}
            </div>
          </div>
        </fieldset>

        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="primary" type="submit" disabled={!dirty}>Simpan pengaturan</button>
          <button className="secondary" type="button" onClick={() => go('agents')}>Buka Agent</button>
        </div>
        {message && (saveFailed
          ? <p className="form-error" role="alert">Perubahan tampil di layar, tetapi gagal disimpan di browser. Ekspor data dari menu Panduan supaya tidak hilang.</p>
          : <p className="form-note" role="status">{message}</p>)}
        <p className="form-note">Pengaturan tersimpan di browser ini dan ikut dalam ekspor JSON. Semua pengaturan kembali ke nilai awal saat data dihapus.</p>
      </form>
    </>
  );
}

export default function App() {
  const [stored] = useState(readStored);
  const [ws, setWs] = useState(stored.workspace);
  const [page, setPage] = useState<Page>('overview');
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const main = useRef<HTMLElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = ws.settings.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', ws.settings.theme === 'dark' ? '#101619' : '#f5f7f8');
  }, [ws.settings.theme]);

  // Nothing is written until the first change, so unreadable saved data is not overwritten just by opening the app.
  useEffect(() => {
    if (ws === stored.workspace) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ws));
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }, [ws, stored]);

  useEffect(() => {
    if (!confirm) return;
    dialog.current?.showModal();
    cancel.current?.focus();
  }, [confirm]);

  const commit = (next: Workspace) => {
    if (next === ws) return false;
    setWs(next);
    return true;
  };
  const go = (next: Page) => {
    setPage(next);
    main.current?.focus();
    window.scrollTo(0, 0);
  };
  const props: PageProps = { ws, commit, ask: setConfirm, go, saveFailed };
  const reviewCount = summarize(ws).review;

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">B</span>
          <div>
            <strong>Brother Orchestrator</strong>
            <small>Ruang kendali agent</small>
          </div>
        </div>
        <nav aria-label="Menu utama">
          {navItems.map(item => (
            <button key={item.id} aria-current={page === item.id ? 'page' : undefined} onClick={() => go(item.id)}>
              <item.icon size={17} aria-hidden="true" />
              {item.label}
              {item.id === 'tasks' && reviewCount > 0 && <span className="nav-count">{reviewCount}<span className="sr-only"> butuh review</span></span>}
            </button>
          ))}
        </nav>
        <p className="sidebar-note">Data tersimpan di browser ini saja.</p>
      </aside>
      <main ref={main} tabIndex={-1}>
        {stored.unreadable && ws === stored.workspace && <p className="banner" role="alert">Data tersimpan di browser ini tidak bisa dibaca, jadi ruang kerja dibuka kosong. Data lama baru tertimpa setelah kamu membuat perubahan.</p>}
        {saveFailed && <p className="banner" role="alert">Perubahan terakhir gagal disimpan di browser. Ekspor data dari menu Panduan supaya tidak hilang.</p>}
        {page === 'overview' && <OverviewPage {...props} />}
        {page === 'agents' && <AgentsPage {...props} />}
        {page === 'tasks' && <TasksPage {...props} />}
        {page === 'virtual-office' && <VirtualOfficePage {...props} />}
        {page === 'office' && <OfficePage {...props} />}
        {page === 'activity' && <ActivityPage {...props} />}
        {page === 'guide' && <GuidePage {...props} replace={setWs} />}
        {page === 'settings' && <SettingsPage {...props} />}
      </main>
      {confirm && (
        <dialog ref={dialog} aria-labelledby="confirm-title" onClose={() => setConfirm(null)}>
          <h2 id="confirm-title">{confirm.title}</h2>
          <p>{confirm.body}</p>
          <div className="form-actions">
            <button className="primary danger" onClick={() => { confirm.run(); dialog.current?.close(); }}>{confirm.action}</button>
            <button className="secondary" ref={cancel} onClick={() => dialog.current?.close()}>Batal</button>
          </div>
        </dialog>
      )}
    </div>
  );
}
