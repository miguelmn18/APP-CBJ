import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Camera, Check, ChevronLeft, ChevronRight, FileText, ShieldCheck, Upload, UserRound, X } from "lucide-react";
import { Camera as NativeCamera, CameraResultType, CameraSource } from "@capacitor/camera";
import { api } from "../api";
import type { DocumentType } from "../types";
import PrivacyPolicy from "./PrivacyPolicy";

type PickedFile = { file: File; preview: string; side: "front" | "back" | "whole" };
type Picked = { type: DocumentType; front?: PickedFile; back?: PickedFile; whole?: PickedFile };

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

const slides = [
  { icon: "🧭", title: "Como funciona?", body: "Você envia seus dados e documentos para que a equipe responsável possa avaliar sua solicitação e entrar em contato." },
  { icon: "📄", title: "Quais documentos?", body: "RG ou CNH, CPF quando necessário, comprovante de residência e comprovante de renda." },
  { icon: "🔒", title: "Seus dados protegidos", body: "Os arquivos serão enviados em ambiente privado e acessados somente por pessoas autorizadas." },
  { icon: "✨", title: "Você não paga nada agora", body: "O envio desta solicitação não gera cobrança. Condições, valores e eventual contratação serão explicados pela equipe." }
];

export default function Simulation() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [slide, setSlide] = useState(0);
  const [types, setTypes] = useState<DocumentType[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const phoneDigits = phone.replace(/\D/g, "").slice(0, 11);
  const formattedPhone = phoneDigits.length <= 2 ? phoneDigits : phoneDigits.length <= 6
    ? `(${phoneDigits.slice(0, 2)}) ${phoneDigits.slice(2)}`
    : phoneDigits.length <= 10
      ? `(${phoneDigits.slice(0, 2)}) ${phoneDigits.slice(2, 6)}-${phoneDigits.slice(6)}`
      : `(${phoneDigits.slice(0, 2)}) ${phoneDigits.slice(2, 7)}-${phoneDigits.slice(7)}`;
  const [acquisitionType, setAcquisitionType] = useState<"FINANCING" | "CONSORTIUM" | "">("");
  const [houseStandard, setHouseStandard] = useState<"BASIC" | "STANDARD" | "HIGH_STANDARD" | "">("");
  const [picked, setPicked] = useState<Record<string, Picked>>({});
  const [isMobile, setIsMobile] = useState(() => window.matchMedia("(max-width: 767px)").matches || Boolean((window as any).Capacitor?.isNativePlatform?.()));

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

  useEffect(() => {
    trackPublicEvent(analyticsSessionId, "ENTRY");
    api<DocumentType[]>("/public/document-types").then(setTypes).catch(e => setError(e.message));
  }, [analyticsSessionId]);

  useEffect(() => {
    if (step === 3) trackPublicEvent(analyticsSessionId, "DOCUMENTS_STARTED");
  }, [step, analyticsSessionId]);
  const progress = useMemo(() => [10, 28, 48, 72, 92][step] ?? 10, [step]);

  function fileFromDataUrl(dataUrl: string, filename: string) {
    const [head, data] = dataUrl.split(",");
    const mime = head.match(/:(.*?);/)?.[1] || "image/jpeg";
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new File([bytes], filename, { type: mime });
  }

  async function scan(type: DocumentType, side: "front" | "back" | "whole") {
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
      setPicked(prev => ({
        ...prev,
        [type.id]: {
          ...(prev[type.id] || { type }),
          type,
          [side]: { file, preview, side }
        }
      }));
    } catch (e: any) {
      if (e?.message) setError(e.message);
    }
  }

  function removeDocument(typeId: string) {
    setPicked(prev => {
      const copy = { ...prev };
      const item = copy[typeId];
      if (item) [item.front, item.back, item.whole].forEach(part => {
        if (part?.preview) URL.revokeObjectURL(part.preview);
      });
      delete copy[typeId];
      return copy;
    });
  }

  function getSelectedFiles() {
    return Object.values(picked).flatMap(item => {
      const parts = isMobile
        ? [item.front, item.back].filter((part): part is PickedFile => Boolean(part))
        : [item.whole].filter((part): part is PickedFile => Boolean(part));
      return parts.map(part => ({ type: item.type, ...part }));
    });
  }

  function getIncompleteDocuments() {
    return types.filter(type => {
      const item = picked[type.id];
      if (!item) return type.required;
      return isMobile
        ? Boolean(item.front) !== Boolean(item.back)
        : !item.whole;
    });
  }

  async function submit() {
    setError("");
    if (!acquisitionType || !houseStandard) return setError("Selecione a modalidade e o padrão da casa.");
    if (!name.trim() || phoneDigits.length < 10) return setError("Informe seu nome completo e um telefone válido.");
    if (!accepted) return setError("É necessário ler e aceitar o aviso de privacidade.");
    const incomplete = getIncompleteDocuments();
    if (incomplete.length) return setError(`Complete os documentos: ${incomplete.map(m => m.name).join(", ")}. ${isMobile ? "Envie frente e verso de cada documento iniciado." : "Envie um PDF com frente e verso de cada documento obrigatório."}`);
    setLoading(true);
    try {
      const selectedFiles = getSelectedFiles();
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
          fullName: name,
          phone: `+55${phoneDigits}`,
          acquisitionType,
          houseStandard,
          privacyAccepted: true,
          privacyVersion: import.meta.env.VITE_PRIVACY_VERSION || "v1",
          analyticsSessionId,
          documents: selectedFiles.map(item => ({
            documentTypeId: item.type.id,
            originalName: `${item.type.name} - ${item.side === "front" ? "FRENTE" : item.side === "back" ? "VERSO" : "FRENTE E VERSO"} - ${item.file.name}`,
            mimeType: item.file.type,
            sizeBytes: item.file.size
          }))
        })
      });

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

  if (done) return <main className="flow-shell"><section className="success-card">
    <div className="success-icon"><Check size={36}/></div><span className="eyebrow">ENVIO CONCLUÍDO</span>
    <h1>Recebemos sua documentação!</h1>
    <p>Sua documentação foi recebida. Você receberá uma notificação em até <b>48 horas</b> com o resultado da análise, pelo telefone informado.</p>
    <div className="success-detail"><ShieldCheck/> Seus documentos foram enviados para análise em ambiente privado.</div>
    <button className="primary-button full" onClick={() => navigate("/")}>Voltar ao início</button>
  </section></main>;

  return <main className="flow-shell">
    <header className="flow-header"><button className="icon-button" onClick={() => step === 0 ? navigate("/") : setStep(step - 1)}><ChevronLeft/></button><div><b>Casa da Laje · Consórcios</b><small>Etapa {step + 1} de 5</small></div><button className="icon-button" onClick={() => navigate("/")}><X/></button></header>
    <div className="progress-track"><i style={{ width: `${progress}%` }}/></div>
    {step === 0 && <section className="flow-content">
      <span className="eyebrow">SUA CASA, SEU PROJETO</span>
      <h1>Como você deseja<br/>conquistar sua casa?</h1>
      <p className="muted">Escolha uma modalidade e um padrão para sua solicitação.</p>

      <div className="choice-group">
        <h2>1. Modalidade de aquisição</h2>
        <div className="choice-grid">
          <button type="button" className={`choice-card ${acquisitionType === "FINANCING" ? "selected" : ""}`} aria-pressed={acquisitionType === "FINANCING"} onClick={() => setAcquisitionType("FINANCING")}>
            <span className="choice-symbol">⌂</span><b>Casa financiada</b><small>Quero adquirir por financiamento.</small>
            {acquisitionType === "FINANCING" && <Check className="choice-check"/>}
          </button>
          <button type="button" className={`choice-card ${acquisitionType === "CONSORTIUM" ? "selected" : ""}`} aria-pressed={acquisitionType === "CONSORTIUM"} onClick={() => setAcquisitionType("CONSORTIUM")}>
            <span className="choice-symbol">▦</span><b>Casa por consórcio</b><small>Quero adquirir por consórcio.</small>
            {acquisitionType === "CONSORTIUM" && <Check className="choice-check"/>}
          </button>
        </div>
      </div>

      <div className="choice-group">
        <h2>2. Padrão da casa</h2>
        <div className="choice-grid choice-grid-three">
          <button type="button" className={`choice-card ${houseStandard === "BASIC" ? "selected" : ""}`} aria-pressed={houseStandard === "BASIC"} onClick={() => setHouseStandard("BASIC")}>
            <span className="choice-symbol">⌂</span><b>Básica</b><small>Projeto essencial.</small>
            {houseStandard === "BASIC" && <Check className="choice-check"/>}
          </button>
          <button type="button" className={`choice-card ${houseStandard === "STANDARD" ? "selected" : ""}`} aria-pressed={houseStandard === "STANDARD"} onClick={() => setHouseStandard("STANDARD")}>
            <span className="choice-symbol">⌂</span><b>Padrão</b><small>Mais conforto.</small>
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
        <div className="phone-input-group"><span className="phone-country-code">+55</span><input value={formattedPhone} onChange={e => setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))} placeholder="(00) 00000-0000" inputMode="numeric" autoComplete="tel-national" aria-label="DDD e número de telefone"/></div>
        <small className="field-hint">Informe somente o DDD e o número do celular.</small>
      </label>
      <label className="consent"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)}/><span>Li e concordo com o <a href="#politica-privacidade">aviso de privacidade</a> e autorizo o uso dos dados para análise e contato sobre esta solicitação.</span></label>
      <button className="primary-button full" onClick={() => { if (name.trim().length < 3 || phoneDigits.length < 10 || !accepted) setError("Preencha seu nome, telefone e aceite o aviso de privacidade."); else setStep(3); }}>Continuar <ChevronRight size={18}/></button>
    </section>}
    {step === 3 && <section className="flow-content">
      <span className="eyebrow">DOCUMENTAÇÃO</span><h1>Agora, seus<br/>documentos.</h1>
      <p className="muted">{isMobile ? "No celular, fotografe a frente e o verso separadamente." : "No computador, envie um único PDF contendo a frente e o verso de cada documento."}</p>
      <div className="document-list">{types.map(type => {
        const item = picked[type.id];
        const complete = isMobile ? Boolean(item?.front && item?.back) : Boolean(item?.whole);
        return <article className="document-item document-item-expanded" key={type.id}>
          <div className="doc-icon"><FileText/></div>
          <div className="doc-info"><b>{type.name}</b><small>{type.description || (type.required ? "Documento solicitado" : "Opcional")}</small><span className={complete ? "doc-state uploaded" : "doc-state"}>{complete ? "Documento completo" : type.required ? "Obrigatório" : "Opcional"}</span></div>
          {isMobile ? <div className="document-sides">
            {(["front", "back"] as const).map(side => {
              const part = item?.[side];
              return <div className="document-side" key={side}>
                <button className={part ? "scan-button scanned" : "scan-button"} onClick={() => scan(type, side)}>{part ? <Check size={16}/> : <Camera size={16}/>}<span>{part ? "Trocar" : side === "front" ? "Fotografar frente" : "Fotografar verso"}</span></button>
                {part?.preview && <img className="doc-preview" src={part.preview} alt={`${type.name} - ${side === "front" ? "frente" : "verso"}`}/>}
              </div>;
            })}
          </div> : <div className="document-pdf">
            <button className={item?.whole ? "scan-button scanned" : "scan-button"} onClick={() => scan(type, "whole")}>{item?.whole ? <Check size={16}/> : <Upload size={16}/>}<span>{item?.whole ? "Trocar PDF" : "Enviar PDF frente e verso"}</span></button>
            {item?.whole && <small className="pdf-selected">{item.whole.file.name}</small>}
          </div>}
          {item && <button className="remove-file" onClick={() => removeDocument(type.id)}>Remover documento</button>}
        </article>;
      })}</div>
      <div className="upload-note"><ShieldCheck size={17}/> Arquivos de até 12 MB cada. O envio é feito diretamente ao armazenamento privado Cloudflare R2.</div>
      <button className="primary-button full" onClick={() => { const missing = getIncompleteDocuments(); if (missing.length) setError(`Complete: ${missing.map(m => m.name).join(", ")}.`); else setStep(4); }}>Revisar envio <ChevronRight size={18}/></button>
    </section>}
    {step === 4 && <section className="flow-content">
      <span className="eyebrow">REVISÃO FINAL</span><h1>Está tudo<br/>pronto?</h1><p className="muted">Confira seus dados e documentos antes de enviar.</p>
      <div className="review-card"><div><UserRound/><span><small>Nome</small><b>{name}</b></span></div><div><span className="review-spacer"/><span><small>Telefone</small><b>+55 {formattedPhone}</b></span></div><div><span className="review-spacer"/><span><small>Modalidade</small><b>{acquisitionType === "FINANCING" ? "Casa financiada" : "Casa por consórcio"}</b></span></div><div><span className="review-spacer"/><span><small>Padrão da casa</small><b>{houseStandard === "BASIC" ? "Básica" : houseStandard === "STANDARD" ? "Padrão" : "Alto padrão"}</b></span></div></div>
      <div className="review-card">{Object.values(picked).map(item => <div key={item.type.id}><FileText/><span><small>Documento</small><b>{item.type.name} — {isMobile ? `${item.front ? "Frente" : ""}${item.front && item.back ? " e " : ""}${item.back ? "Verso" : ""}` : "PDF frente e verso"}</b></span><Check className="review-check"/></div>)}</div>
      <div className="privacy-hint"><ShieldCheck size={17}/> Ao enviar, sua solicitação será registrada e a equipe terá até 48 horas para entrar em contato.</div>
      <button className="primary-button full" disabled={loading} onClick={submit}>{loading ? "Enviando documentos ao ambiente seguro..." : "Enviar documentação"} <ArrowIcon/></button>
    </section>}
    {error && <div className="error-banner"><span>{error}</span><button onClick={() => setError("")}>Fechar</button></div>}
    <footer className="flow-footer">Seus dados são tratados conforme o aviso de privacidade.</footer>
    <PrivacyPolicy />
  </main>;
}

function ArrowIcon() { return <ChevronRight size={18}/>; }
