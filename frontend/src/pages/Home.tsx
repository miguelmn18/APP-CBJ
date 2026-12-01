import { ArrowRight, ShieldCheck, Clock3, FileCheck2, Smartphone } from "lucide-react";
import { Link } from "react-router-dom";
import Brand from "../components/Brand";

export default function Home() {
  return <main className="page-shell">
    <header className="topbar"><Brand /><a href="/admin" className="admin-link">Área administrativa</a></header>
    <section className="hero">
      <div className="eyebrow"><span className="pulse" /> SIMPLES, DIGITAL E SEGURO</div>
      <h1>Seu próximo passo começa <em>aqui.</em></h1>
      <p className="hero-copy">Envie seus documentos pelo celular e dê início à sua solicitação de consórcio, sem pagar nada nesta etapa.</p>
      <Link to="/simular" className="primary-button">Simular consórcio <ArrowRight size={19}/></Link>
      <div className="trust-line"><ShieldCheck size={16}/> Seus documentos são enviados em ambiente protegido.</div>
      <div className="hero-art">
        <div className="orbit orbit-one"/><div className="orbit orbit-two"/>
        <div className="phone-card">
          <div className="phone-notch"/>
          <div className="phone-inner">
            <div className="phone-label">SUA SOLICITAÇÃO</div>
            <div className="phone-check"><FileCheck2 size={30}/></div>
            <strong>Documentos<br/>em segurança</strong>
            <span className="phone-progress"><i/></span>
            <small>Envio simples pelo celular</small>
          </div>
        </div>
        <div className="floating-note"><Clock3 size={17}/><span><b>Até 48 horas</b><small>Retorno da equipe</small></span></div>
      </div>
    </section>
    <section className="benefits">
      <div><span className="benefit-icon"><Smartphone/></span><b>100% pelo celular</b><small>Sem precisar imprimir documentos.</small></div>
      <div><span className="benefit-icon"><ShieldCheck/></span><b>Envio protegido</b><small>Seus arquivos não ficam públicos.</small></div>
      <div><span className="benefit-icon"><Clock3/></span><b>Retorno em até 48h</b><small>Nossa equipe entrará em contato.</small></div>
    </section>
    <footer>© {new Date().getFullYear()} Consórcio. <a href="/privacidade">Aviso de privacidade</a></footer>
  </main>;
}
