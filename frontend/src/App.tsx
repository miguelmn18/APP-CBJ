import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router-dom";

import Home from "./pages/Home";
import BrandIntro from "./components/BrandIntro";

/* -------------------------------------------------------------------------- */
/*  Code splitting                                                            */
/*  A Home continua no bundle principal (primeira tela, sem espera extra).    */
/*  As demais páginas só são baixadas quando necessárias.                     */
/* -------------------------------------------------------------------------- */

const loadSimulation = () => import("./pages/Simulation");
const loadPrivacyPolicy = () => import("./pages/PrivacyPolicy");
const loadAdminLogin = () => import("./pages/AdminLogin");
const loadAdminDashboard = () => import("./pages/AdminDashboard");

const Simulation = lazy(loadSimulation);
const PrivacyPolicy = lazy(loadPrivacyPolicy);
const AdminLogin = lazy(loadAdminLogin);
const AdminDashboard = lazy(loadAdminDashboard);

/** Pré-carrega uma página sem nunca gerar erro (offline, rede ruim etc.). */
const safePreload = (loader: () => Promise<unknown>) => () => {
  loader().catch(() => undefined);
};

const PREFETCH_BY_PATH: Record<string, () => void> = {
  "/simular": safePreload(loadSimulation),
  "/privacidade": safePreload(loadPrivacyPolicy),
  "/admin": safePreload(loadAdminLogin),
  "/admin/painel": safePreload(loadAdminDashboard),
};

/** Evita gastar dados quando o usuário ativou economia de dados / rede lenta. */
function canPrefetch() {
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;

  if (!connection) return true;
  if (connection.saveData) return false;
  return !["slow-2g", "2g"].includes(connection.effectiveType ?? "");
}

/**
 * 1) Quando o navegador está ocioso, baixa a página de simulação
 *    (próximo passo natural do cliente).
 * 2) Ao encostar o dedo / passar o mouse em qualquer link interno,
 *    baixa a página de destino antes do clique terminar.
 */
function usePrefetchPages() {
  useEffect(() => {
    if (!canPrefetch()) return;

    const idle =
      typeof window.requestIdleCallback === "function"
        ? (cb: () => void) => window.requestIdleCallback(cb, { timeout: 4000 })
        : (cb: () => void) => window.setTimeout(cb, 2000);

    idle(PREFETCH_BY_PATH["/simular"]);

    const onIntent = (event: Event) => {
      const target = event.target as Element | null;
      const link = target?.closest?.("a[href]") as HTMLAnchorElement | null;

      if (!link || link.origin !== window.location.origin) return;
      PREFETCH_BY_PATH[link.pathname]?.();
    };

    document.addEventListener("touchstart", onIntent, { passive: true });
    document.addEventListener("mouseover", onIntent, { passive: true });

    return () => {
      document.removeEventListener("touchstart", onIntent);
      document.removeEventListener("mouseover", onIntent);
    };
  }, []);
}

/* -------------------------------------------------------------------------- */
/*  Utilitários de navegação                                                  */
/* -------------------------------------------------------------------------- */

/** Ao abrir uma nova página, começa do topo (essencial no mobile). */
function ScrollToTop() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    if (navigationType === "POP") return; // voltar/avançar: o navegador restaura
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname, navigationType]);

  return null;
}

/** Fallback leve enquanto a página carrega: só uma barrinha no topo, em CSS. */
function PageFallback() {
  return <div className="route-loading" role="status" aria-label="Carregando" />;
}

/**
 * Mantém um histórico das rotas visitadas dentro do aplicativo.
 * O botão usa esse histórico para voltar à rota anterior sem mandar
 * o usuário para fora do sistema.
 */
const GlobalBackButton = memo(function GlobalBackButton() {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();

  const currentLocation = location.pathname + location.search;
  const historyStack = useRef<string[]>([currentLocation]);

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

  const handleBack = useCallback(() => {
    const stack = historyStack.current;

    if (stack.length > 1) {
      // Remove a página atual antes de voltar para a anterior.
      stack.pop();
      navigate(-1);
      return;
    }

    // Acesso direto à página: oferece um destino seguro dentro do app.
    navigate("/", { replace: true });
  }, [navigate]);

  // O simulador possui seu próprio botão de etapa (<). O botão global "Voltar"
  // usa o histórico de rotas e poderia mandar o cliente direto para a Home.
  if (location.pathname === "/" || location.pathname === "/simular") return null;

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label="Voltar para a página anterior"
      title="Voltar"
      className="global-back-button"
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
});

/* -------------------------------------------------------------------------- */
/*  Intro da marca: aparece só na primeira visita da sessão                   */
/*  (antes ela reiniciava toda vez que o cliente voltava para a Home)         */
/* -------------------------------------------------------------------------- */

const INTRO_KEY = "brand-intro-seen";

function readIntroSeen() {
  try {
    return sessionStorage.getItem(INTRO_KEY) === "1";
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/*  Estilos (constante fora do componente: não é recriada a cada render)      */
/* -------------------------------------------------------------------------- */

const APP_STYLES = `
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
    touch-action: manipulation; /* remove o atraso de toque no mobile */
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
      /* blur em tempo real pesa no celular: fundo sólido é mais fluido */
      background: #ffffff;
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .global-back-button { transition: none; }
  }

  /* Barra de carregamento entre páginas (só CSS, sem JS) */
  .route-loading {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 3px;
    z-index: 9999;
    overflow: hidden;
    background: rgba(35, 105, 190, 0.12);
  }

  .route-loading::after {
    content: "";
    position: absolute;
    inset: 0;
    width: 40%;
    background: #2369be;
    border-radius: 3px;
    animation: route-loading-slide 0.9s ease-in-out infinite;
  }

  @keyframes route-loading-slide {
    from { transform: translateX(-100%); }
    to   { transform: translateX(350%); }
  }
`;

/* -------------------------------------------------------------------------- */
/*  App                                                                       */
/* -------------------------------------------------------------------------- */

export default function App() {
  const location = useLocation();
  const [introSeen, setIntroSeen] = useState(readIntroSeen);

  usePrefetchPages();

  const isHome = location.pathname === "/";
  const showBrandIntro = isHome && !introSeen;

  // Ao sair da Home pela primeira vez, marca a intro como já exibida.
  useEffect(() => {
    if (isHome || introSeen) return;

    try {
      sessionStorage.setItem(INTRO_KEY, "1");
    } catch {
      /* navegação privada / storage bloqueado: ignora */
    }
    setIntroSeen(true);
  }, [isHome, introSeen]);

  return (
    <>
      <ScrollToTop />

      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/simular" element={<Simulation />} />
          <Route path="/privacidade" element={<PrivacyPolicy />} />
          <Route path="/admin" element={<AdminLogin />} />
          <Route path="/admin/painel" element={<AdminDashboard />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>

      <GlobalBackButton />

      {showBrandIntro && <BrandIntro />}

      <style>{APP_STYLES}</style>
    </>
  );
}