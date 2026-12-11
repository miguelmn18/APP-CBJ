import { useEffect, useState } from "react";

/** Abertura da marca exibida antes da Home. */
export default function BrandIntro() {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    // Mantém a abertura visível tempo suficiente para completar o desenho.
    const leaveTimer = window.setTimeout(() => setLeaving(true), 5200);
    return () => window.clearTimeout(leaveTimer);
  }, []);

  return (
    <div
      className={`brand-intro${leaving ? " is-leaving" : ""}`}
      role="status"
      aria-label="Casa da Laje Construtora"
    >
      <div className="brand-intro-content">
        <svg
          className="brand-intro-symbol"
          viewBox="0 0 360 190"
          role="img"
          aria-label="Símbolo de uma casa"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            className="intro-house-outline"
            d="M80 34 H105 V72 L124 58 H264 L328 174 H286 L244 103 L207 174 H22 L80 72 Z"
          />
          <path
            className="intro-house-fill"
            d="M80 34 H105 V72 L124 58 H264 L328 174 H286 L244 103 L207 174 H22 L80 72 Z"
          />
          <path className="intro-yellow-roof" d="M120 16 H252 L318 170" />
        </svg>
        <div className="brand-intro-wordmark">
          <div className="brand-intro-title">CASA DA LAJE</div>
          <div className="brand-intro-subtitle">CONSTRUTORA</div>
        </div>
      </div>
    </div>
  );
}
