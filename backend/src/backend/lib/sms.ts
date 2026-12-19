import { env, smsConfigured } from "./env.js";

export async function sendLoginCode(phone: string, code: string) {
  if (!smsConfigured) {
    if (env.NODE_ENV !== "production") {
      console.info(`[DEV OTP] Código de acesso para ${phone}: ${code}`);
      return;
    }
    throw new Error("Verificação por SMS não configurada. Configure as credenciais do Twilio.");
  }

  const account = env.TWILIO_ACCOUNT_SID!;
  const auth = Buffer.from(`${account}:${env.TWILIO_AUTH_TOKEN!}`).toString("base64");
  const body = new URLSearchParams({
    To: phone,
    From: env.TWILIO_FROM_NUMBER!,
    Body: `Seu código de acesso ao painel do Consórcio é ${code}. Ele expira em 5 minutos. Não compartilhe este código.`
  });

  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("Falha no envio do SMS pelo Twilio:", response.status, detail.slice(0, 500));
    throw new Error("Não foi possível enviar o código por SMS. Verifique o telefone ou tente novamente.");
  }
}
