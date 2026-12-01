import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LockKeyhole } from "lucide-react";
import Brand from "../components/Brand";
import { api } from "../api";

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function login(e: React.FormEvent) {
    e.preventDefault(); setLoading(true); setError("");
    try {
      const data = await api<{ token: string; admin: { name: string } }>("/admin/login", {
        method: "POST", body: JSON.stringify({ email, password })
      });
      sessionStorage.setItem("adminToken", data.token);
      sessionStorage.setItem("adminName", data.admin.name);
      navigate("/admin/painel");
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }

  return <main className="admin-login-shell"><div className="admin-login-card"><Brand/><div className="admin-lock"><LockKeyhole/></div><h1>Acesso administrativo</h1><p>Entre para acompanhar as solicitações recebidas.</p>
    <form onSubmit={login}><label className="field-label">E-mail<input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="username"/></label><label className="field-label">Senha<input type="password" value={password} onChange={e => setPassword(e.target.value)} required autoComplete="current-password"/></label>
      {error && <div className="error-banner">{error}</div>}<button className="primary-button full" disabled={loading}>{loading ? "Entrando..." : "Entrar"}</button>
    </form><a href="/" className="back-link">Voltar ao aplicativo</a></div></main>;
}
