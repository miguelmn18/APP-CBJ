export type DocumentType = { id: string; name: string; description?: string | null; required: boolean };
export type RequestStatus = "RECEIVED" | "DOCUMENTS_PENDING" | "IN_REVIEW" | "CONTACTED" | "COMPLETED" | "REJECTED";
export const statusLabels: Record<RequestStatus, string> = {
  RECEIVED: "Recebida",
  DOCUMENTS_PENDING: "Documentos pendentes",
  IN_REVIEW: "Em análise",
  CONTACTED: "Cliente contatado",
  COMPLETED: "Aprovada",
  REJECTED: "Reprovada"
};

// Campos (abas) do painel. Cada solicitação fica no campo da sua situação
// e só sai de lá quando alguém altera a situação manualmente.
export type StatusGroupKey = "received" | "review" | "approved" | "rejected";
export const statusGroups: Array<{ key: StatusGroupKey; label: string; statuses: RequestStatus[] }> = [
  { key: "received", label: "Recebidas", statuses: ["RECEIVED", "DOCUMENTS_PENDING"] },
  { key: "review", label: "Em análise", statuses: ["IN_REVIEW", "CONTACTED"] },
  { key: "approved", label: "Aprovadas", statuses: ["COMPLETED"] },
  { key: "rejected", label: "Reprovadas", statuses: ["REJECTED"] }
];
// Situações que o operador escolhe manualmente (as demais existem só em registros antigos).
export const selectableStatuses: RequestStatus[] = ["RECEIVED", "IN_REVIEW", "COMPLETED", "REJECTED"];
// WhatsApp só é liberado quando a análise foi concluída (aprovada) ou reprovada.
export const whatsappStatuses: RequestStatus[] = ["COMPLETED", "REJECTED"];
