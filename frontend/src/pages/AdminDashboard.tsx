import { useEffect, useState } from "react";
import { Search, LogOut, FileText, Clock3, Users, CheckCircle2, ExternalLink, Plus, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { statusLabels, type RequestStatus } from "../types";

type Dashboard = { total: number; received: number; pending: number; inReview: number; contacted: number; completed: number; documents: number };
type RequestItem = { id: string; fullName: string; phone: string; status: RequestStatus; receivedAt: string; contactDueAt: string; documents: Array<{ id: string; originalName: string; status: string; documentType: { name: string } }> };
type Detail = Omit<RequestItem, "documents"> & { notes?: string; documents: Array<{ id: string; name: string; originalName: string; status: string; uploadedAt: string; viewUrl: string }> };
const token = () => sessionStorage.getItem("adminToken") || "";

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<Dashboard | null>(null);
  const [items, setItems] = useState<RequestItem[]>([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Detail | null>(null);
  const [types, setTypes] = useState<any[]>([]);
  const [showTypes, setShowTypes] = useState(false);
  const [newType, setNewType] = useState("");
  const [error, setError] = useState("");

  async function load() {
    try {
      const [s, r, t] = await Promise.all([
        api<Dashboard>("/admin/dashboard", {}, token()),
        api<RequestItem[]>(`/admin/requests?q=${encodeURIComponent(query)}`, {}, token()),
        api<any[]>("/admin/document-types", {}, token())
      ]);
      setStats(s); setItems(r); setTypes(t);
    } catch (e: any) { setError(e.message); if (e.message.includes("Sessão")) navigate("/admin"); }
  }
  useEffect(() => { if (!token()) navigate("/admin"); else void load(); }, []);
  useEffect(() => { const id = setTimeout(() => void load(), 250); return () => clearTimeout(id); }, [query]);

  async function openRequest(id: string) {
    try { setSelected(await api<Detail>(`/admin/requests/${id}`, {}, token())); }
    catch (e: any) { setError(e.message); }
  }
  async function changeStatus(status: RequestStatus) {
    if (!selected) return;
    try {
      await api(`/admin/requests/${selected.id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }, token());
      await openRequest(selected.id); await load();
    } catch (e: any) { setError(e.message); }
  }
  async function addType() {
    if (!newType.trim()) return;
    try {
      await api("/admin/document-types", { method: "POST", body: JSON.stringify({ name: newType, required: true }) }, token());
      setNewType(""); await load();
    } catch (e: any) { setError(e.message); }
  }

  return <main className="dashboard-shell">
    <header className="dashboard-top"><div><span className="eyebrow">PAINEL DE CONTROLE</span><h1>Solicitações</h1><p>Olá, {sessionStorage.getItem("adminName") || "administrador"}.</p></div><button className="logout-button" onClick={() => { sessionStorage.clear(); navigate("/admin"); }}><LogOut size={17}/> Sair</button></header>
    {stats && <section className="stats-grid">
      <Stat icon={<Users/>} label="Interessados" value={stats.total}/>
      <Stat icon={<FileText/>} label="Documentos" value={stats.documents}/>
      <Stat icon={<Clock3/>} label="Aguardando análise" value={stats.received + stats.pending}/>
      <Stat icon={<CheckCircle2/>} label="Concluídas" value={stats.completed}/>
    </section>}
    <section className="requests-panel"><div className="panel-heading"><div><h2>Últimas solicitações</h2><p>Acompanhe os cadastros recebidos.</p></div><button className="outline-button" onClick={() => setShowTypes(!showTypes)}><Plus size={16}/> Documentos</button></div>
      <div className="search-box"><Search size={18}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar por nome ou telefone"/></div>
      {error && <div className="error-banner">{error}</div>}
      <div className="request-list">{items.map(item => <button className="request-row" key={item.id} onClick={() => openRequest(item.id)}>
        <span className="avatar">{item.fullName.slice(0,1).toUpperCase()}</span><span className="request-main"><b>{item.fullName}</b><small>{item.phone} · {item.documents.length} documento(s)</small></span><span className={`status-pill ${item.status.toLowerCase()}`}>{statusLabels[item.status]}</span><ExternalLink size={16}/>
      </button>)}{!items.length && <div className="empty-state">Nenhuma solicitação encontrada.</div>}</div>
    </section>
    {showTypes && <section className="requests-panel type-panel"><div className="panel-heading"><h2>Tipos de documentos</h2><button className="icon-button" onClick={() => setShowTypes(false)}><X/></button></div><div className="type-add"><input value={newType} onChange={e => setNewType(e.target.value)} placeholder="Nome do novo documento"/><button className="primary-button" onClick={addType}>Adicionar</button></div>{types.map(t => <div className="type-row" key={t.id}><span>{t.name}</span><small>{t.active ? "Ativo" : "Inativo"} · {t.required ? "Obrigatório" : "Opcional"}</small></div>)}</section>}
    {selected && <div className="modal-backdrop" onClick={() => setSelected(null)}><section className="detail-modal" onClick={e => e.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">DETALHES DA SOLICITAÇÃO</span><h2>{selected.fullName}</h2></div><button className="icon-button" onClick={() => setSelected(null)}><X/></button></div><p>{selected.phone}</p><div className="detail-meta"><span>Recebido: {new Date(selected.receivedAt).toLocaleString("pt-BR")}</span><span>Prazo: {new Date(selected.contactDueAt).toLocaleString("pt-BR")}</span></div><h3>Documentos enviados</h3>{selected.documents.map(d => <a className="file-link" key={d.id} href={d.viewUrl} target="_blank" rel="noreferrer"><FileText size={18}/><span><b>{d.name}</b><small>{d.originalName}</small></span><ExternalLink size={16}/></a>)}<label className="field-label">Atualizar situação<select value={selected.status} onChange={e => changeStatus(e.target.value as RequestStatus)}>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><p className="secure-note">Os links dos documentos expiram após 3 minutos.</p></section></div>}
  </main>;
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return <article className="stat-card"><span>{icon}</span><small>{label}</small><strong>{value}</strong></article>;
}
