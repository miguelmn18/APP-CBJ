import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Camera, Check, ChevronLeft, ChevronRight, FileText, ShieldCheck, Upload, UserRound, Users, X } from "lucide-react";
import { Camera as NativeCamera, CameraResultType, CameraSource } from "@capacitor/camera";
import { api } from "../api";
import type { DocumentType } from "../types";
import PrivacyPolicy from "./PrivacyPolicy";

type Owner = "HOLDER" | "SPOUSE";
type MaritalStatus = "SINGLE" | "MARRIED";
type PickedFile = { file: File; preview: string; side: "front" | "back" | "whole" };
type Picked = { owner: Owner; type: DocumentType; front?: PickedFile; back?: PickedFile; whole?: PickedFile };

const ANALYTICS_SESSION_KEY = "cbj_public_funnel_session";

function getAnalyticsSessionId() {
  let sessionId = sessionStorage.getItem(ANALYTICS_SESSION_KEY);
  if (!sessionId) {
    sessionId = crypto.randomUUID();
    sessionStorage.setItem(ANALYTICS_SESSION_KEY, sessionId);
  }
  return sessionId;
}

function trackPublicEvent(sessionId: string, event: "ENTRY" | "DOCUMENTS_STARTED") {
  void api("/public/analytics/event", {
    method: "POST",
    body: JSON.stringify({ sessionId, event })
  }).catch(() => {
    // O acompanhamento não pode impedir o cliente de enviar a solicitação.
  });
}

/**
 * Quem recebe e analisa a solicitação depende da modalidade escolhida.
 * `name` serve para "...para que {name} possa avaliar"; `by` serve para "...acessados {by}".
 */
const agencyCopy = {
  FINANCING: {
    name: "uma agência autorizada do Projeto Minha Casa Minha Vida",
    by: "por uma agência autorizada do Projeto Minha Casa Minha Vida"
  },
  CONSORTIUM: {
    name: "uma agência responsável pelo Consórcio Minha Casa Própria",
    by: "por uma agência responsável pelo Consórcio Minha Casa Própria"
  },
  NONE: {
    name: "a agência responsável",
    by: "pela agência responsável"
  }
} as const;

const onlyDigits = (value: string) => value.replace(/\D/g, "").slice(0, 11);
const firstName = (full: string) => full.trim().split(/\s+/)[0] || "";
const pickKey = (owner: Owner, typeId: string) => `${owner}:${typeId}`;

function formatPhone(digits: string) {
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export default function Simulation() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [slide, setSlide] = useState(0);
  const [types, setTypes] = useState<DocumentType[]>([]);
  const [typesLoading, setTypesLoading] = useState(true);
  const [typesError, setTypesError] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatus | "">("");
  const [spouseName, setSpouseName] = useState("");
  const [spousePhone, setSpousePhone] = useState("");
  const phoneDigits = onlyDigits(phone);
  const spouseDigits = onlyDigits(spousePhone);
  const formattedPhone = formatPhone(phoneDigits);
  const formattedSpousePhone = formatPhone(spouseDigits);
  const married = maritalStatus === "MARRIED";
  const owners: Owner[] = married ? ["HOLDER", "SPOUSE"] : ["HOLDER"];
  const spouseFirst = firstName(spouseName);
  const [acquisitionType, setAcquisitionType] = useState<"FINANCING" | "CONSORTIUM" | "">("");
  const [houseStandard, setHouseStandard] = useState<"BASIC" | "STANDARD" | "HIGH_STANDARD" | "">("");
  const [picked, setPicked] = useState<Record<string, Picked>>({});
  const [isMobile, setIsMobile] = useState(() => window.matchMedia("(max-width: 767px)").matches || Boolean((window as any).Capacitor?.isNativePlatform?.()));
  const [privacyOpen, setPrivacyOpen] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(media.matches || Boolean((window as any).Capacitor?.isNativePlatform?.()));
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const analyticsSessionId = useMemo(() => getAnalyticsSessionId(), []);

  // Quem analisa a solicitação muda conforme a modalidade escolhida na primeira etapa.
  const agency = agencyCopy[acquisitionType || "NONE"];
  const slides = useMemo(() => [
    { icon: "🧭", title: "Como funciona?", body: `Você envia seus dados e documentos para que ${agency.name} possa avaliar sua solicitação e entrar em contato.` },
    { icon: "📄", title: "Quais documentos?", body: `RG ou CNH, CPF quando necessário, comprovante de residência e comprovante de renda.${married ? " Se você for casado(a), o(a) cônjuge também envia os documentos." : ""}` },
    { icon: "🔒", title: "Seus dados protegidos", body: `Os arquivos serão enviados em ambiente privado e acessados somente ${agency.by}.` },
    { icon: "✨", title: "Você não paga nada agora", body: `O envio desta solicitação não gera cobrança. Condições, valores e eventual contratação serão explicados ${agency.by}.` }
  ], [agency, married]);

  async function loadDocumentTypes() {
    setTypesLoading(true);
    setTypesError("");
    try {
      const result = await api<DocumentType[]>("/public/document-types");
      if (!Array.isArray(result) || result.length === 0) {
        throw new Error("A lista de documentos está vazia. Tente carregar novamente ou entre em contato com o suporte.");
      }
      setTypes(result);
    } catch (e: unknown) {
      setTypes([]);
      setTypesError(e instanceof Error ? e.message : "Não foi possível carregar os tipos de documentos.");
    } finally {
      setTypesLoading(false);
    }
  }

  useEffect(() => {
    trackPublicEvent(analyticsSessionId, "ENTRY");
    void loadDocumentTypes();
  }, [analyticsSessionId]);

  useEffect(() => {
    if (step === 4) trackPublicEvent(analyticsSessionId, "DOCUMENTS_STARTED");
  }, [step, analyticsSessionId]);

  // Painel do aviso de privacidade: fecha com Esc e trava a rolagem da página por trás.
  useEffect(() => {
    if (!privacyOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setPrivacyOpen(false); };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [privacyOpen]);

  const progress = useMemo(() => [10, 24, 40, 56, 78, 94][step] ?? 10, [step]);

  function fileFromDataUrl(dataUrl: string, filename: string) {
    const [head, data] = dataUrl.split(",");
    const mime = head.match(/:(.*?);/)?.[1] || "image/jpeg";
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new File([bytes], filename, { type: mime });
  }

  function chooseMarital(status: MaritalStatus) {
    setMaritalStatus(status);
    if (status === "SINGLE") {
      // Descarta os documentos já escolhidos para o(a) cônjuge.
      setPicked(prev => {
        const next: Record<string, Picked> = {};
        for (const [key, item] of Object.entries(prev)) {
          if (item.owner === "SPOUSE") {
            [item.front, item.back, item.whole].forEach(part => { if (part?.preview) URL.revokeObjectURL(part.preview); });
          } else next[key] = item;
        }
        return next;
      });
    }
  }

  async function scan(owner: Owner, type: DocumentType, side: "front" | "back" | "whole") {
    setError("");
    try {
      let file: File;
      const native = Boolean((window as any).Capacitor?.isNativePlatform?.());
      if (isMobile && native) {
        const photo = await NativeCamera.getPhoto({
          quality: 90,
          allowEditing: true,
          resultType: CameraResultType.DataUrl,
          source: CameraSource.Camera
        });
        if (!photo.dataUrl) return;
        file = fileFromDataUrl(photo.dataUrl, `${type.name}-${side}.jpg`);
      } else {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = isMobile ? "image/jpeg,image/png,image/webp" : "application/pdf,.pdf";
        if (isMobile) input.capture = "environment";
        const selected = await new Promise<File | null>(resolve => {
          input.onchange = () => resolve(input.files?.[0] || null);
          input.click();
        });
        if (!selected) return;
        file = selected;
      }

      const allowed = isMobile
        ? ["image/jpeg", "image/png", "image/webp"]
        : ["application/pdf"];
      if (!allowed.includes(file.type)) {
        throw new Error(isMobile
          ? "No celular, envie uma imagem JPG, PNG ou WEBP. Fotografe a frente e o verso separadamente."
          : "No computador, envie um único arquivo PDF contendo a frente e o verso do documento.");
      }
      if (file.size > 12 * 1024 * 1024) throw new Error("Cada arquivo deve ter no máximo 12 MB.");
      const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : "";
      const key = pickKey(owner, type.id);
      setPicked(prev => {
        const current = prev[key];
        const previousPreview = current?.[side]?.preview;
        if (previousPreview) URL.revokeObjectURL(previousPreview);
        return {
        ...prev,
        [key]: {
          ...(current || { owner, type }),
          owner,
          type,
          whole: undefined,
          [side]: { file, preview, side }
        }
      };
      });
    } catch (e: any) {
      if (e?.message) setError(e.message);
    }
  }

  async function choosePdf(owner: Owner, type: DocumentType) {
    setError("");
    try {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "application/pdf,.pdf";
      const file = await new Promise<File | null>(resolve => {
        input.onchange = () => resolve(input.files?.[0] || null);
        input.click();
      });
      if (!file) return;
      if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
        throw new Error("Selecione um arquivo PDF válido.");
      }
      if (file.size > 12 * 1024 * 1024) throw new Error("O PDF deve ter no máximo 12 MB.");
      const key = pickKey(owner, type.id);
      setPicked(prev => {
        const current = prev[key];
        [current?.front, current?.back, current?.whole].forEach(part => {
          if (part?.preview) URL.revokeObjectURL(part.preview);
        });
        return {
          ...prev,
          [key]: { owner, type, whole: { file, preview: "", side: "whole" } }
        };
      });
    } catch (e: any) {
      if (e?.message) setError(e.message);
    }
  }

  function removeDocument(owner: Owner, typeId: string) {
    const key = pickKey(owner, typeId);
    setPicked(prev => {
      const copy = { ...prev };
      const item = copy[key];
      if (item) [item.front, item.back, item.whole].forEach(part => {
        if (part?.preview) URL.revokeObjectURL(part.preview);
      });
      delete copy[key];
      return copy;
    });
  }

  function getSelectedFiles() {
    return owners.flatMap(owner =>
      Object.values(picked).filter(item => item.owner === owner).flatMap(item => {
        const parts = isMobile
          ? (item.whole
              ? [item.whole]
              : [item.front, item.back].filter((part): part is PickedFile => Boolean(part)))
          : [item.whole].filter((part): part is PickedFile => Boolean(part));
        return parts.map(part => ({ owner, type: item.type, ...part }));
      })
    );
  }

  /** Impede que uma solicitação seja preparada sem documentos de cada responsável. */
  function validateSelectedFiles(selectedFiles = getSelectedFiles()) {
    if (selectedFiles.length === 0) {
      return "Nenhum arquivo foi selecionado. Envie os documentos antes de continuar.";
    }

    if (!selectedFiles.some(item => item.owner === "HOLDER")) {
      return "Selecione pelo menos um documento do titular da solicitação.";
    }

    if (married && !selectedFiles.some(item => item.owner === "SPOUSE")) {
      return "Selecione pelo menos um documento do(a) cônjuge.";
    }

    const invalidFile = selectedFiles.find(item =>
      !item.type?.id ||
      !item.file ||
      !item.file.name ||
      !item.file.type ||
      !Number.isFinite(item.file.size) ||
      item.file.size <= 0
    );

    if (invalidFile) {
      return "Um dos arquivos selecionados está inválido. Remova esse documento e selecione-o novamente.";
    }

    return "";
  }

  function getIncompleteDocuments() {
    return owners.flatMap(owner => types.filter(type => {
      const item = picked[pickKey(owner, type.id)];
      if (!item) return type.required;
      return isMobile
        ? (!item.whole && (!item.front || !item.back))
        : !item.whole;
    }).map(type => ({ owner, type })));
  }

  const incompleteLabel = (entry: { owner: Owner; type: DocumentType }) =>
    entry.owner === "SPOUSE" ? `${entry.type.name} de ${spouseFirst || "cônjuge"}` : entry.type.name;

  /** Valida o nome, o telefone, o estado civil, os dados do(a) cônjuge e o aceite. Retorna "" quando está tudo certo. */
  function contactError() {
    if (name.trim().length < 3 || phoneDigits.length < 10) return "Informe seu nome completo e um telefone válido.";
    if (!maritalStatus) return "Informe se você é solteiro(a) ou casado(a).";
    if (married && (spouseName.trim().length < 3 || spouseDigits.length < 10)) return "Informe o nome completo e um telefone válido do(a) cônjuge.";
    if (!accepted) return "Marque a caixa para aceitar o aviso de privacidade antes de continuar.";
    return "";
  }

  async function submit() {
    setError("");
    if (typesLoading || typesError || types.length === 0) {
      return setError("Não foi possível confirmar a lista de documentos. Tente carregar os documentos novamente antes de enviar.");
    }
    if (!acquisitionType || !houseStandard) return setError("Selecione a modalidade e o padrão da casa.");
    const contactProblem = contactError();
    if (contactProblem) return setError(contactProblem);
    const incomplete = getIncompleteDocuments();
    if (incomplete.length) return setError(`Complete os documentos: ${incomplete.map(incompleteLabel).join(", ")}. ${isMobile ? "Envie frente e verso das fotos ou um PDF completo de cada documento." : "Envie um PDF com frente e verso de cada documento obrigatório."}`);

    // Revalida no momento do envio. A validação da etapa anterior não substitui esta proteção.
    const selectedFiles = getSelectedFiles();
    const selectionError = validateSelectedFiles(selectedFiles);
    if (selectionError) return setError(selectionError);

    const documentsPayload = selectedFiles.map(item => ({
      documentTypeId: String(item.type.id),
      owner: item.owner,
      originalName: `${item.type.name} - ${item.side === "front" ? "FRENTE" : item.side === "back" ? "VERSO" : "FRENTE E VERSO"} - ${item.file.name}`,
      mimeType: item.file.type,
      sizeBytes: item.file.size
    }));

    // Última barreira: nunca chamar o backend com documents vazio.
    if (documentsPayload.length === 0) {
      return setError("Nenhum documento foi preparado para envio. Volte e selecione os arquivos.");
    }

    setLoading(true);
    try {
      const prepared = await api<{
        uploadSessionId: string;
        expiresInMinutes: number;
        uploads: Array<{
          documentTypeId: string;
          originalName: string;
          mimeType: string;
          sizeBytes: number;
          uploadUrl: string;
        }>;
      }>("/public/uploads/prepare", {
        method: "POST",
        body: JSON.stringify({
          fullName: name.trim(),
          phone: `+55${phoneDigits}`,
          maritalStatus,
          spouse: married ? { fullName: spouseName.trim(), phone: `+55${spouseDigits}` } : null,
          acquisitionType,
          houseStandard,
          privacyAccepted: true,
          privacyVersion: import.meta.env.VITE_PRIVACY_VERSION || "v1",
          analyticsSessionId,
          documents: documentsPayload
        })
      });

      if (!Array.isArray(prepared.uploads) || prepared.uploads.length !== selectedFiles.length) {
        throw new Error("O servidor não preparou todos os arquivos. Nenhum documento foi enviado; tente novamente.");
      }

      // O arquivo é enviado diretamente ao R2; o backend não mantém 50 uploads em memória.
      const uploadResults = await Promise.allSettled(selectedFiles.map(async (item, index) => {
        const upload = prepared.uploads[index];
        if (!upload) throw new Error(`Não foi possível preparar o envio de ${item.type.name}.`);
        const response = await fetch(upload.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": upload.mimeType },
          body: item.file
        });
        if (!response.ok) throw new Error(`Falha ao enviar ${item.type.name} (${item.side}). Confira sua conexão e tente novamente.`);
      }));
      const failedUpload = uploadResults.find(result => result.status === "rejected");
      if (failedUpload?.status === "rejected") throw failedUpload.reason;

      await api("/public/requests/complete", {
        method: "POST",
        body: JSON.stringify({ uploadSessionId: prepared.uploadSessionId })
      });
      setDone(true);
    } catch (e: any) {
      setError(e.message || "Não foi possível concluir o envio. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  const privacyButton = (label: string) => <button type="button" className="link-button" onClick={() => setPrivacyOpen(true)}>{label}</button>;

  if (done) return <main className="flow-shell"><section className="success-card">
    <div className="success-icon"><Check size={36}/></div><span className="eyebrow">ENVIO CONCLUÍDO</span>
    <h1>Recebemos sua documentação!</h1>
    <p>Sua documentação foi recebida. Você receberá uma notificação em até <b>48 horas</b> com o resultado da análise, pelo telefone informado.</p>
    <div className="success-detail"><ShieldCheck/> Seus documentos foram enviados para análise em ambiente privado, acessado somente {agency.by}.</div>
    <button className="primary-button full" onClick={() => navigate("/")}>Voltar ao início</button>
  </section></main>;

  return <main className="flow-shell">
    <header className="flow-header"><button type="button" className="icon-button" aria-label={step === 0 ? "Voltar ao início" : "Voltar à etapa anterior"} onClick={() => step === 0 ? navigate("/") : setStep(step - 1)}><ChevronLeft/></button><div><b>Casa da Laje · Consórcios</b><small>Etapa {step + 1} de 6</small></div><span className="flow-header-spacer" aria-hidden="true"/></header>
    <div className="progress-track"><i style={{ width: `${progress}%` }}/></div>
    {step === 0 && <section className="flow-content">
      <span className="eyebrow">SUA CASA, SEU PROJETO</span>
      <h1>Como você deseja<br/>conquistar sua casa?</h1>
      <p className="muted">Escolha uma modalidade e um padrão para sua solicitação.</p>

      <div className="choice-group">
        <h2>1. Modalidade de aquisição</h2>
        <div className="choice-grid">
          <button type="button" className={`choice-card ${acquisitionType === "FINANCING" ? "selected" : ""}`} aria-pressed={acquisitionType === "FINANCING"} onClick={() => setAcquisitionType("FINANCING")}>
            <span className="choice-symbol">⌂</span><b>Projeto minha casa minha vida</b><small>Quero adquirir pelo Projeto minha casa minha vida .</small>
            {acquisitionType === "FINANCING" && <Check className="choice-check"/>}
          </button>
          <button type="button" className={`choice-card ${acquisitionType === "CONSORTIUM" ? "selected" : ""}`} aria-pressed={acquisitionType === "CONSORTIUM"} onClick={() => setAcquisitionType("CONSORTIUM")}>
            <span className="choice-symbol">▦</span><b>Consórcio minha casa própria</b><small>Quero adquirir pelo Consórcio minha casa própria.</small>
            {acquisitionType === "CONSORTIUM" && <Check className="choice-check"/>}
          </button>
        </div>
      </div>

      <div className="choice-group">
        <h2>2. Perfil de casa que o cliente procura</h2>
        <div className="choice-grid choice-grid-three">
          <button type="button" className={`choice-card ${houseStandard === "BASIC" ? "selected" : ""}`} aria-pressed={houseStandard === "BASIC"} onClick={() => setHouseStandard("BASIC")}>
            <span className="choice-symbol">⌂</span><b>Padrão</b><small>Sala, cozinha, 2 quartos, 1 banheiro e lavanderia.</small>
            {houseStandard === "BASIC" && <Check className="choice-check"/>}
          </button>
          <button type="button" className={`choice-card ${houseStandard === "STANDARD" ? "selected" : ""}`} aria-pressed={houseStandard === "STANDARD"} onClick={() => setHouseStandard("STANDARD")}>
            <span className="choice-symbol">⌂</span><b>Padrão médio</b><small>Mais conforto.</small>
            {houseStandard === "STANDARD" && <Check className="choice-check"/>}
          </button>
          <button type="button" className={`choice-card ${houseStandard === "HIGH_STANDARD" ? "selected" : ""}`} aria-pressed={houseStandard === "HIGH_STANDARD"} onClick={() => setHouseStandard("HIGH_STANDARD")}>
            <span className="choice-symbol">⌂</span><b>Alto padrão</b><small>Acabamento superior.</small>
            {houseStandard === "HIGH_STANDARD" && <Check className="choice-check"/>}
          </button>
        </div>
      </div>
      <button className="primary-button full" onClick={() => { if (!acquisitionType || !houseStandard) setError("Selecione uma modalidade e um padrão de casa para continuar."); else setStep(1); }}>Continuar <ChevronRight size={18}/></button>
    </section>}

    {step === 1 && <section className="flow-content">
      <span className="eyebrow">ANTES DE COMEÇAR</span><h1>Vamos explicar<br/>em poucos passos.</h1>
      <div className="slide-card">
        <div className="slide-emoji">{slides[slide].icon}</div><span className="slide-count">0{slide + 1} / 04</span>
        <h2>{slides[slide].title}</h2><p>{slides[slide].body}</p>
        <div className="dots">{slides.map((_, i) => <button key={i} className={i === slide ? "active" : ""} onClick={() => setSlide(i)} aria-label={`Ir para explicação ${i + 1}`}/>)}</div>
      </div>
      <div className="slide-controls"><button className="secondary-button" disabled={slide === 0} onClick={() => setSlide(slide - 1)}>Anterior</button><button className="primary-button" onClick={() => slide < slides.length - 1 ? setSlide(slide + 1) : setStep(2)}>{slide < slides.length - 1 ? "Próximo" : "Continuar"} <ChevronRight size={18}/></button></div>
      <div className="privacy-hint"><ShieldCheck size={16}/> Não há cobrança para enviar esta solicitação.</div>
    </section>}
    {step === 2 && <section className="flow-content">
      <span className="eyebrow">SEUS DADOS</span><h1>Como podemos<br/>falar com você?</h1><p className="muted">Informe seus dados para identificar sua solicitação.</p>
      <label className="field-label">Nome completo<input value={name} onChange={e => setName(e.target.value)} placeholder="Digite seu nome completo" autoComplete="name"/></label>
      <label className="field-label">Telefone / WhatsApp
        <div className="phone-input-group"><span className="phone-country-code">+55</span><input value={formattedPhone} onChange={e => setPhone(onlyDigits(e.target.value))} placeholder="(00) 00000-0000" inputMode="numeric" autoComplete="tel-national" aria-label="DDD e número de telefone"/></div>
        <small className="field-hint">Informe somente o DDD e o número do celular.</small>
      </label>

      <div className="choice-group">
        <h2>Estado civil</h2>
        <div className="choice-grid">
          <button type="button" className={`choice-card ${maritalStatus === "SINGLE" ? "selected" : ""}`} aria-pressed={maritalStatus === "SINGLE"} onClick={() => chooseMarital("SINGLE")}>
            <span className="choice-symbol"><UserRound size={20}/></span><b>Solteiro(a)</b><small>Envio apenas os meus dados.</small>
            {maritalStatus === "SINGLE" && <Check className="choice-check"/>}
          </button>
          <button type="button" className={`choice-card ${maritalStatus === "MARRIED" ? "selected" : ""}`} aria-pressed={maritalStatus === "MARRIED"} onClick={() => chooseMarital("MARRIED")}>
            <span className="choice-symbol"><Users size={20}/></span><b>Casado(a)</b><small>Envio também os dados do(a) cônjuge.</small>
            {maritalStatus === "MARRIED" && <Check className="choice-check"/>}
          </button>
        </div>
      </div>

      {married && <div className="spouse-fields">
        <label className="field-label">Nome completo do(a) cônjuge<input value={spouseName} onChange={e => setSpouseName(e.target.value)} placeholder="Digite o nome completo do(a) cônjuge" autoComplete="off"/></label>
        <label className="field-label">Telefone / WhatsApp do(a) cônjuge
          <div className="phone-input-group"><span className="phone-country-code">+55</span><input value={formattedSpousePhone} onChange={e => setSpousePhone(onlyDigits(e.target.value))} placeholder="(00) 00000-0000" inputMode="numeric" autoComplete="off" aria-label="DDD e número de telefone do cônjuge"/></div>
          <small className="field-hint">Os documentos do(a) cônjuge serão pedidos na próxima etapa.</small>
        </label>
      </div>}

      <div className="consent">
        <input
          id="privacy-consent"
          type="checkbox"
          checked={accepted}
          onChange={e => {
            setAccepted(e.currentTarget.checked);
            if (e.currentTarget.checked) setError("");
          }}
        />
        <div className="consent-copy">
          <label htmlFor="privacy-consent">
            Li e concordo com o aviso de privacidade e autorizo o uso dos dados {agency.by} para análise e contato sobre esta solicitação.
          </label>
          {privacyButton("Ler política completa")}
        </div>
      </div>
      <button className="primary-button full" onClick={() => {
        const problem = contactError();
        if (problem) setError(problem);
        else {
          setError("");
          setStep(3);
        }
      }}>Continuar <ChevronRight size={18}/></button>
    </section>}
    {step === 3 && <section className="flow-content photo-instructions-step">
      <span className="eyebrow">ANTES DE ENVIAR</span>
      <h1>Prepare seus<br/>documentos.</h1>
      <p className="muted">Uma boa imagem facilita a leitura e ajuda a agilizar a análise da sua solicitação.</p>
      <aside className="photo-guidance photo-guidance-stage" role="note" aria-label="Orientações para fotografar documentos">
        <div className="photo-guidance-heading"><span className="photo-guidance-icon">✨</span><div><b>Como tirar uma foto perfeita</b><small>Siga estas quatro dicas antes de fotografar.</small></div></div>
        <ul>
          <li><span>☀️</span><span><b>Escolha um ambiente bem iluminado</b><small>Use luz natural ou acenda a luz. Evite sombras e reflexos sobre o documento.</small></span></li>
          <li><span>🧼</span><span><b>Limpe a lente do celular</b><small>Passe um pano macio na lente para evitar manchas e imagens embaçadas.</small></span></li>
          <li><span>📄</span><span><b>Coloque o documento em uma superfície imóvel</b><small>Deixe-o reto, apoiado em uma mesa e sem objetos por cima.</small></span></li>
          <li><span>🔎</span><span><b>Faça uma foto bem nítida</b><small>Enquadre o documento inteiro. Confira se os textos, números e bordas estão legíveis.</small></span></li>
        </ul>
        <p>{isMobile ? "Se preferir, você também pode enviar um PDF completo em vez de fotografar." : "No computador, você poderá anexar um PDF completo, com a frente e o verso do documento."}</p>
      </aside>
      <div className="photo-instructions-reminder"><ShieldCheck size={18}/><span>Se a foto ficar escura, tremida ou cortada, tire novamente antes de continuar.</span></div>
      <button type="button" className="primary-button full photo-instructions-continue" onClick={() => setStep(4)}>Entendi, continuar <ChevronRight size={18}/></button>
    </section>}
    {step === 4 && <section className="flow-content">
      <span className="eyebrow">DOCUMENTAÇÃO</span><h1>{married ? <>Agora, os documentos<br/>de vocês dois.</> : <>Agora, seus<br/>documentos.</>}</h1>
      <p className="muted">{isMobile ? "No celular, fotografe a frente e o verso separadamente." : "No computador, envie um único PDF contendo a frente e o verso de cada documento."}</p>
      {typesLoading && <div className="document-types-status" role="status" aria-live="polite">Carregando a lista de documentos...</div>}
      {!typesLoading && typesError && <div className="document-types-error" role="alert">
        <p>{typesError}</p>
        <button type="button" className="secondary-button" onClick={() => void loadDocumentTypes()}>Tentar novamente</button>
      </div>}
      {!typesLoading && !typesError && types.length > 0 && owners.map(owner => <div className="choice-group" key={owner}>
        {married && <h2>{owner === "HOLDER" ? "Seus documentos" : `Documentos de ${spouseFirst || "cônjuge"}`}</h2>}
        <div className="document-list">{types.map(type => {
          const item = picked[pickKey(owner, type.id)];
          const complete = isMobile ? Boolean(item?.whole || (item?.front && item?.back)) : Boolean(item?.whole);
          return <article className="document-item document-item-expanded" key={type.id}>
            <div className="doc-icon"><FileText/></div>
            <div className="doc-info"><b>{type.name}</b><small>{type.description || (type.required ? "Documento solicitado" : "Opcional")}</small><span className={complete ? "doc-state uploaded" : "doc-state"}>{complete ? "Documento completo" : type.required ? "Obrigatório" : "Opcional"}</span></div>
            {isMobile ? <div className="document-sides">
              {item?.whole ? <div className="mobile-pdf-selected"><FileText size={16}/><span>{item.whole.file.name}</span><button type="button" className="scan-button scanned" onClick={() => void choosePdf(owner, type)}>Trocar PDF</button></div> : <>
              {(["front", "back"] as const).map(side => {
                const part = item?.[side];
                return <div className="document-side" key={side}>
                  <button className={part ? "scan-button scanned" : "scan-button"} onClick={() => scan(owner, type, side)}>{part ? <Check size={16}/> : <Camera size={16}/>}<span>{part ? "Trocar" : side === "front" ? "Fotografar frente" : "Fotografar verso"}</span></button>
                  {part?.preview && <img className="doc-preview" src={part.preview} alt={`${type.name} - ${side === "front" ? "frente" : "verso"}`}/>}
                </div>;
              })}
              <button type="button" className="scan-button mobile-pdf-button" onClick={() => void choosePdf(owner, type)}><FileText size={16}/><span>Ou enviar PDF completo</span></button>
              </>}
            </div> : <div className="document-pdf">
              <button className={item?.whole ? "scan-button scanned" : "scan-button"} onClick={() => scan(owner, type, "whole")}>{item?.whole ? <Check size={16}/> : <Upload size={16}/>}<span>{item?.whole ? "Trocar PDF" : "Enviar PDF frente e verso"}</span></button>
              {item?.whole && <small className="pdf-selected">{item.whole.file.name}</small>}
            </div>}
            {item && <button className="remove-file" onClick={() => removeDocument(owner, type.id)}>Remover documento</button>}
          </article>;
        })}</div>
      </div>)}
      <div className="upload-note"><ShieldCheck size={17}/> Arquivos de até 12 MB cada. O envio é feito diretamente ao armazenamento privado Cloudflare R2.</div>
      <button
        className="primary-button full"
        disabled={typesLoading || Boolean(typesError) || types.length === 0}
        onClick={() => {
          if (typesLoading || typesError || types.length === 0) {
            setError("A lista de documentos ainda não está disponível. Tente carregar novamente.");
            return;
          }
          const missing = getIncompleteDocuments();
          if (missing.length) {
            setError(`Complete: ${missing.map(incompleteLabel).join(", ")}.`);
            return;
          }

          const selectedFiles = getSelectedFiles();
          const selectionError = validateSelectedFiles(selectedFiles);
          if (selectionError) {
            setError(selectionError);
            return;
          }

          setError("");
          setStep(5);
        }}
      >Revisar envio <ChevronRight size={18}/></button>
    </section>}
    {step === 5 && <section className="flow-content">
      <span className="eyebrow">REVISÃO FINAL</span><h1>Está tudo<br/>pronto?</h1><p className="muted">Confira seus dados e documentos antes de enviar.</p>
      <div className="review-card">
        <div><UserRound/><span><small>Nome</small><b>{name}</b></span></div>
        <div><span className="review-spacer"/><span><small>Telefone</small><b>+55 {formattedPhone}</b></span></div>
        <div><span className="review-spacer"/><span><small>Estado civil</small><b>{married ? "Casado(a)" : "Solteiro(a)"}</b></span></div>
        {married && <div><Users/><span><small>Cônjuge</small><b>{spouseName}</b></span></div>}
        {married && <div><span className="review-spacer"/><span><small>Telefone do(a) cônjuge</small><b>+55 {formattedSpousePhone}</b></span></div>}
        <div><span className="review-spacer"/><span><small>Modalidade</small><b>{acquisitionType === "FINANCING" ? "Casa financiada" : "Casa por consórcio"}</b></span></div>
        <div><span className="review-spacer"/><span><small>Padrão da casa</small><b>{houseStandard === "BASIC" ? "Básica" : houseStandard === "STANDARD" ? "Padrão" : "Alto padrão"}</b></span></div>
      </div>
      <div className="review-card">{owners.flatMap(owner => Object.values(picked).filter(item => item.owner === owner)).map(item => <div key={pickKey(item.owner, item.type.id)}><FileText/><span><small>{item.owner === "SPOUSE" ? `Documento de ${spouseFirst || "cônjuge"}` : "Documento"}</small><b>{item.type.name} — {isMobile ? (item.whole ? "PDF completo" : `${item.front ? "Frente" : ""}${item.front && item.back ? " e " : ""}${item.back ? "Verso" : ""}`) : "PDF frente e verso"}</b></span><Check className="review-check"/></div>)}</div>
      <div className="privacy-hint"><ShieldCheck size={17}/> Ao enviar, sua solicitação será registrada e {agency.name} terá até 48 horas para entrar em contato.</div>
      <button className="primary-button full" disabled={loading} onClick={submit}>{loading ? "Enviando documentos ao ambiente seguro..." : "Enviar documentação"} <ArrowIcon/></button>
    </section>}
    {error && <div className="error-banner"><span>{error}</span><button onClick={() => setError("")}>Fechar</button></div>}
    <footer className="flow-footer">Seus dados são tratados conforme o {privacyButton("aviso de privacidade")}.</footer>

    {privacyOpen && <div className="modal-backdrop" onClick={() => setPrivacyOpen(false)}>
      <section className="detail-modal privacy-modal" role="dialog" aria-modal="true" aria-labelledby="privacy-modal-title" onClick={e => e.stopPropagation()}>
        <div className="modal-head"><div><span className="eyebrow">SEUS DADOS</span><h2 id="privacy-modal-title">Aviso de privacidade</h2></div><button type="button" className="icon-button" aria-label="Fechar aviso de privacidade" onClick={() => setPrivacyOpen(false)}><X/></button></div>
        <div className="privacy-modal-body"><PrivacyPolicy /></div>
        <div className="privacy-modal-actions">
          <button
            type="button"
            className="primary-button full"
            onClick={() => {
              setAccepted(true);
              setPrivacyOpen(false);
              setError("");
            }}
          >
            Li e aceito o aviso de privacidade
          </button>
        </div>
      </section>
    </div>}
  </main>;
}

function ArrowIcon() { return <ChevronRight size={18}/>; }
