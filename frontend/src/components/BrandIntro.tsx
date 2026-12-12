import { useEffect, useState } from "react";

/**
 * Abertura animada da Casa da Laje.
 * O símbolo foi redesenhado para reproduzir a silhueta azul e o traço
 * amarelo angular da referência enviada.
 */
export default function BrandIntro() {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    // Tempo suficiente para desenhar o símbolo e revelar o nome.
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
          aria-label="Símbolo azul de uma casa com traço amarelo"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Silhueta azul: chaminé, telhado e recorte interno da casa. */}
          <path
            className="intro-house-outline"
            d="
              M22 174
              L80 72
              V34
              H105
              V72
              L124 58
              H264
              L328 174
              H286
              L244 103
              L207 174
              Z
            "
          />
          <path
            className="intro-house-fill"
            d="
              M22 174
              L80 72
              V34
              H105
              V72
              L124 58
              H264
              L328 174
              H286
              L244 103
              L207 174
              Z
            "
          />

          {/* Traço amarelo independente, com o mesmo ângulo da referência. */}
          <path
            className="intro-yellow-roof"
            d="M124 18 H264 L350 169"
          />
        </svg>

        <div className="brand-intro-wordmark">
          <div className="brand-intro-title">CASA DA LAJE</div>
          <div className="brand-intro-subtitle">CONSTRUTORA</div>
        </div>
      </div>
    </div>
  );
}
