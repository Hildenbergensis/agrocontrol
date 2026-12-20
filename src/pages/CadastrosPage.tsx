import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Beef,
  CalendarRange,
  Map as MapIcon,
  Package,
  Tag,
  Tractor,
  Truck,
  Users,
} from 'lucide-react';
import { useErp } from '../contexts/ErpContext';
import { FornecedoresTab } from '../components/cadastros/FornecedoresTab';
import { ClientesTab } from '../components/cadastros/ClientesTab';
import { InsumosTab } from '../components/cadastros/InsumosTab';
import { FazendasTalhoesTab } from '../components/cadastros/FazendasTalhoesTab';
import { SafrasCulturasTab } from '../components/cadastros/SafrasCulturasTab';
import { AnimaisTab } from '../components/cadastros/AnimaisTab';
import { MaquinasTab } from '../components/cadastros/MaquinasTab';
import { CategoriasTab } from '../components/cadastros/CategoriasTab';

type TabKey =
  | 'fornecedores'
  | 'clientes'
  | 'insumos'
  | 'propriedades'
  | 'safras'
  | 'animais'
  | 'maquinas'
  | 'categorias';

interface TabDef {
  key: TabKey;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  count: number;
  alertCount?: number;
}

const VALID_TABS = new Set<TabKey>([
  'fornecedores',
  'clientes',
  'insumos',
  'propriedades',
  'safras',
  'animais',
  'maquinas',
  'categorias',
]);

export function CadastrosPage() {
  const {
    fornecedores,
    clientes,
    insumos,
    insumosCriticos,
    fazendas,
    talhoes,
    safras,
    culturas,
    lotesAnimais,
    maquinas,
    categoriasPersonalizadas,
    loading,
  } = useErp();

  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') as TabKey | null;
  const activeTab: TabKey = rawTab && VALID_TABS.has(rawTab) ? rawTab : 'fornecedores';

  const setActiveTab = (tab: TabKey) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const tabs: TabDef[] = useMemo(
    () => [
      {
        key: 'fornecedores',
        label: 'Fornecedores',
        shortLabel: 'Fornecedores',
        icon: Truck,
        count: fornecedores.length,
      },
      {
        key: 'clientes',
        label: 'Clientes',
        shortLabel: 'Clientes',
        icon: Users,
        count: clientes.length,
      },
      {
        key: 'insumos',
        label: 'Produtos / Insumos',
        shortLabel: 'Insumos',
        icon: Package,
        count: insumos.length,
        alertCount: insumosCriticos.length,
      },
      {
        key: 'propriedades',
        label: 'Propriedades & Talhões',
        shortLabel: 'Fazendas',
        icon: MapIcon,
        count: fazendas.length + talhoes.length,
      },
      {
        key: 'safras',
        label: 'Safras & Culturas',
        shortLabel: 'Safras',
        icon: CalendarRange,
        count: safras.length + culturas.length,
      },
      {
        key: 'animais',
        label: 'Animais / Rebanho',
        shortLabel: 'Rebanho',
        icon: Beef,
        count: lotesAnimais.length,
      },
      {
        key: 'maquinas',
        label: 'Equipamentos / Máquinas',
        shortLabel: 'Máquinas',
        icon: Tractor,
        count: maquinas.length,
      },
      {
        key: 'categorias',
        label: 'Categorias',
        shortLabel: 'Categorias',
        icon: Tag,
        count: categoriasPersonalizadas.length,
      },
    ],
    [
      fornecedores.length,
      clientes.length,
      insumos.length,
      insumosCriticos.length,
      fazendas.length,
      talhoes.length,
      safras.length,
      culturas.length,
      lotesAnimais.length,
      maquinas.length,
      categoriasPersonalizadas.length,
    ],
  );

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-1">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">Cadastros</h1>
        <p className="text-sm text-slate-500">
          Gerencie fornecedores, clientes, insumos, propriedades, safras, rebanho e máquinas da
          operação rural.
        </p>
      </div>

      {/* Navegação por abas responsiva */}
      <div className="border-b border-slate-200 -mx-4 px-4 sm:mx-0 sm:px-0">
        <nav
          role="tablist"
          aria-label="Categorias de cadastros"
          className="flex gap-1 overflow-x-auto lg:flex-wrap lg:overflow-visible pb-px scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.key)}
                className={`group relative inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors shrink-0 ${
                  isActive
                    ? 'border-agro-700 text-agro-800 bg-agro-50/50 rounded-t-lg'
                    : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-agro-700' : 'text-slate-400 group-hover:text-slate-600'
                  }`}
                />
                <span className="hidden lg:inline">{tab.label}</span>
                <span className="lg:hidden">{tab.shortLabel}</span>
                <span
                  className={`inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                    isActive
                      ? 'bg-agro-100 text-agro-800'
                      : 'bg-slate-100 text-slate-600 group-hover:bg-slate-200'
                  }`}
                >
                  {tab.count}
                </span>
                {tab.alertCount && tab.alertCount > 0 ? (
                  <span
                    className="inline-flex h-2 w-2 rounded-full bg-amber-500"
                    title={`${tab.alertCount} item(ns) com estoque baixo/crítico`}
                  />
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Conteúdo da aba ativa */}
      {loading && fornecedores.length === 0 && fazendas.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-500">Carregando cadastros…</div>
      ) : (
        <div role="tabpanel" className="pb-6">
          {activeTab === 'fornecedores' && <FornecedoresTab />}
          {activeTab === 'clientes' && <ClientesTab />}
          {activeTab === 'insumos' && <InsumosTab />}
          {activeTab === 'propriedades' && <FazendasTalhoesTab />}
          {activeTab === 'safras' && <SafrasCulturasTab />}
          {activeTab === 'animais' && <AnimaisTab />}
          {activeTab === 'maquinas' && <MaquinasTab />}
          {activeTab === 'categorias' && <CategoriasTab />}
        </div>
      )}
    </div>
  );
}

export default CadastrosPage;
