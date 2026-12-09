const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:3333/api")
  .trim()
  .replace(/\/+$/, "");

function buildUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE}${normalizedPath}`;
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

    throw new Error(
      typeof data?.message === "string" && data.message.trim()
        ? data.message
        : fallback
    );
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
