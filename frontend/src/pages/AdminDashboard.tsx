import { useEffect, useRef, useState } from "react";
import {
  Search, LogOut, FileText, Clock3, Users, CheckCircle2, ExternalLink,
  Plus, X, UserPlus, ShieldCheck, UserCog, KeyRound, ChevronLeft, ChevronRight,
  Menu, BarChart3, LayoutDashboard, RefreshCw, MessageCircle, BadgeCheck, Settings, CheckCheck, Trash2, SlidersHorizontal, UserRound
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { statusLabels, statusGroups, selectableStatuses, whatsappStatuses, type RequestStatus, type StatusGroupKey } from "../types";
import { getAdminToken, getAdminValue, clearAdminSession } from "../session";

type Role = "BOSS" | "STAFF";
type DocOwner = "HOLDER" | "SPOUSE";
type MaritalStatus = "SINGLE" | "MARRIED";
type Dashboard = {
  total: number; received: number; pending: number; inReview: number;
  contacted: number; completed: number; documents: number; role: Role; scope: string;
};
type RequestItem = {
  id: string; fullName: string; phone: string; status: RequestStatus;
  receivedAt: string; contactDueAt: string;
  acquisitionType: "FINANCING" | "CONSORTIUM" | null;
  houseStandard: "BASIC" | "STANDARD" | "HIGH_STANDARD" | null;
  maritalStatus?: MaritalStatus | null;
  spouseName?: string | null;
  spousePhone?: string | null;
  documents: Array<{ id: string; originalName: string; status: string; isVerified?: boolean; owner?: DocOwner; documentType: { name: string } }>;
};
type RequestPage = { items: RequestItem[]; total: number; page: number; limit: number; pages: number; counts?: Record<string, number> };
type Detail = Omit<RequestItem, "documents"> & {
  notes?: string;
  documents: Array<{ id: string; name: string; originalName: string; status: string; mimeType: string; isVerified: boolean; verifiedAt?: string | null; uploadedAt: string; viewUrl: string; owner?: DocOwner }>;
};
type AdminUser = {
  id: string; name: string; email: string; phone: string; cpf?: string; state?: string; city?: string;
  street?: string; addressComplement?: string; role: Role; active: boolean;
  phoneVerifiedAt: string | null; mustChangePassword: boolean; createdAt: string; createdByName?: string;
};
type MonitoringSummary = { online: Array<{id:string;name:string;email:string;role:Role;lastSeenAt:string;sessionStartedAt:string}>; today: {total:number;logins:number;navigations:number;accountChanges:number;recordChanges:number} };
type Activity = {id:string;action:string;entityId:string|null;details:Record<string,unknown>;ip:string|null;userAgent:string|null;route:string|null;createdAt:string};
type ActivityPage = {user:{id:string;name:string;email:string};items:Activity[];total:number;page:number;limit:number};
type Me = { id: string; name: string; email: string; phone: string; role: Role; mustChangePassword: boolean };
type FunnelDay = { day: string; entries: number; documentsStarted: number; completed: number };
type Funnel = { entries: number; documentsStarted: number; completed: number; daily: FunnelDay[] };
type WhatsAppSettings = { phone: string; message: string };
const token = getAdminToken;
const DEFAULT_WHATSAPP_MESSAGE = "Olá, {{nome}}! Aqui é da Casa da Laje. Sua documentação foi conferida e gostaríamos de conversar sobre o resultado da análise da sua solicitação.";

function fillWhatsAppMessage(template: string, item: { fullName: string; phone: string; status: RequestStatus; acquisitionType: "FINANCING" | "CONSORTIUM" | null }) {
  return template
    .replace(/{{\s*nome\s*}}/gi, item.fullName)
    .replace(/{{\s*telefone\s*}}/gi, item.phone)
    .replace(/{{\s*prazo\s*}}/gi, "48 horas")
    .replace(/{{\s*resultado\s*}}/gi, item.status === "REJECTED" ? "não aprovada" : "aprovada")
    .replace(/{{\s*modalidade\s*}}/gi, item.acquisitionType === "FINANCING" ? "Casa financiada" : "Casa por consórcio");
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [me, setMe] = useState<Me | null>(null);
  const [stats, setStats] = useState<Dashboard | null>(null);
  const [items, setItems] = useState<RequestItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<StatusGroupKey>("received");
  const [acqFilter, setAcqFilter] = useState("");
  const [stdFilter, setStdFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [waTargetId, setWaTargetId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false); // só afeta o layout mobile
  const listSeq = useRef(0);
  const [selected, setSelected] = useState<Detail | null>(null);
  const [reviewOwner, setReviewOwner] = useState<DocOwner | null>(null); // quem está com os documentos abertos (só para casados)
  const [types, setTypes] = useState<any[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [showTypes, setShowTypes] = useState(false);
  const [showUsers, setShowUsers] = useState(false);
  const [newType, setNewType] = useState("");
  const [userForm, setUserForm] = useState({ firstName: "", lastName: "", cpf: "", phone: "+55", state: "", city: "", street: "", addressComplement: "" });
  const [createdCredentials, setCreatedCredentials] = useState<{email:string;password:string}|null>(null);
  const [monitoring, setMonitoring] = useState<MonitoringSummary|null>(null);
  const [activityUser, setActivityUser] = useState<ActivityPage|null>(null);
  const [activeTab, setActiveTab] = useState<"requests" | "analytics" | "monitoring" | "whatsapp">("requests");
  const [whatsAppSettings, setWhatsAppSettings] = useState<WhatsAppSettings>({ phone: "", message: DEFAULT_WHATSAPP_MESSAGE });
  const [whatsAppSaving, setWhatsAppSaving] = useState(false);
  const [documentIndex, setDocumentIndex] = useState(0);
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [funnel, setFunnel] = useState<Funnel | null>(null);
  const [loading, setLoading] = useState(false);
  const isBoss = me?.role === "BOSS";
  const normalizeName = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const firstSlug = normalizeName(userForm.firstName);
  const lastSlug = normalizeName(userForm.lastName);
  const generatedEmail = firstSlug && lastSlug ? `${lastSlug}.${firstSlug}cbjLAJE@gmail.com` : "";
  const generatedPassword = firstSlug && lastSlug ? `${firstSlug[0].toUpperCase()}_jbc${lastSlug[0]}@2027` : "";
  const isWhatsappTab = tab === "approved" || tab === "rejected";
  const countFor = (key: StatusGroupKey) => (statusGroups.find(g => g.key === key)?.statuses ?? []).reduce((sum, st) => sum + (counts[st] || 0), 0);
  const hasFilters = Boolean(query || acqFilter || stdFilter || fromDate || toDate);
  const activeFilterCount = [acqFilter, stdFilter, fromDate, toDate].filter(Boolean).length;
  const waTarget = items.find(i => i.id === waTargetId) || null;

  async function loadMonitoring() {
    const result = await api<MonitoringSummary>("/admin/monitoring/summary", {}, token());
    setMonitoring(result);
  }
  async function loadActivity(id: string) {
    const result = await api<ActivityPage>(`/admin/monitoring/${id}`, {}, token());
    setActivityUser(result);
  }

  async function loadFunnel() {
    const result = await api<Funnel>("/admin/analytics/funnel", {}, token());
    setFunnel(result);
  }

  function filterParams() {
    const group = statusGroups.find(g => g.key === tab)!;
    const params = new URLSearchParams({ status: group.statuses.join(",") });
    if (query.trim()) params.set("q", query.trim());
    if (acqFilter) params.set("acquisitionType", acqFilter);
    if (stdFilter) params.set("houseStandard", stdFilter);
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    return params;
  }

  async function loadRequests() {
    const seq = ++listSeq.current;
    const params = filterParams();
    params.set("page", String(page));
    params.set("limit", "25");
    const result = await api<RequestPage>(`/admin/requests?${params.toString()}`, {}, token());
    if (seq !== listSeq.current) return; // resposta antiga: uma consulta mais nova já foi feita
    const totalPages = Math.max(1, result.pages);
    setItems(result.items); setTotal(result.total); setPages(totalPages); setCounts(result.counts || {});
    if (page > totalPages) setPage(totalPages);
  }

  async function refreshStats() {
    setStats(await api<Dashboard>("/admin/dashboard", {}, token()));
  }

  async function load() {
    try {
      setError("");
      // Perfil, configurações e indicadores são independentes e carregam em paralelo.
      // A lista é carregada pelo efeito dedicado assim que o perfil fica disponível.
      const [profile, contactSettings, dashboard] = await Promise.all([
        api<Me>("/admin/me", {}, token()),
        api<WhatsAppSettings>("/admin/settings/whatsapp", {}, token()),
        api<Dashboard>("/admin/dashboard", {}, token())
      ]);
      setMe(profile);
      setWhatsAppSettings(contactSettings);
      setStats(dashboard);
      if (profile.role === "BOSS") {
        const [u, t, analytics, monitor] = await Promise.all([
          api<AdminUser[]>("/admin/users", {}, token()),
          api<any[]>("/admin/document-types", {}, token()),
          api<Funnel>("/admin/analytics/funnel", {}, token()),
          api<MonitoringSummary>("/admin/monitoring/summary", {}, token())
        ]);
        setUsers(u); setTypes(t); setFunnel(analytics); setMonitoring(monitor);
      } else {
        setUsers([]); setTypes([]); setFunnel(null);
        setActiveTab("requests");
      }
    } catch (e: any) {
      setError(e.message);
      if (e.message.toLowerCase().includes("sessão") || e.message.toLowerCase().includes("autenticação")) {
        clearAdminSession(); navigate("/admin");
      }
    }
  }

  useEffect(() => {
    if (!token()) navigate("/admin");
    else void load();
  }, []);

  useEffect(() => {
    if (!me) return;
    const sendHeartbeat = () => { void api("/admin/heartbeat", { method: "POST" }, token()).catch(() => undefined); };
    sendHeartbeat();
    const timer = window.setInterval(sendHeartbeat, 45000);
    return () => window.clearInterval(timer);
  }, [me?.id]);

  useEffect(() => {
    if (!me) return;
    const pageName = activeTab === "requests" ? "Documentos dos clientes" : activeTab === "analytics" ? "Acompanhamento de clientes" : activeTab === "monitoring" ? "Monitoramento de funcionários" : "Configuração de WhatsApp";
    void api("/admin/activity/navigation", { method: "POST", body: JSON.stringify({ page: pageName }) }, token()).catch(() => undefined);
  }, [me?.id, activeTab]);

  // Ao trocar de campo ou filtro: volta para a página 1 e limpa as seleções.
  useEffect(() => {
    if (!me) return;
    setPage(1); setChecked(new Set()); setWaTargetId(null);
  }, [tab, query, acqFilter, stdFilter, fromDate, toDate]);

  useEffect(() => {
    if (!me) return;
    const timer = window.setTimeout(() => {
      void loadRequests().catch((e: any) => setError(e.message));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [me?.id, tab, query, acqFilter, stdFilter, fromDate, toDate, page]);

  async function openRequest(id: string, keepOwner = false) {
    try {
      const detail = await api<Detail>(`/admin/requests/${id}`, {}, token());
      setSelected(detail);
      setDocumentIndex(0);
      if (!keepOwner) setReviewOwner(null);
    } catch (e: any) { setError(e.message); }
  }

  // Casado(a): o painel tem dois níveis (escolha do perfil e documentos). X, clique fora e Esc voltam um nível.
  const isMarried = selected?.maritalStatus === "MARRIED";
  const activeOwner: DocOwner = reviewOwner ?? "HOLDER";
  function closeCurrentPanel() {
    if (selected && isMarried && reviewOwner) { setReviewOwner(null); setDocumentIndex(0); }
    else { setSelected(null); setReviewOwner(null); }
  }

  useEffect(() => {
    if (!selected) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") closeCurrentPanel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, reviewOwner]);

  async function verifyDocument(documentId: string, verified: boolean) {
    if (!selected) return;
    try {
      await api(`/admin/requests/${selected.id}/documents/${documentId}/verification`, {
        method: "PATCH", body: JSON.stringify({ verified })
      }, token());
      await openRequest(selected.id, true);
      await loadRequests();
      setNotice(verified ? "Documento marcado como verificado." : "Conferência do documento desfeita.");
    } catch (e: any) { setError(e.message); }
  }

  async function saveWhatsAppSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!isBoss) return;
    setWhatsAppSaving(true);
    try {
      const saved = await api<WhatsAppSettings>("/admin/settings/whatsapp", {
        method: "PUT", body: JSON.stringify(whatsAppSettings)
      }, token());
      setWhatsAppSettings(saved);
      setNotice("Configurações de contato salvas.");
    } catch (e: any) { setError(e.message); }
    finally { setWhatsAppSaving(false); }
  }

  // O WhatsApp só é liberado para análise concluída (aprovada) ou reprovada, um cliente por vez.
  function openWhatsApp(target: { id: string; fullName: string; phone: string; status: RequestStatus; acquisitionType: "FINANCING" | "CONSORTIUM" | null }) {
    if (!whatsappStatuses.includes(target.status)) return;
    const phone = target.phone.replace(/\D/g, "");
    const message = fillWhatsAppMessage(whatsAppSettings.message, target);
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
    void api("/admin/activity/navigation", { method: "POST", body: JSON.stringify({ page: "Contato WhatsApp iniciado", requestId: target.id }) }, token()).catch(() => undefined);
    setNotice(`WhatsApp aberto para ${target.fullName}. Confirme o envio no WhatsApp e só depois siga para o próximo cliente.`);
  }

  async function changeStatus(id: string, status: RequestStatus) {
    try {
      await api(`/admin/requests/${id}/status`, {
        method: "PATCH", body: JSON.stringify({ status })
      }, token());
      if (selected?.id === id) await openRequest(id, true);
      await Promise.all([loadRequests(), refreshStats()]);
      setNotice(`Situação atualizada para "${statusLabels[status]}". O registro agora está no campo correspondente e só muda se alguém alterar.`);
    } catch (e: any) { setError(e.message); }
  }

  function toggleChecked(id: string) {
    setChecked(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }

  function togglePage() {
    const allChecked = items.length > 0 && items.every(i => checked.has(i.id));
    setChecked(prev => { const next = new Set(prev); items.forEach(i => allChecked ? next.delete(i.id) : next.add(i.id)); return next; });
  }

  async function selectAllMatching() {
    try {
      const result = await api<{ ids: string[] }>(`/admin/requests/ids?${filterParams().toString()}`, {}, token());
      setChecked(new Set(result.ids));
    } catch (e: any) { setError(e.message); }
  }

  // Exclusão definitiva: somente o usuário-chefe (o servidor também bloqueia os demais).
  async function deleteRequests(ids: string[]) {
    if (!isBoss || !ids.length) return;
    const ok = window.confirm(`Apagar DEFINITIVAMENTE ${ids.length} registro(s) e os documentos enviados? Esta ação não pode ser desfeita.`);
    if (!ok) return;
    setDeleting(true);
    try {
      const result = await api<{ deleted: number; filesFailed: number }>("/admin/requests/bulk-delete", {
        method: "POST", body: JSON.stringify({ ids })
      }, token());
      setChecked(new Set()); setSelected(null); setReviewOwner(null);
      await Promise.all([loadRequests(), refreshStats()]);
      setNotice(result.filesFailed
        ? `${result.deleted} registro(s) apagado(s). ${result.filesFailed} arquivo(s) não puderam ser removidos do armazenamento.`
        : `${result.deleted} registro(s) apagado(s).`);
    } catch (e: any) { setError(e.message); }
    finally { setDeleting(false); }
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
      const created = await api<{email:string;displayEmail?:string;initialPassword:string}>("/admin/users", { method: "POST", body: JSON.stringify(userForm) }, token());
      setCreatedCredentials({ email: created.displayEmail || created.email, password: created.initialPassword });
      setUserForm({ firstName: "", lastName: "", cpf: "", phone: "+55", state: "", city: "", street: "", addressComplement: "" });
      setNotice("Funcionário cadastrado. Guarde as credenciais iniciais exibidas abaixo.");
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
      clearAdminSession();
      navigate("/admin");
    } catch (e: any) { setError(e.message); }
  }

  async function logout() {
    try { await api("/admin/logout", { method: "POST" }, token()); } catch {}
    clearAdminSession();
    navigate("/admin");
  }

  const secureNote = <p className="secure-note">Os links dos documentos expiram após 3 minutos. O servidor valida novamente a permissão antes de emitir cada link.</p>;

  // Contato, situação, WhatsApp e exclusão: valem para a solicitação inteira.
  function renderRequestActions(item: Detail) {
    return <>
      {whatsappStatuses.includes(item.status)
        ? <div className="whatsapp-ready"><div><BadgeCheck size={18}/><span><b>Análise {item.status === "REJECTED" ? "reprovada" : "concluída"}</b><small>Envio manual, um cliente por vez, pelo WhatsApp conectado neste aparelho{whatsAppSettings.phone ? ` (número da empresa: ${whatsAppSettings.phone})` : ""}.</small></span></div><button type="button" className="whatsapp-contact-button" onClick={() => openWhatsApp(item)}><MessageCircle size={17}/> Abrir WhatsApp do cliente</button></div>
        : <div className="verification-hint"><ShieldCheck size={17}/> O botão de WhatsApp é liberado quando a situação for Aprovada ou Reprovada.</div>}
      <label className="field-label">Atualizar situação
        <select value={item.status} onChange={e => void changeStatus(item.id, e.target.value as RequestStatus)}>{[...new Set([...selectableStatuses, item.status])].map(st => <option key={st} value={st}>{statusLabels[st]}</option>)}</select>
      </label>
      {isBoss && <button type="button" className="danger-button full" disabled={deleting} onClick={() => void deleteRequests([item.id])}><Trash2 size={15}/> Apagar este registro</button>}
      {secureNote}
    </>;
  }

  function renderDocumentReview(docs: Detail["documents"]) {
    const index = Math.min(documentIndex, Math.max(0, docs.length - 1));
    const doc = docs[index];
    const isPdf = doc ? doc.mimeType === "application/pdf" || doc.originalName.toLowerCase().endsWith(".pdf") : false;
    return <>
      <div className="documents-carousel-heading"><div><h3>Documentos enviados</h3><small>{docs.length} arquivo(s) · {docs.filter(d => d.isVerified).length} verificado(s)</small></div>
        <div className="documents-carousel-controls"><button type="button" className="icon-button" aria-label="Documento anterior" disabled={index <= 0} onClick={() => setDocumentIndex(Math.max(0, index - 1))}><ChevronLeft/></button><span>{docs.length ? index + 1 : 0} / {docs.length}</span><button type="button" className="icon-button" aria-label="Próximo documento" disabled={index >= docs.length - 1} onClick={() => setDocumentIndex(Math.min(docs.length - 1, index + 1))}><ChevronRight/></button></div>
      </div>
      {doc ? <article className="document-review-card">
        <div className="document-review-meta"><div><b>{doc.name}</b><small>{doc.originalName}</small></div><span className={`document-verified-pill ${doc.isVerified ? "verified" : "pending"}`}>{doc.isVerified ? "Verificado" : "Pendente de conferência"}</span></div>
        <div className="document-preview-frame">{isPdf
          ? <iframe title={`Visualização de ${doc.name}`} src={`${doc.viewUrl}#toolbar=0&navpanes=0`} />
          : <img src={doc.viewUrl} alt={`Documento ${doc.name}`} loading="eager" decoding="async" />}</div>
        <button type="button" className={doc.isVerified ? "outline-button" : "primary-button"} onClick={() => void verifyDocument(doc.id, !doc.isVerified)}>
          {doc.isVerified ? <><CheckCheck size={16}/> Desfazer conferência</> : <><BadgeCheck size={16}/> Marcar como verificado</>}
        </button>
      </article> : <div className="empty-state">Nenhum documento enviado por esta pessoa.</div>}
    </>;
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
          <h1>{activeTab === "analytics" ? "Acompanhamento" : activeTab === "monitoring" ? "Monitoramento" : activeTab === "whatsapp" ? "Contato WhatsApp" : "Solicitações"}</h1>
          <p>Olá, {me?.name || getAdminValue("adminName") || "administrador"}.</p>
        </div>
      </div>
      <button className="logout-button" onClick={logout}><LogOut size={17}/> Sair</button>
    </header>

    {menuOpen && <div className="admin-nav-backdrop" onClick={() => setMenuOpen(false)}>
      <aside className="admin-mobile-nav" onClick={e => e.stopPropagation()}>
        <div className="admin-nav-head">
          <div><b>CASA DA LAJE</b><small>Menu administrativo</small></div>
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
        {isBoss && <button className={`admin-nav-item ${activeTab === "monitoring" ? "active" : ""}`} onClick={() => { setActiveTab("monitoring"); setMenuOpen(false); void loadMonitoring().catch((e:any)=>setError(e.message)); }}><ShieldCheck size={18}/> Monitoramento de funcionários</button>}
        {isBoss && <button className={`admin-nav-item ${activeTab === "whatsapp" ? "active" : ""}`} onClick={() => { setActiveTab("whatsapp"); setMenuOpen(false); }}><Settings size={18}/> Configurar contato WhatsApp</button>}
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

    {me?.role === "STAFF" && <div className="scope-notice scope-secondary"><ShieldCheck size={16}/> Seu acesso mostra somente solicitações recebidas nas últimas 168 horas. Apenas o usuário-chefe pode apagar registros.</div>}
    {me?.role === "BOSS" && <div className="scope-notice scope-secondary"><ShieldCheck size={16}/> Acesso de usuário-chefe: histórico completo, exclusão de registros e gestão das contas administrativas.</div>}
    {error && <div className="error-banner">{error}</div>}
    {notice && <div className="success-detail"><CheckCircle2 size={16}/>{notice}<button onClick={() => setNotice("")}>Fechar</button></div>}

    <section className="requests-panel">
      <div className="panel-heading">
        <div><h2>Solicitações</h2><p className="panel-sub">{isBoss ? "Histórico completo de clientes." : "Somente os últimos sete dias."} Cada registro fica no campo da sua situação até alguém alterar.</p></div>
        {isBoss && <div className="admin-actions">
          <button className="outline-button" onClick={() => { setShowUsers(v => !v); setShowTypes(false); }}><UserCog size={16}/> Usuários</button>
          <button className="outline-button" onClick={() => { setShowTypes(v => !v); setShowUsers(false); }}><Plus size={16}/> Documentos</button>
        </div>}
      </div>

      <div className="status-tabs" role="tablist" aria-label="Campos por situação">
        {statusGroups.map(group => <button key={group.key} role="tab" aria-selected={tab === group.key} className={`status-tab ${group.key} ${tab === group.key ? "active" : ""}`} onClick={() => setTab(group.key)}>
          {group.label}<span>{countFor(group.key)}</span>
        </button>)}
      </div>

      <div className="search-row">
        <div className="search-box"><Search size={18}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar por nome ou telefone"/></div>
        <button type="button" className={`filter-toggle ${filtersOpen ? "open" : ""}`} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(v => !v)}>
          <SlidersHorizontal size={16}/> Filtros{activeFilterCount > 0 && <span>{activeFilterCount}</span>}
        </button>
      </div>
      <div className={`filter-bar ${filtersOpen ? "is-open" : ""}`}>
        <select value={acqFilter} onChange={e => setAcqFilter(e.target.value)} aria-label="Filtrar por modalidade">
          <option value="">Todas as modalidades</option><option value="CONSORTIUM">Consórcio</option><option value="FINANCING">Financiamento</option>
        </select>
        <select value={stdFilter} onChange={e => setStdFilter(e.target.value)} aria-label="Filtrar por padrão da casa">
          <option value="">Todos os padrões</option><option value="BASIC">Básica</option><option value="STANDARD">Padrão</option><option value="HIGH_STANDARD">Alto padrão</option>
        </select>
        <label>De<input type="date" value={fromDate} max={toDate || undefined} onChange={e => setFromDate(e.target.value)}/></label>
        <label>Até<input type="date" value={toDate} min={fromDate || undefined} onChange={e => setToDate(e.target.value)}/></label>
        {hasFilters && <button type="button" className="outline-button" onClick={() => { setQuery(""); setAcqFilter(""); setStdFilter(""); setFromDate(""); setToDate(""); }}><X size={14}/> Limpar filtros</button>}
      </div>

      {isWhatsappTab && <div className="whatsapp-bar">
        <div className="whatsapp-bar-info">
          <b><MessageCircle size={16}/> WhatsApp · {tab === "approved" ? "análise concluída" : "reprovadas"}</b>
          <small>Número de envio: <strong>{whatsAppSettings.phone || "não configurado pelo usuário-chefe"}</strong><span className="wa-detail">. O WhatsApp abre na conta conectada neste aparelho — entre com o número da empresa.</span></small>
          <small className="whatsapp-one">⚠ Um cliente por vez<span className="wa-detail">: selecione um cliente, envie e confirme no WhatsApp antes de escolher o próximo.</span></small>
        </div>
        <button type="button" className="whatsapp-contact-button" disabled={!waTarget} onClick={() => waTarget && openWhatsApp(waTarget)}>
          <MessageCircle size={17}/> {waTarget ? `Enviar para ${waTarget.fullName.split(" ")[0]}` : "Selecione um cliente"}
        </button>
        {waTarget && <p className="whatsapp-preview-line">{fillWhatsAppMessage(whatsAppSettings.message, waTarget)}</p>}
      </div>}

      {isBoss && items.length > 0 && <div className="bulk-bar">
        <label className="check-inline"><input type="checkbox" checked={items.every(i => checked.has(i.id))} onChange={togglePage}/> Selecionar página</label>
        <button type="button" className="outline-button" onClick={selectAllMatching}>Selecionar todos ({total})</button>
        {checked.size > 0 && <>
          <span className="bulk-count">{checked.size} selecionado(s)</span>
          <button type="button" className="outline-button" onClick={() => setChecked(new Set())}>Limpar seleção</button>
          <button type="button" className="danger-button" disabled={deleting} onClick={() => void deleteRequests([...checked])}><Trash2 size={15}/> {deleting ? "Apagando..." : "Apagar selecionados"}</button>
        </>}
      </div>}

      <div className="request-list">
        {items.map(item => <div className={`request-row ${checked.has(item.id) ? "is-checked" : ""}`} key={item.id}>
          {isBoss && <input type="checkbox" className="row-check" aria-label={`Selecionar ${item.fullName} para apagar`} checked={checked.has(item.id)} onChange={() => toggleChecked(item.id)}/>}
          {isWhatsappTab && <input type="radio" name="whatsapp-target" className="row-radio" aria-label={`Selecionar ${item.fullName} para WhatsApp`} checked={waTargetId === item.id} onChange={() => setWaTargetId(item.id)}/>}
          <button type="button" className="request-open" onClick={() => openRequest(item.id)}>
            <span className="avatar">{item.fullName.slice(0,1).toUpperCase()}</span>
            <span className="request-main"><b>{item.fullName}</b><small>{item.phone} · {item.acquisitionType === "FINANCING" ? "Financiamento" : item.acquisitionType === "CONSORTIUM" ? "Consórcio" : "Modalidade não informada"} · {item.houseStandard === "BASIC" ? "Casa básica" : item.houseStandard === "STANDARD" ? "Casa padrão" : item.houseStandard === "HIGH_STANDARD" ? "Alto padrão" : "Padrão não informado"} · {item.documents.length} documento(s) · {new Date(item.receivedAt).toLocaleDateString("pt-BR")}</small></span>
            <ExternalLink size={16}/>
          </button>
          <select className={`status-select status-pill ${item.status.toLowerCase()}`} value={item.status} aria-label={`Situação de ${item.fullName}`} onChange={e => void changeStatus(item.id, e.target.value as RequestStatus)}>
            {[...new Set([...selectableStatuses, item.status])].map(st => <option key={st} value={st}>{statusLabels[st]}</option>)}
          </select>
        </div>)}
        {!items.length && <div className="empty-state">{hasFilters ? "Nenhum registro encontrado com esses filtros." : "Nenhuma solicitação neste campo."}</div>}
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
        <label className="field-label">Nome *<input value={userForm.firstName} onChange={e => setUserForm(v => ({ ...v, firstName: e.target.value }))} required maxLength={60}/></label>
        <label className="field-label">Sobrenome *<input value={userForm.lastName} onChange={e => setUserForm(v => ({ ...v, lastName: e.target.value }))} required maxLength={60}/></label>
        <label className="field-label generated-field">E-mail gerado automaticamente<input value={generatedEmail} readOnly placeholder="sobrenome.nomecbjLAJE@gmail.com"/></label>
        <label className="field-label generated-field">Senha inicial gerada automaticamente<input value={generatedPassword} readOnly placeholder="N_jbcs@2027"/></label>
        <label className="field-label">CPF *<input value={userForm.cpf} onChange={e => setUserForm(v => ({ ...v, cpf: e.target.value }))} required inputMode="numeric" placeholder="000.000.000-00" maxLength={14}/></label>
        <label className="field-label">Telefone com DDD *<input value={userForm.phone} onChange={e => setUserForm(v => ({ ...v, phone: e.target.value }))} required placeholder="+5583999999999"/></label>
        <label className="field-label">Estado *<input value={userForm.state} onChange={e => setUserForm(v => ({ ...v, state: e.target.value }))} required maxLength={80}/></label>
        <label className="field-label">Cidade *<input value={userForm.city} onChange={e => setUserForm(v => ({ ...v, city: e.target.value }))} required maxLength={120}/></label>
        <label className="field-label full-span">Rua e número *<input value={userForm.street} onChange={e => setUserForm(v => ({ ...v, street: e.target.value }))} required maxLength={500}/></label>
        <label className="field-label full-span">Complemento / referência (opcional)<textarea value={userForm.addressComplement} onChange={e => setUserForm(v => ({ ...v, addressComplement: e.target.value }))} rows={3} placeholder="Ponto de referência, bloco, casa, próximo a..."/></label>
        <p className="form-help full-span">O funcionário será criado como STAFF. No primeiro acesso, deverá trocar a senha inicial por uma senha pessoal.</p>
        <button className="primary-button full"><Plus size={16}/> Criar conta de funcionário</button>
      </form>
      {createdCredentials && <div className="created-credentials"><b>Credenciais geradas — copie e entregue ao funcionário</b><span>E-mail: {createdCredentials.email}</span><span>Senha inicial: {createdCredentials.password}</span><button type="button" className="outline-button" onClick={() => { void navigator.clipboard?.writeText(`E-mail: ${createdCredentials.email}\nSenha inicial: ${createdCredentials.password}`); }}>Copiar credenciais</button></div>}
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

    {activeTab === "monitoring" && isBoss && <section className="requests-panel funnel-panel">
      <div className="panel-heading"><div><h2><ShieldCheck size={18}/> Atividade dos funcionários</h2><p>Presença baseada em atividade autenticada recente; atualize para consultar o estado mais recente.</p></div><button className="outline-button" onClick={() => { void loadMonitoring().catch((e:any)=>setError(e.message)); }}><RefreshCw size={15}/> Atualizar</button></div>
      {monitoring && <div className="funnel-stats">
        <article className="funnel-stat"><span>Funcionários online</span><strong>{monitoring.online.length}</strong><small>Atividade nos últimos 2 minutos</small></article>
        <article className="funnel-stat"><span>Atividades hoje</span><strong>{monitoring.today.total}</strong><small>Eventos registrados</small></article>
        <article className="funnel-stat"><span>Logins hoje</span><strong>{monitoring.today.logins}</strong><small>Entradas registradas</small></article>
        <article className="funnel-stat"><span>Navegações hoje</span><strong>{monitoring.today.navigations}</strong><small>Trocas de área no painel</small></article>
        <article className="funnel-stat"><span>Atualizações de registros</span><strong>{monitoring.today.recordChanges}</strong><small>Alterações de status registradas</small></article>
      </div>}
      <div className="monitoring-list"><h3>Funcionários</h3>
        {users.filter(u=>u.role === "STAFF").map(user => {
          const online = monitoring?.online.some(o=>o.id===user.id);
          return <div className="monitoring-row" key={user.id}><div className="admin-user-avatar"><Users size={17}/></div><div className="admin-user-info"><b>{user.name}</b><small>{user.email}</small><small>{online ? `Última atividade: ${new Date(monitoring!.online.find(o=>o.id===user.id)!.lastSeenAt).toLocaleString("pt-BR")}` : "Sem sessão ativa recente"}</small></div><span className={`user-state ${online?"active":"inactive"}`}>{online?"Online":"Offline"}</span><button className="outline-button" onClick={()=>loadActivity(user.id).catch((e:any)=>setError(e.message))}>Ver histórico</button></div>;
        })}
        {!users.some(u=>u.role === "STAFF") && <div className="empty-state">Nenhum funcionário cadastrado.</div>}
      </div>
      {activityUser && <div className="activity-history"><div className="panel-heading"><div><h3>Histórico: {activityUser.user.name}</h3><p>{activityUser.total} atividade(s) registrada(s)</p></div><button className="icon-button" onClick={()=>setActivityUser(null)}><X/></button></div>
        {activityUser.items.map(item=><article className="activity-row" key={item.id}><div><b>{item.action}</b><small>{new Date(item.createdAt).toLocaleString("pt-BR")} · {item.route || "Ação interna"}</small>{item.entityId && <small>Registro: {item.entityId}</small>}{item.details?.page !== undefined && item.details?.page !== null ? <small>Tela: {String(item.details.page)}</small> : null}</div></article>)}
        {!activityUser.items.length && <div className="empty-state">Nenhuma atividade registrada.</div>}
      </div>}
      <p className="funnel-privacy"><ShieldCheck size={15}/> O monitoramento registra eventos de uso do CBJLAJE, não acompanha outros sites, arquivos ou atividades fora do sistema.</p>
    </section>}

    {activeTab === "whatsapp" && isBoss && <section className="requests-panel whatsapp-settings-panel">
      <div className="panel-heading"><div><h2><MessageCircle size={19}/> Configuração de contato</h2><p>Personalize o número institucional de referência e a mensagem que será preparada após a conferência dos documentos.</p></div></div>
      <form className="user-form-grid" onSubmit={saveWhatsAppSettings}>
        <label className="field-label full-span">Número WhatsApp da empresa (com DDD)
          <input value={whatsAppSettings.phone} onChange={e => setWhatsAppSettings(v => ({ ...v, phone: e.target.value }))} placeholder="+55 (83) 99999-9999" inputMode="tel"/>
          <small className="field-hint">Número institucional para referência. O WhatsApp que abrirá para envio será a conta conectada no dispositivo/navegador do administrador.</small>
        </label>
        <label className="field-label full-span">Mensagem preparada para o cliente
          <textarea rows={7} maxLength={1000} value={whatsAppSettings.message} onChange={e => setWhatsAppSettings(v => ({ ...v, message: e.target.value }))}/>
          <small className="field-hint">Variáveis disponíveis: <b>{"{{nome}}"}</b>, <b>{"{{telefone}}"}</b>, <b>{"{{prazo}}"}</b>, <b>{"{{modalidade}}"}</b> e <b>{"{{resultado}}"}</b> (aprovada / não aprovada). A mensagem não será enviada automaticamente.</small>
        </label>
        <div className="whatsapp-preview full-span"><b>Prévia da mensagem</b><p>{whatsAppSettings.message.replace(/{{\s*nome\s*}}/gi, "Nome do cliente").replace(/{{\s*telefone\s*}}/gi, "+55 83 99999-9999").replace(/{{\s*prazo\s*}}/gi, "48 horas").replace(/{{\s*resultado\s*}}/gi, "aprovada").replace(/{{\s*modalidade\s*}}/gi, "Casa financiada")}</p></div>
        <button className="primary-button full" disabled={whatsAppSaving}>{whatsAppSaving ? "Salvando..." : "Salvar configurações"}</button>
      </form>
      <p className="secure-note">O botão de WhatsApp aparece nos campos Aprovadas e Reprovadas, para o usuário-chefe e para os vendedores, e envia um cliente por vez. Quem envia ainda precisa confirmar o envio no WhatsApp.</p>
    </section>}

    {selected && (isMarried && !reviewOwner

      /* Nível 1: escolha de quem terá os documentos abertos */
      ? <div className="modal-backdrop" onClick={closeCurrentPanel}>
        <section className="detail-modal" role="dialog" aria-modal="true" aria-labelledby="profile-picker-title" onClick={e => e.stopPropagation()}>
          <div className="modal-head"><div><span className="eyebrow">DETALHES DA SOLICITAÇÃO</span><h2 id="profile-picker-title">Escolha o perfil</h2></div><button type="button" className="icon-button" aria-label="Fechar" onClick={closeCurrentPanel}><X/></button></div>
          <p className="panel-sub">Selecione uma pessoa para ver os documentos enviados.</p>
          <div className="profile-picker">
            {([
              { owner: "HOLDER" as const, name: selected.fullName, phone: selected.phone, tag: "Cliente", icon: <UserRound size={18}/> },
              { owner: "SPOUSE" as const, name: selected.spouseName || "Cônjuge", phone: selected.spousePhone || "", tag: "Cônjuge", icon: <Users size={18}/> }
            ]).map(person => {
              const docs = selected.documents.filter(d => (d.owner ?? "HOLDER") === person.owner);
              return <button type="button" key={person.owner} className="profile-card" onClick={() => { setReviewOwner(person.owner); setDocumentIndex(0); }}>
                <span className="avatar">{person.name.slice(0, 1).toUpperCase()}</span>
                <span className="profile-card-main">
                  <b>{person.name}</b>
                  <small>{person.phone || "Telefone não informado"}</small>
                  <small>{docs.length} arquivo(s) · {docs.filter(d => d.isVerified).length} verificado(s)</small>
                </span>
                <span className="profile-card-tag">{person.icon}{person.tag}</span>
                <ChevronRight size={18}/>
              </button>;
            })}
          </div>
          <div className="detail-meta"><span>Recebido: {new Date(selected.receivedAt).toLocaleString("pt-BR")}</span><span>Prazo: {new Date(selected.contactDueAt).toLocaleString("pt-BR")}</span></div>
          <div className="request-choice-summary">
            <div><small>Modalidade escolhida</small><b>{selected.acquisitionType === "FINANCING" ? "Casa financiada" : selected.acquisitionType === "CONSORTIUM" ? "Casa por consórcio" : "Não informada"}</b></div>
            <div><small>Padrão da casa</small><b>{selected.houseStandard === "BASIC" ? "Básica" : selected.houseStandard === "STANDARD" ? "Padrão" : selected.houseStandard === "HIGH_STANDARD" ? "Alto padrão" : "Não informado"}</b></div>
            <div><small>Estado civil</small><b>Casado(a)</b></div>
          </div>
          {renderRequestActions(selected)}
        </section>
      </div>

      /* Nível 2: documentos de uma pessoa (ou da pessoa solteira, direto) */
      : <div className="modal-backdrop" onClick={closeCurrentPanel}>
        <section className="detail-modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
          <div className="modal-head">
            <div><span className="eyebrow">{isMarried ? "DOCUMENTOS ENVIADOS" : "DETALHES DA SOLICITAÇÃO"}</span><h2>{isMarried && activeOwner === "SPOUSE" ? (selected.spouseName || "Cônjuge") : selected.fullName}</h2></div>
            <button type="button" className="icon-button" aria-label={isMarried ? "Voltar para a escolha do perfil" : "Fechar"} onClick={closeCurrentPanel}><X/></button>
          </div>
          <p>{isMarried && activeOwner === "SPOUSE" ? `${selected.spousePhone || "Telefone não informado"} · Cônjuge` : selected.phone}</p>
          {!isMarried && <>
            <div className="detail-meta"><span>Recebido: {new Date(selected.receivedAt).toLocaleString("pt-BR")}</span><span>Prazo: {new Date(selected.contactDueAt).toLocaleString("pt-BR")}</span></div>
            <div className="request-choice-summary">
              <div><small>Modalidade escolhida</small><b>{selected.acquisitionType === "FINANCING" ? "Casa financiada" : selected.acquisitionType === "CONSORTIUM" ? "Casa por consórcio" : "Não informada"}</b></div>
              <div><small>Padrão da casa</small><b>{selected.houseStandard === "BASIC" ? "Básica" : selected.houseStandard === "STANDARD" ? "Padrão" : selected.houseStandard === "HIGH_STANDARD" ? "Alto padrão" : "Não informado"}</b></div>
            </div>
          </>}
          {renderDocumentReview(isMarried ? selected.documents.filter(d => (d.owner ?? "HOLDER") === activeOwner) : selected.documents)}
          {isMarried ? secureNote : renderRequestActions(selected)}
        </section>
      </div>
    )}
  </main>;
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return <article className="stat-card"><span>{icon}</span><small>{label}</small><strong>{value}</strong></article>;
}
