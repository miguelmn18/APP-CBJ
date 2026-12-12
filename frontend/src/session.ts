// Sessão administrativa persistente. O login fica salvo no aparelho (localStorage)
// até expirar no servidor ou o usuário sair; a senha nunca é armazenada.
const KEYS = ["adminToken", "adminId", "adminName", "adminEmail", "adminRole", "adminMustChangePassword"] as const;
const REMEMBER_EMAIL_KEY = "adminRememberedEmail";

function safe<T>(fn: () => T, fallback: T): T {
  try { return fn(); } catch { return fallback; }
}

function tokenExpired(token: string): boolean {
  return safe(() => {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.exp === "number" && payload.exp * 1000 <= Date.now();
  }, false);
}

export function getAdminValue(key: (typeof KEYS)[number]): string {
  return safe(() => localStorage.getItem(key) ?? sessionStorage.getItem(key) ?? "", "");
}

export function getAdminToken(): string {
  const token = getAdminValue("adminToken");
  if (token && tokenExpired(token)) { clearAdminSession(); return ""; }
  return token;
}

export function saveAdminSession(data: {
  token: string;
  admin: { id: string; name: string; email: string; role: string; mustChangePassword: boolean };
}) {
  const values: Record<(typeof KEYS)[number], string> = {
    adminToken: data.token,
    adminId: data.admin.id,
    adminName: data.admin.name,
    adminEmail: data.admin.email,
    adminRole: data.admin.role,
    adminMustChangePassword: String(data.admin.mustChangePassword)
  };
  for (const key of KEYS) {
    safe(() => localStorage.setItem(key, values[key]), undefined);
    safe(() => sessionStorage.setItem(key, values[key]), undefined);
  }
  safe(() => localStorage.setItem(REMEMBER_EMAIL_KEY, data.admin.email), undefined);
}

export function clearAdminSession() {
  for (const key of KEYS) {
    safe(() => localStorage.removeItem(key), undefined);
    safe(() => sessionStorage.removeItem(key), undefined);
  }
}

export function getRememberedEmail(): string {
  return safe(() => localStorage.getItem(REMEMBER_EMAIL_KEY) ?? "", "");
}
