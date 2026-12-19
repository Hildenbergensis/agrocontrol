import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  CalendarDays,
  ClipboardCheck,
  CloudOff,
  FileSpreadsheet,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Sprout,
  Wallet,
  Wifi,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErp } from '../contexts/ErpContext';
import { Badge, ToastContainer } from './ui';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
  badgeCount?: number;
}

export function Layout({ children }: { children: React.ReactNode }) {
  const { displayName, isDemoMode, signOut } = useAuth();
  const {
    organizacao,
    fazendas,
    safras,
    selectedFazendaId,
    setSelectedFazendaId,
    selectedSafraId,
    setSelectedSafraId,
    isOnline,
    pendingApontamentos,
    syncing,
    syncOfflineQueue,
    insumosCriticos,
    resetDemoData,
    error,
    refreshData,
  } = useErp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  const navItems: NavItem[] = [
    { to: '/', label: 'Dashboard', shortLabel: 'Início', icon: LayoutDashboard },
    { to: '/cadastros', label: 'Cadastros', shortLabel: 'Cadastros', icon: FolderKanban },
    { to: '/mapa', label: 'Mapa & CAR', shortLabel: 'Mapa', icon: MapPin },
    { to: '/cotacoes', label: 'Cotações & Pedidos', shortLabel: 'Cotações', icon: FileSpreadsheet },
    {
      to: '/estoque',
      label: 'Estoque & NFs',
      shortLabel: 'Estoque',
      icon: PackageCheck,
      badgeCount: insumosCriticos.length || undefined,
    },
    {
      to: '/apontamentos',
      label: 'Apontamentos',
      shortLabel: 'Campo',
      icon: ClipboardCheck,
      badgeCount: pendingApontamentos.length || undefined,
    },
    { to: '/financeiro', label: 'Financeiro', shortLabel: 'Financeiro', icon: Wallet },
    { to: '/calendario', label: 'Calendário', shortLabel: 'Agenda', icon: CalendarDays },
  ];

  const bottomNavItems = [
    navItems[0], // Início
    navItems[5], // Campo / Apontamentos
    navItems[4], // Estoque
    navItems[6], // Financeiro
    navItems[7], // Agenda
  ];

  const currentTitle =
    navItems.find((item) =>
      item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to),
    )?.label ?? 'AgroControl ERP';

  const renderSidebarLinks = (onNavigate?: () => void) => (
    <nav className="flex-1 space-y-1 px-3 py-3 overflow-y-auto">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-agro-700 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-agro-50 hover:text-agro-900'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-5 w-5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badgeCount && item.badgeCount > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      isActive ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {item.badgeCount}
                  </span>
                )}
              </>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 bg-white z-30 no-print">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-agro-700 text-white shadow-sm">
            <Sprout className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 leading-tight">AgroControl ERP</p>
            <p className="text-xs text-slate-500 truncate">
              {organizacao?.nome ?? 'Gestão Rural Familiar'}
            </p>
          </div>
        </div>

        {renderSidebarLinks()}

        <div className="border-t border-slate-100 p-4 space-y-3">
          {isDemoMode && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-900">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">Modo Demonstração</span>
                <button
                  type="button"
                  onClick={() => void resetDemoData()}
                  title="Restaurar dados iniciais"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium bg-amber-100 hover:bg-amber-200 transition-colors"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>
              <p className="mt-1 text-[11px] text-amber-800/90">
                Dados salvos localmente no navegador.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-800 truncate">{displayName}</p>
              <p className="text-[11px] text-slate-500 truncate">
                {organizacao?.cidade ? `${organizacao.cidade}/${organizacao.uf}` : 'Produtor Rural'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              title="Sair"
              className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Drawer Mobile */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-4 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-agro-700 text-white">
                  <Sprout className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900">AgroControl ERP</p>
                  <p className="text-[11px] text-slate-500 truncate">{organizacao?.nome}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Fechar menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {renderSidebarLinks(() => setMobileMenuOpen(false))}

            <div className="border-t border-slate-100 p-4 space-y-2.5">
              {isDemoMode && (
                <button
                  type="button"
                  onClick={() => {
                    void resetDemoData();
                    setMobileMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restaurar Dados Demo
                </button>
              )}
              <button
                type="button"
                onClick={() => void signOut()}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-red-50 hover:text-red-700 hover:border-red-200"
              >
                <LogOut className="h-4 w-4" />
                Sair ({displayName})
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden rounded-lg p-2 -ml-2 text-slate-600 hover:bg-slate-100"
                aria-label="Abrir menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  {currentTitle}
                </h1>
              </div>
              {isDemoMode && (
                <Badge variant="amber" className="hidden sm:inline-flex">
                  Modo Demo
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap justify-end">
              {/* Indicador Online/Offline */}
              <button
                type="button"
                onClick={() => void syncOfflineQueue()}
                disabled={syncing || pendingApontamentos.length === 0}
                title={
                  pendingApontamentos.length > 0
                    ? 'Clique para sincronizar pendências offline'
                    : isOnline
                      ? 'Conectado'
                      : 'Sem internet'
                }
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  !isOnline
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : pendingApontamentos.length > 0
                      ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {syncing ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : isOnline ? (
                  <Wifi className="h-3.5 w-3.5" />
                ) : (
                  <CloudOff className="h-3.5 w-3.5" />
                )}
                <span>{isOnline ? 'Online' : 'Offline'}</span>
                {pendingApontamentos.length > 0 && (
                  <span className="rounded-full bg-amber-200 px-1.5 text-[10px] font-bold text-amber-950">
                    {pendingApontamentos.length} pend.
                  </span>
                )}
              </button>

              {/* Seletor de Fazenda */}
              <select
                aria-label="Filtrar fazenda"
                value={selectedFazendaId}
                onChange={(e) => setSelectedFazendaId(e.target.value)}
                className="hidden md:block h-8 max-w-[200px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 focus:border-agro-600 focus:outline-none focus:ring-2 focus:ring-agro-600/20"
              >
                <option value="all">Todas as fazendas</option>
                {fazendas.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nome}
                  </option>
                ))}
              </select>

              {/* Seletor de Safra */}
              <select
                aria-label="Filtrar safra"
                value={selectedSafraId}
                onChange={(e) => setSelectedSafraId(e.target.value)}
                className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 focus:border-agro-600 focus:outline-none focus:ring-2 focus:ring-agro-600/20"
              >
                <option value="all">Todas as safras</option>
                {safras.map((s) => (
                  <option key={s.id} value={s.id}>
                    Safra {s.nome}
                    {s.ativa ? ' (Ativa)' : ''}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void refreshData()}
                title="Atualizar dados"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                aria-label="Atualizar dados"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>

          {error && (
            <div className="bg-amber-50 border-t border-amber-200 px-4 sm:px-6 py-2 text-xs text-amber-900 flex items-center justify-between gap-2">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void refreshData()}
                className="font-semibold underline shrink-0"
              >
                Tentar novamente
              </button>
            </div>
          )}
        </header>

        {/* Área da página */}
        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Bottom Navigation Mobile (uso fácil no campo) */}
      <nav
        aria-label="Navegação móvel"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur px-1 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex items-center justify-around no-print"
      >
        {bottomNavItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center min-w-[60px] py-1 px-1.5 rounded-lg text-[10px] font-medium transition-colors ${
                  isActive ? 'text-agro-700' : 'text-slate-500 hover:text-slate-800'
                }`
              }
            >
              <Icon className="h-5 w-5 mb-0.5" />
              <span className="truncate">{item.shortLabel}</span>
              {item.badgeCount && item.badgeCount > 0 && (
                <span className="absolute top-0.5 right-2 h-4 min-w-[16px] rounded-full bg-amber-500 px-1 text-[9px] font-bold text-white flex items-center justify-center">
                  {item.badgeCount}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <ToastContainer />
    </div>
  );
}
