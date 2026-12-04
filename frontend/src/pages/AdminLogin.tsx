import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LockKeyhole, ShieldCheck, ArrowLeft } from "lucide-react";
import Brand from "../components/Brand";
import { api } from "../api";

type LoginChallenge = {
  requiresPhoneVerification: true;
  challengeId: string;
  maskedPhone: string;
  message: string;
};

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<LoginChallenge | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(""); setInfo("");
    try {
      const data = await api<LoginChallenge>("/admin/login", {
        method: "POST", body: JSON.stringify({ email, password })
      });
      setChallenge(data);
      setInfo(data.message);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!challenge) return;
    setLoading(true); setError(""); setInfo("");
    try {
      const data = await api<{ token: string; admin: { id: string; name: string; email: string; role: "BOSS" | "STAFF"; mustChangePassword: boolean } }>(
        "/admin/login/verify-phone",
        { method: "POST", body: JSON.stringify({ challengeId: challenge.challengeId, code }) }
      );
      sessionStorage.setItem("adminToken", data.token);
      sessionStorage.setItem("adminId", data.admin.id);
      sessionStorage.setItem("adminName", data.admin.name);
      sessionStorage.setItem("adminEmail", data.admin.email);
      sessionStorage.setItem("adminRole", data.admin.role);
      sessionStorage.setItem("adminMustChangePassword", String(data.admin.mustChangePassword));
      navigate("/admin/painel");
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }

  async function resend() {
    if (!challenge) return;
    setLoading(true); setError(""); setInfo("");
    try {
      const result = await api<{ message: string }>("/admin/login/resend-code", {
        method: "POST", body: JSON.stringify({ challengeId: challenge.challengeId })
      });
      setInfo(result.message);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }

  return <main className="admin-login-shell">
    <div className="admin-login-card">
      <Brand/>
      <div className="admin-lock">{challenge ? <ShieldCheck/> : <LockKeyhole/>}</div>
      <h1>{challenge ? "Verifique seu telefone" : "Acesso administrativo"}</h1>
      <p>{challenge
        ? `Enviamos um código de seis dígitos para ${challenge.maskedPhone}.`
        : "Entre com seu e-mail e senha para acessar o painel."}</p>

      {!challenge ? <form onSubmit={login}>
        <label className="field-label">E-mail
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="username"/>
        </label>
        <label className="field-label">Senha
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} required autoComplete="current-password"/>
        </label>
        {error && <div className="error-banner">{error}</div>}
        <button className="primary-button full" disabled={loading}>{loading ? "Verificando..." : "Continuar"}</button>
      </form> : <form onSubmit={verify}>
        <label className="field-label">Código de verificação
          <input type="text" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="000000" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required/>
        </label>
        {info && <div className="success-detail"><ShieldCheck size={16}/>{info}</div>}
        {error && <div className="error-banner">{error}</div>}
        <button className="primary-button full" disabled={loading || code.length !== 6}>{loading ? "Validando..." : "Confirmar código"}</button>
        <button type="button" className="outline-button full" disabled={loading} onClick={resend} style={{marginTop:10}}>Reenviar código</button>
        <button type="button" className="back-link challenge-back" onClick={() => { setChallenge(null); setCode(""); setError(""); setInfo(""); }}>
          <ArrowLeft size={14}/> Voltar ao login
        </button>
      </form>}
      {!challenge && <a href="/" className="back-link">Voltar ao aplicativo</a>}
    </div>
  </main>;
}
