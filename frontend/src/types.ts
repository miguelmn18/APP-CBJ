export type DocumentType = { id: string; name: string; description?: string | null; required: boolean };
export type RequestStatus = "RECEIVED" | "DOCUMENTS_PENDING" | "IN_REVIEW" | "CONTACTED" | "COMPLETED" | "REJECTED";
export const statusLabels: Record<RequestStatus, string> = {
  RECEIVED: "Recebida",
  DOCUMENTS_PENDING: "Documentos pendentes",
  IN_REVIEW: "Em análise",
  CONTACTED: "Cliente contatado",
  COMPLETED: "Concluída",
  REJECTED: "Não aprovada"
};
