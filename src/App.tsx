import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErpProvider } from './contexts/ErpContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';

const CadastrosPage = lazy(() =>
  import('./pages/CadastrosPage').then((m) => ({ default: m.CadastrosPage })),
);
const MapaCarPage = lazy(() =>
  import('./pages/MapaCarPage').then((m) => ({ default: m.MapaCarPage })),
);
const CotacoesPage = lazy(() =>
  import('./pages/CotacoesPage').then((m) => ({ default: m.CotacoesPage })),
);
const EstoquePage = lazy(() =>
  import('./pages/EstoquePage').then((m) => ({ default: m.EstoquePage })),
);
const ApontamentosPage = lazy(() =>
  import('./pages/ApontamentosPage').then((m) => ({ default: m.ApontamentosPage })),
);
const FinanceiroPage = lazy(() =>
  import('./pages/FinanceiroPage').then((m) => ({ default: m.FinanceiroPage })),
);
const CalendarioPage = lazy(() =>
  import('./pages/CalendarioPage').then((m) => ({ default: m.CalendarioPage })),
);

function PageLoadingFallback() {
  return (
    <div className="min-h-[320px] flex flex-col items-center justify-center gap-2.5 text-slate-500">
      <Loader2 className="h-7 w-7 animate-spin text-agro-700" />
      <p className="text-xs font-medium">Carregando módulo…</p>
    </div>
  );
}

function ProtectedRoutes() {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-agro-700" />
        <p className="text-sm font-medium text-slate-600">Carregando AgroControl ERP…</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <ErpProvider>
      <Layout>
        <Suspense fallback={<PageLoadingFallback />}>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/cadastros" element={<CadastrosPage />} />
            <Route path="/mapa" element={<MapaCarPage />} />
            <Route path="/cotacoes" element={<CotacoesPage />} />
            <Route path="/estoque" element={<EstoquePage />} />
            <Route path="/apontamentos" element={<ApontamentosPage />} />
            <Route path="/financeiro" element={<FinanceiroPage />} />
            <Route path="/calendario" element={<CalendarioPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Layout>
    </ErpProvider>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/*" element={<ProtectedRoutes />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
