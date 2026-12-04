
import {
  ArrowRight,
  ShieldCheck,
  Clock3,
  FileCheck2,
  Smartphone,
} from "lucide-react";

import { Link } from "react-router-dom";
import Brand from "../components/Brand";

export default function Home() {
  return (
    <main className="page-shell home-page">
      <header className="topbar">
        <Brand />

        <a
          href="/admin"
          className="admin-link"
          aria-label="Acessar área administrativa"
        >
          Área administrativa
        </a>
      </header>

      <section className="hero" aria-labelledby="home-title">
        <div className="eyebrow">
          <span className="pulse" aria-hidden="true" />
          SIMPLES, DIGITAL E SEGURO
        </div>

        <h1 id="home-title">
          <span className="desktop-headline">
            Seu patrimônio do futuro começa a ser construído{" "}
            <em>hoje.</em>
          </span>

          <span className="mobile-headline">
            O lar que você sempre quis, com um plano feito para o{" "}
            <em>seu bolso.</em>
          </span>
        </h1>

        <p className="hero-copy">
          <span className="desktop-copy">
            Envie seus documentos pelo celular e dê início à sua solicitação
            de consórcio
          </span>

          <span className="mobile-copy">
            Simule seu consórcio e faça sua solicitação de forma simples,
            direto pelo celular.
          </span>

          <span className="hero-no-cost">
            sem pagar nada nesta etapa.
          </span>
        </p>

        {/* ILUSTRAÇÃO ANIMADA */}
        <div className="hero-art" aria-hidden="true">
          {/* Órbitas e esferas */}
          <div className="orbit orbit-one">
            <span className="orbit-sphere sphere-one" />
          </div>

          <div className="orbit orbit-two">
            <span className="orbit-sphere sphere-two" />
          </div>

          {/* Telefone animado */}
          <div className="phone-card">
            <div className="phone-notch" />

            <div className="phone-inner">
              <div className="phone-label">
                SUA SOLICITAÇÃO
              </div>

              <div className="phone-check">
                <FileCheck2 size={30} />
              </div>

              <strong>
                Documentos
                <br />
                em segurança
              </strong>

              <span className="phone-progress">
                <i />
              </span>

              <small>
                Envio simples pelo celular
              </small>
            </div>
          </div>

          {/* Aviso flutuante */}
          <div className="floating-note">
            <Clock3 size={17} aria-hidden="true" />

            <span>
              <b>Até 48 horas</b>
              <small>Retorno da equipe</small>
            </span>
          </div>
        </div>
      </section>

      {/* VANTAGENS */}
      <section
        className="benefits"
        aria-label="Vantagens do atendimento"
      >
        <div>
          <span className="benefit-icon">
            <Smartphone aria-hidden="true" />
          </span>

          <b>100% pelo celular</b>
          <small>Sem precisar imprimir documentos.</small>
        </div>

        <div>
          <span className="benefit-icon">
            <ShieldCheck aria-hidden="true" />
          </span>

          <b>Envio protegido</b>
          <small>Seus arquivos não ficam públicos.</small>
        </div>

        <div>
          <span className="benefit-icon">
            <Clock3 aria-hidden="true" />
          </span>

          <b>Retorno em até 48h</b>
          <small>Nossa equipe entrará em contato.</small>
        </div>
      </section>

      {/* CHAMADA PARA AÇÃO */}
      <section
        className="home-action"
        aria-label="Comece sua simulação"
      >
        <div className="home-action-copy">
          <span className="home-action-kicker">
            PRONTO PARA COMEÇAR?
          </span>

          <h2>
            Dê o primeiro passo para sua conquista.
          </h2>

          <p>
            Faça sua simulação de forma simples e continue pelo celular.
          </p>
        </div>

        <Link to="/simular" className="primary-button home-cta">
          <span>Simular consórcio</span>

          <span className="home-cta-arrow">
            <ArrowRight size={20} aria-hidden="true" />
          </span>
        </Link>

        <div className="trust-line">
          <ShieldCheck size={16} aria-hidden="true" />
          Seus documentos são enviados em ambiente protegido.
        </div>
      </section>

      {/* RODAPÉ */}
      <footer>
        © {new Date().getFullYear()} Consórcio.
        <a href="/privacidade">Aviso de privacidade</a>
      </footer>
    </main>
  );
}
