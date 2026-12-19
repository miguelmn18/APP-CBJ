const RAW_API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:3333")
  .trim()
  .replace(/\/+$/, "");

// Aceita VITE_API_URL com ou sem o sufixo /api, sem duplicá-lo.
const API_BASE = /\/api$/i.test(RAW_API_BASE) ? RAW_API_BASE : `${RAW_API_BASE}/api`;

function buildUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const apiRelativePath = normalizedPath === "/api"
    ? ""
    : normalizedPath.startsWith("/api/")
      ? normalizedPath.slice(4)
      : normalizedPath;
  return `${API_BASE}${apiRelativePath}`;
}

async function readResponse<T>(response: Response): Promise<T> {
  const contentType = response.headers.get("content-type") || "";
  let data: any = {};

  if (contentType.includes("application/json")) {
    data = await response.json().catch(() => ({}));
  } else {
    const message = await response.text().catch(() => "");
    data = message ? { message } : {};
  }

  if (!response.ok) {
    const fallback =
      response.status === 429
        ? "Muitas tentativas ou requisições em pouco tempo. Aguarde alguns minutos e tente novamente."
        : response.status >= 500
          ? "O servidor apresentou um erro. Tente novamente em instantes."
          : "Não foi possível concluir a operação.";

    const baseMessage =
      typeof data?.message === "string" && data.message.trim()
        ? data.message
        : fallback;

    // O backend pode devolver erros de validação por campo. Exibi-los ajuda
    // a identificar o dado rejeitado sem precisar interpretar apenas o status HTTP.
    const fieldErrors = Array.isArray(data?.fieldErrors)
      ? data.fieldErrors
          .map((item: any) => {
            const path = Array.isArray(item?.path)
              ? item.path.filter(Boolean).join(".")
              : typeof item?.path === "string"
                ? item.path
                : "";
            const message = typeof item?.message === "string" ? item.message : "";
            return message ? (path ? `${path}: ${message}` : message) : "";
          })
          .filter(Boolean)
      : [];

    const details = fieldErrors.length ? `\n${fieldErrors.join("\n")}` : "";
    throw new Error(`${baseMessage}${details}`);
  }

  return data as T;
}

export async function api<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers = new Headers(options.headers);

  // Não define JSON quando o corpo é FormData: o navegador precisa
  // preencher automaticamente o boundary do multipart/form-data.
  if (options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;

  try {
    response = await fetch(buildUrl(path), {
      ...options,
      headers,
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        "Não foi possível conectar ao servidor. Verifique a conexão e a URL da API configurada na produção."
      );
    }
    throw error;
  }

  return readResponse<T>(response);
}
