import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LockKeyhole } from "lucide-react";
import Brand from "../components/Brand";
import { api } from "../api";

type LoginResponse = {
  token: string;
  admin: {
    id: string;
    name: string;
    email: string;
    role: "BOSS" | "STAFF";
    mustChangePassword: boolean;
  };
};

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const data = await api<LoginResponse>("/admin/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });

      sessionStorage.setItem("adminToken", data.token);
      sessionStorage.setItem("adminId", data.admin.id);
      sessionStorage.setItem("adminName", data.admin.name);
      sessionStorage.setItem("adminEmail", data.admin.email);
      sessionStorage.setItem("adminRole", data.admin.role);
      sessionStorage.setItem("adminMustChangePassword", String(data.admin.mustChangePassword));

      navigate("/admin/painel");
    } catch (e: any) {
      setError(e.message || "Não foi possível entrar. Confira suas credenciais.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="admin-login-shell">
      <div className="admin-login-card">
        <Brand />
        <div className="admin-lock"><LockKeyhole /></div>
        <h1>Acesso administrativo</h1>
        <p>Entre com seu e-mail e senha para acessar o painel.</p>

        <form onSubmit={login}>
          <label className="field-label">
            E-mail
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              autoComplete="username"
            />
          </label>
          <label className="field-label">
            Senha
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="current-password"
            />
          </label>
          {error && <div className="error-banner">{error}</div>}
          <button className="primary-button full" disabled={loading}>
            {loading ? "Verificando..." : "Entrar no painel"}
          </button>
        </form>

        <a href="/" className="back-link">Voltar ao aplicativo</a>
      </div>
    </main>
  );
}
