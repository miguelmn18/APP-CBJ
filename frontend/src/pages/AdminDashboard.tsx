import { useEffect, useState } from "react";
import {
  Search, LogOut, FileText, Clock3, Users, CheckCircle2, ExternalLink,
  Plus, X, UserPlus, ShieldCheck, UserCog, KeyRound, ChevronLeft, ChevronRight,
  Menu, BarChart3, LayoutDashboard, RefreshCw
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { statusLabels, type RequestStatus } from "../types";

type Role = "BOSS" | "STAFF";
type Dashboard = {
  total: number; received: number; pending: number; inReview: number;
  contacted: number; completed: number; documents: number; role: Role; scope: string;
};
type RequestItem = {
  id: string; fullName: string; phone: string; status: RequestStatus;
  receivedAt: string; contactDueAt: string;
  documents: Array<{ id: string; originalName: string; status: string; documentType: { name: string } }>;
};
type RequestPage = { items: RequestItem[]; total: number; page: number; limit: number; pages: number };
type Detail = Omit<RequestItem, "documents"> & {
  notes?: string;
  documents: Array<{ id: string; name: string; originalName: string; status: string; uploadedAt: string; viewUrl: string }>;
};
type AdminUser = {
  id: string; name: string; email: string; phone: string; role: Role; active: boolean;
  phoneVerifiedAt: string | null; mustChangePassword: boolean; createdAt: string; createdByName?: string;
};
type Me = { id: string; name: string; email: string; phone: string; role: Role; mustChangePassword: boolean };
type FunnelDay = { day: string; entries: number; documentsStarted: number; completed: number };
type Funnel = { entries: number; documentsStarted: number; completed: number; daily: FunnelDay[] };
const token = () => sessionStorage.getItem("adminToken") || "";

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [me, setMe] = useState<Me | null>(null);
  const [stats, setStats] = useState<Dashboard | null>(null);
  const [items, setItems] = useState<RequestItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Detail | null>(null);
  const [types, setTypes] = useState<any[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [showTypes, setShowTypes] = useState(false);
  const [showUsers, setShowUsers] = useState(false);
  const [newType, setNewType] = useState("");
  const [userForm, setUserForm] = useState({ name: "", email: "", phone: "+55", password: "" });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeTab, setActiveTab] = useState<"requests" | "analytics">("requests");
  const [menuOpen, setMenuOpen] = useState(false);
  const [funnel, setFunnel] = useState<Funnel | null>(null);
  const [loading, setLoading] = useState(false);
  const isBoss = me?.role === "BOSS";

  async function loadFunnel() {
    const result = await api<Funnel>("/admin/analytics/funnel", {}, token());
    setFunnel(result);
  }

  async function loadRequests() {
    const result = await api<RequestPage>(
      `/admin/requests?q=${encodeURIComponent(query)}&page=${page}&limit=25`, {}, token()
    );
    setItems(result.items); setTotal(result.total); setPages(Math.max(1, result.pages));
  }

  async function load() {
    try {
      setError("");
      const profile = await api<Me>("/admin/me", {}, token());
      setMe(profile);
      const [dashboard] = await Promise.all([
        api<Dashboard>("/admin/dashboard", {}, token()),
        loadRequests()
      ]);
      setStats(dashboard);
      if (profile.role === "BOSS") {
        const [u, t, analytics] = await Promise.all([
          api<AdminUser[]>("/admin/users", {}, token()),
          api<any[]>("/admin/document-types", {}, token()),
          api<Funnel>("/admin/analytics/funnel", {}, token())
        ]);
        setUsers(u); setTypes(t); setFunnel(analytics);
      } else {
        setUsers([]); setTypes([]); setFunnel(null);
        setActiveTab("requests");
      }
    } catch (e: any) {
      setError(e.message);
      if (e.message.toLowerCase().includes("sessão") || e.message.toLowerCase().includes("autenticação")) {
        sessionStorage.clear(); navigate("/admin");
      }
    }
  }

  useEffect(() => {
    if (!token()) navigate("/admin");
    else void load();
  }, []);

  useEffect(() => {
    if (!me) return;
    const timer = window.setTimeout(() => {
      setPage(1);
      void loadRequests().catch((e: any) => setError(e.message));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!me) return;
    void loadRequests().catch((e: any) => setError(e.message));
  }, [page]);

  async function openRequest(id: string) {
    try { setSelected(await api<Detail>(`/admin/requests/${id}`, {}, token())); }
    catch (e: any) { setError(e.message); }
  }

  async function changeStatus(status: RequestStatus) {
    if (!selected) return;
    try {
      await api(`/admin/requests/${selected.id}/status`, {
        method: "PATCH", body: JSON.stringify({ status })
      }, token());
      await openRequest(selected.id);
      await load();
      setNotice("Situação atualizada.");
    } catch (e: any) { setError(e.message); }
  }

  async function addType() {
    if (!newType.trim() || !isBoss) return;
    try {
      await api("/admin/document-types", {
        method: "POST", body: JSON.stringify({ name: newType, required: true })
      }, token());
      setNewType(""); await load();
    } catch (e: any) { setError(e.message); }
  }

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/admin/users", { method: "POST", body: JSON.stringify(userForm) }, token());
      setUserForm({ name: "", email: "", phone: "+55", password: "" });
      setNotice("Conta criada. O usuário poderá entrar com o e-mail e a senha inicial.");
      await load();
    } catch (e: any) { setError(e.message); }
  }

  async function toggleUser(user: AdminUser) {
    try {
      await api(`/admin/users/${user.id}/active`, {
        method: "PATCH", body: JSON.stringify({ active: !user.active })
      }, token());
      await load();
    } catch (e: any) { setError(e.message); }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/admin/me/password", { method: "PATCH", body: JSON.stringify(passwordForm) }, token());
      sessionStorage.clear();
      navigate("/admin");
    } catch (e: any) { setError(e.message); }
  }

  async function logout() {
    try { await api("/admin/logout", { method: "POST" }, token()); } catch {}
    sessionStorage.clear();
    navigate("/admin");
  }

  return <main className="dashboard-shell">
    <header className="dashboard-top">
      <div className="dashboard-heading-group">
        <button
          className="dashboard-menu-button"
          type="button"
          aria-label="Abrir menu de navegação"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(v => !v)}
        >
          <Menu size={21}/>
        </button>
        <div>
          <span className="eyebrow">PAINEL DE CONTROLE · {me?.role === "BOSS" ? "USUÁRIO-CHEFE" : "OPERADOR"}</span>
          <h1>{activeTab === "analytics" ? "Acompanhamento" : "Solicitações"}</h1>
          <p>Olá, {me?.name || sessionStorage.getItem("adminName") || "administrador"}.</p>
        </div>
      </div>
      <button className="logout-button" onClick={logout}><LogOut size={17}/> Sair</button>
    </header>

    {menuOpen && <div className="admin-nav-backdrop" onClick={() => setMenuOpen(false)}>
      <aside className="admin-mobile-nav" onClick={e => e.stopPropagation()}>
        <div className="admin-nav-head">
          <div><b>CBJLAJE+</b><small>Menu administrativo</small></div>
          <button className="icon-button" onClick={() => setMenuOpen(false)} aria-label="Fechar menu"><X/></button>
        </div>
        <button
          className={`admin-nav-item ${activeTab === "requests" ? "active" : ""}`}
          onClick={() => { setActiveTab("requests"); setMenuOpen(false); }}
        >
          <LayoutDashboard size={18}/> Documentos dos clientes
        </button>
        {isBoss && <button
          className={`admin-nav-item ${activeTab === "analytics" ? "active" : ""}`}
          onClick={() => { setActiveTab("analytics"); setMenuOpen(false); void loadFunnel().catch((e: any) => setError(e.message)); }}
        >
          <BarChart3 size={18}/> Acompanhamento de clientes
        </button>}
        <div className="admin-nav-foot">Acesso: {isBoss ? "Usuário-chefe" : "Operador"}</div>
      </aside>
    </div>}

    {me?.mustChangePassword && <section className="requests-panel security-panel">
      <div className="panel-heading"><div><h2><KeyRound size={17}/> Troca de senha obrigatória</h2><p>Defina uma senha pessoal antes de continuar.</p></div></div>
      <form className="user-form-grid" onSubmit={changePassword}>
        <label className="field-label">Senha inicial<input type="password" value={passwordForm.currentPassword} onChange={e => setPasswordForm(v => ({ ...v, currentPassword: e.target.value }))} required autoComplete="current-password"/></label>
        <label className="field-label">Nova senha (mínimo 12 caracteres)<input type="password" minLength={12} value={passwordForm.newPassword} onChange={e => setPasswordForm(v => ({ ...v, newPassword: e.target.value }))} required autoComplete="new-password"/></label>
        <button className="primary-button full">Alterar senha e entrar novamente</button>
      </form>
    </section>}

    {activeTab === "requests" && <>
    {stats && <section className="stats-grid">
      <Stat icon={<Users/>} label="Interessados" value={stats.total}/>
      <Stat icon={<FileText/>} label="Documentos" value={stats.documents}/>
      <Stat icon={<Clock3/>} label="Aguardando análise" value={stats.received + stats.pending}/>
      <Stat icon={<CheckCircle2/>} label="Concluídas" value={stats.completed}/>
    </section>}

    {me?.role === "STAFF" && <div className="scope-notice"><ShieldCheck size={16}/> Seu acesso mostra somente solicitações recebidas nas últimas 168 horas.</div>}
    {me?.role === "BOSS" && <div className="scope-notice"><ShieldCheck size={16}/> Acesso de usuário-chefe: histórico completo e gestão das contas administrativas.</div>}
    {error && <div className="error-banner">{error}</div>}
    {notice && <div className="success-detail"><CheckCircle2 size={16}/>{notice}<button onClick={() => setNotice("")}>Fechar</button></div>}

    <section className="requests-panel">
      <div className="panel-heading">
        <div><h2>Solicitações recebidas</h2><p>{isBoss ? "Histórico completo de clientes." : "Somente os últimos sete dias."} {total} registro(s).</p></div>
        {isBoss && <div className="admin-actions">
          <button className="outline-button" onClick={() => { setShowUsers(v => !v); setShowTypes(false); }}><UserCog size={16}/> Usuários</button>
          <button className="outline-button" onClick={() => { setShowTypes(v => !v); setShowUsers(false); }}><Plus size={16}/> Documentos</button>
        </div>}
      </div>
      <div className="search-box"><Search size={18}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar por nome ou telefone"/></div>
      <div className="request-list">
        {items.map(item => <button className="request-row" key={item.id} onClick={() => openRequest(item.id)}>
          <span className="avatar">{item.fullName.slice(0,1).toUpperCase()}</span>
          <span className="request-main"><b>{item.fullName}</b><small>{item.phone} · {item.documents.length} documento(s) · {new Date(item.receivedAt).toLocaleDateString("pt-BR")}</small></span>
          <span className={`status-pill ${item.status.toLowerCase()}`}>{statusLabels[item.status]}</span><ExternalLink size={16}/>
        </button>)}
        {!items.length && <div className="empty-state">Nenhuma solicitação encontrada neste período.</div>}
      </div>
      <div className="pagination">
        <span>{total} registro(s) · Página {page} de {pages}</span>
        <div>
          <button className="icon-button" disabled={page <= 1} onClick={() => setPage(v => Math.max(1, v - 1))}><ChevronLeft/></button>
          <button className="icon-button" disabled={page >= pages} onClick={() => setPage(v => Math.min(pages, v + 1))}><ChevronRight/></button>
        </div>
      </div>
    </section>

    {showUsers && isBoss && <section className="requests-panel type-panel">
      <div className="panel-heading"><div><h2><UserPlus size={18}/> Criar usuário operador</h2><p>Somente o usuário-chefe pode criar e bloquear contas.</p></div><button className="icon-button" onClick={() => setShowUsers(false)}><X/></button></div>
      <form className="user-form-grid" onSubmit={createUser}>
        <label className="field-label">Nome completo<input value={userForm.name} onChange={e => setUserForm(v => ({ ...v, name: e.target.value }))} required minLength={2}/></label>
        <label className="field-label">E-mail de acesso<input type="email" value={userForm.email} onChange={e => setUserForm(v => ({ ...v, email: e.target.value }))} required/></label>
        <label className="field-label">Telefone com DDD<input value={userForm.phone} onChange={e => setUserForm(v => ({ ...v, phone: e.target.value }))} placeholder="+5583999999999" required/></label>
        <label className="field-label">Senha inicial (mínimo 12 caracteres)<input type="password" minLength={12} value={userForm.password} onChange={e => setUserForm(v => ({ ...v, password: e.target.value }))} required autoComplete="new-password"/></label>
        <button className="primary-button full"><Plus size={16}/> Criar conta de operador</button>
      </form>
      <h3 className="subsection-title">Contas cadastradas</h3>
      {users.map(user => <div className="admin-user-row" key={user.id}>
        <div className="admin-user-avatar"><Users size={17}/></div>
        <div className="admin-user-info"><b>{user.name}</b><small>{user.email} · {user.phone}</small><small>{user.phoneVerifiedAt ? "Telefone cadastrado" : "Conta administrativa ativa"}</small></div>
        <span className={`user-state ${user.active ? "active" : "inactive"}`}>{user.active ? "Ativo" : "Bloqueado"}</span>
        <button className="outline-button" disabled={user.role === "BOSS"} onClick={() => toggleUser(user)}>{user.active ? "Bloquear" : "Ativar"}</button>
      </div>)}
    </section>}

    {showTypes && isBoss && <section className="requests-panel type-panel">
      <div className="panel-heading"><h2>Tipos de documentos</h2><button className="icon-button" onClick={() => setShowTypes(false)}><X/></button></div>
      <div className="type-add"><input value={newType} onChange={e => setNewType(e.target.value)} placeholder="Nome do novo documento"/><button className="primary-button" onClick={addType}>Adicionar</button></div>
      {types.map(t => <div className="type-row" key={t.id}><span>{t.name}</span><small>{t.active ? "Ativo" : "Inativo"} · {t.required ? "Obrigatório" : "Opcional"}</small></div>)}
    </section>}

    </>}

    {activeTab === "analytics" && isBoss && <section className="requests-panel funnel-panel">
      <div className="panel-heading">
        <div>
          <h2><BarChart3 size={18}/> Funil de entrada dos clientes</h2>
          <p>Contagem de sessões únicas no fluxo público. Os dados são registrados no PostgreSQL.</p>
        </div>
        <button className="outline-button" onClick={() => loadFunnel().catch((e: any) => setError(e.message))}>
          <RefreshCw size={15}/> Atualizar
        </button>
      </div>

      {funnel ? <>
        <div className="funnel-stats">
          <article className="funnel-stat"><span>Entraram no sistema</span><strong>{funnel.entries}</strong><small>Acessaram a tela de solicitação</small></article>
          <article className="funnel-stat"><span>Iniciaram documentos</span><strong>{funnel.documentsStarted}</strong><small>Avançaram para a etapa de documentos</small></article>
          <article className="funnel-stat"><span>Finalizaram o envio</span><strong>{funnel.completed}</strong><small>Solicitação gravada com sucesso</small></article>
        </div>
        <div className="funnel-conversion">
          <div><span>Conversão de entrada para início dos documentos</span><b>{funnel.entries ? Math.round(funnel.documentsStarted / funnel.entries * 100) : 0}%</b></div>
          <div><span>Conversão de entrada para envio concluído</span><b>{funnel.entries ? Math.round(funnel.completed / funnel.entries * 100) : 0}%</b></div>
        </div>
        <div className="funnel-history">
          <h3>Atividade diária · últimos 30 dias</h3>
          {funnel.daily.length ? <div className="funnel-table-wrap">
            <table className="funnel-table">
              <thead><tr><th>Data</th><th>Entradas</th><th>Iniciaram</th><th>Concluíram</th></tr></thead>
              <tbody>{funnel.daily.map(day => <tr key={day.day}>
                <td>{new Date(`${day.day}T12:00:00`).toLocaleDateString("pt-BR")}</td>
                <td>{day.entries}</td><td>{day.documentsStarted}</td><td>{day.completed}</td>
              </tr>)}</tbody>
            </table>
          </div> : <div className="empty-state">Ainda não há eventos registrados no período.</div>}
        </div>
        <p className="funnel-privacy"><ShieldCheck size={15}/> O acompanhamento registra apenas um identificador aleatório por sessão e os horários dos eventos. Não registra nome, telefone ou conteúdo dos documentos.</p>
      </> : <div className="empty-state">Carregando métricas...</div>}
    </section>}

    {selected && <div className="modal-backdrop" onClick={() => setSelected(null)}>
      <section className="detail-modal" onClick={e => e.stopPropagation()}>
        <div className="modal-head"><div><span className="eyebrow">DETALHES DA SOLICITAÇÃO</span><h2>{selected.fullName}</h2></div><button className="icon-button" onClick={() => setSelected(null)}><X/></button></div>
        <p>{selected.phone}</p>
        <div className="detail-meta"><span>Recebido: {new Date(selected.receivedAt).toLocaleString("pt-BR")}</span><span>Prazo: {new Date(selected.contactDueAt).toLocaleString("pt-BR")}</span></div>
        <h3>Documentos enviados</h3>
        {selected.documents.map(d => <a className="file-link" key={d.id} href={d.viewUrl} target="_blank" rel="noreferrer"><FileText size={18}/><span><b>{d.name}</b><small>{d.originalName}</small></span><ExternalLink size={16}/></a>)}
        <label className="field-label">Atualizar situação
          <select value={selected.status} onChange={e => changeStatus(e.target.value as RequestStatus)}>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </label>
        <p className="secure-note">Os links dos documentos expiram após 3 minutos. O servidor valida novamente a permissão antes de emitir cada link.</p>
      </section>
    </div>}
  </main>;
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return <article className="stat-card"><span>{icon}</span><small>{label}</small><strong>{value}</strong></article>;
}
