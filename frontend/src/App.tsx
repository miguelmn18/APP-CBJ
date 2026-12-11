import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import Home from "./pages/Home";
import Simulation from "./pages/Simulation";
import AdminLogin from "./pages/AdminLogin";
import AdminDashboard from "./pages/AdminDashboard";
import BrandIntro from "./components/BrandIntro";

export default function App() {
  const location = useLocation();
  const showBrandIntro = location.pathname === "/";

  return <>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/simular" element={<Simulation />} />
      <Route path="/admin" element={<AdminLogin />} />
      <Route path="/admin/painel" element={<AdminDashboard />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    {showBrandIntro && <BrandIntro />}
  </>;
}
