import { useEffect, useRef } from "react";
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router-dom";

import Home from "./pages/Home";
import Simulation from "./pages/Simulation";
import AdminLogin from "./pages/AdminLogin";
import AdminDashboard from "./pages/AdminDashboard";
import BrandIntro from "./components/BrandIntro";

/**
 * Mantém um histórico das rotas visitadas dentro do aplicativo.
 * O botão usa esse histórico para voltar à rota anterior sem mandar
 * o usuário para fora do sistema.
 */
function GlobalBackButton() {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();

  const historyStack = useRef<string[]>([location.pathname + location.search]);
  const currentLocation = location.pathname + location.search;

  useEffect(() => {
    const stack = historyStack.current;
    const lastLocation = stack[stack.length - 1];

    if (lastLocation === currentLocation) return;

    if (navigationType === "POP") {
      // O navegador já voltou/avançou. Sincroniza a pilha interna.
      const previousIndex = stack.lastIndexOf(currentLocation);

      if (previousIndex >= 0) {
        stack.splice(previousIndex + 1);
      } else {
        stack.push(currentLocation);
      }
      return;
    }

    if (navigationType === "REPLACE") {
      stack[stack.length - 1] = currentLocation;
      return;
    }

    // PUSH: uma nova página foi aberta dentro do aplicativo.
    stack.push(currentLocation);
  }, [currentLocation, navigationType]);

  const canGoBack = historyStack.current.length > 1;

  function handleBack() {
    const stack = historyStack.current;

    if (stack.length > 1) {
      // Remove a página atual antes de voltar para a anterior.
      stack.pop();
      navigate(-1);
      return;
    }

    // Acesso direto à página: oferece um destino seguro dentro do app.
    if (location.pathname !== "/") {
      navigate("/", { replace: true });
    }
  }

  // Na página inicial não há uma página anterior dentro do aplicativo.
  if (location.pathname === "/") return null;

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label="Voltar para a página anterior"
      title="Voltar"
      className="global-back-button"
      disabled={!canGoBack && location.pathname === "/"}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M19 12H5M12 19l-7-7 7-7"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>Voltar</span>
    </button>
  );
}

export default function App() {
  const location = useLocation();
  const showBrandIntro = location.pathname === "/";

  return (
    <>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/simular" element={<Simulation />} />
        <Route path="/admin" element={<AdminLogin />} />
        <Route path="/admin/painel" element={<AdminDashboard />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      <GlobalBackButton />

      {showBrandIntro && <BrandIntro />}

      <style>{`
        .global-back-button {
          position: fixed;
          top: max(16px, env(safe-area-inset-top));
          left: max(16px, env(safe-area-inset-left));
          z-index: 9998;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-height: 42px;
          padding: 0 15px;
          border: 1px solid rgba(20, 35, 60, 0.14);
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.94);
          color: #172b4d;
          font: inherit;
          font-size: 14px;
          font-weight: 600;
          line-height: 1;
          cursor: pointer;
          box-shadow: 0 4px 16px rgba(15, 35, 65, 0.12);
          -webkit-tap-highlight-color: transparent;
          backdrop-filter: blur(10px);
          transition: transform 160ms ease, background 160ms ease,
            box-shadow 160ms ease;
        }

        .global-back-button:hover {
          background: #ffffff;
          box-shadow: 0 6px 20px rgba(15, 35, 65, 0.17);
          transform: translateY(-1px);
        }

        .global-back-button:active {
          transform: scale(0.97);
        }

        .global-back-button:focus-visible {
          outline: 3px solid rgba(35, 105, 190, 0.35);
          outline-offset: 3px;
        }

        @media (max-width: 480px) {
          .global-back-button {
            top: max(12px, env(safe-area-inset-top));
            left: max(12px, env(safe-area-inset-left));
            min-height: 40px;
            padding: 0 13px;
            font-size: 13px;
          }
        }
      `}</style>
    </>
  );
}
