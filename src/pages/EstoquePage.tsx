import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  History,
  Layers,
  PackageCheck,
  Plus,
  Search,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import type {
  CategoriaInsumo,
  Insumo,
  NotaFiscalEntrada,
  TipoMovimentacaoEstoque,
} from '../types/erp';
import { useErp } from '../contexts/ErpContext';
import { formatCurrencyBRL, formatDateBR, formatNumber, formatTimestampBR } from '../lib/format';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from '../components/ui';
import type { BadgeVariant } from '../components/ui';
import { AjusteEstoqueModal } from '../components/estoque/AjusteEstoqueModal';
import { NovaNotaFiscalModal } from '../components/estoque/NovaNotaFiscalModal';

type TabKey = 'posicao' | 'notas' | 'kardex';

const CATEGORIA_LABELS: Record<CategoriaInsumo, string> = {
  defensivo: 'Defensivo',
  adubo: 'Adubo / Fertilizante',
  semente: 'Semente',
  combustivel: 'Combustível',
  racao: 'Ração',
  medicamento_vet: 'Medicamento Vet.',
  peca: 'Peça / Manutenção',
  produto_colhido: 'Produto Colhido',
  outros: 'Outros',
};

const MOVIMENTACAO_META: Record<
  TipoMovimentacaoEstoque,
  { label: string; variant: BadgeVariant; sign: '+' | '-' }
> = {
  entrada_nf: { label: 'Entrada NF', variant: 'green', sign: '+' },
  saida_atividade: { label: 'Saída Campo', variant: 'amber', sign: '-' },
  ajuste_positivo: { label: 'Ajuste +', variant: 'blue', sign: '+' },
  ajuste_negativo: { label: 'Ajuste -', variant: 'red', sign: '-' },
  devolucao: { label: 'Devolução', variant: 'purple', sign: '+' },
};

function formatMovimentacaoData(raw: string | null | undefined): string {
  if (!raw) return '—';
  const trimmed = String(raw).trim();
  if (trimmed.includes('T') || (trimmed.includes(' ') && trimmed.includes(':'))) {
    return formatTimestampBR(trimmed);
  }
  return formatDateBR(trimmed);
}

function getStockStatus(insumo: Insumo): { label: string; variant: BadgeVariant; isAlert: boolean } {
  if (insumo.estoque_atual < 0) {
    return { label: 'Negativo', variant: 'red', isAlert: true };
  }
  if (insumo.estoque_atual === 0 || (insumo.estoque_minimo > 0 && insumo.estoque_atual <= insumo.estoque_minimo * 0.5)) {
    return { label: 'Crítico', variant: 'red', isAlert: true };
  }
  if (insumo.estoque_minimo > 0 && insumo.estoque_atual <= insumo.estoque_minimo) {
    return { label: 'Baixo', variant: 'amber', isAlert: true };
  }
  return { label: 'OK', variant: 'green', isAlert: false };
}

export function EstoquePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    insumos,
    notasFiscaisEntrada,
    notasFiscaisEntradaItens,
    movimentacoesEstoque,
    fornecedores,
    fazendas,
    cotacoes,
    financeiroLancamentos,
    loading,
  } = useErp();

  const [activeTab, setActiveTab] = useState<TabKey>('posicao');
  const [search, setSearch] = useState('');
  const [categoriaFilter, setCategoriaFilter] = useState<string>('all');
  const [apenasCriticos, setApenasCriticos] = useState(false);

  const [nfSearch, setNfSearch] = useState('');
  const [nfFornecedorFilter, setNfFornecedorFilter] = useState('all');

  const [kardexInsumoFilter, setKardexInsumoFilter] = useState('all');
  const [kardexTipoFilter, setKardexTipoFilter] = useState('all');

  const [ajusteInsumo, setAjusteInsumo] = useState<Insumo | null>(null);
  const [novaNfOpen, setNovaNfOpen] = useState(false);
  const [initialCotacaoId, setInitialCotacaoId] = useState<string | null>(null);
  const [selectedNf, setSelectedNf] = useState<NotaFiscalEntrada | null>(null);

  // Suporte a ?cotacaoId=... vindo de Cotações/Pedidos
  useEffect(() => {
    const cotacaoParam = searchParams.get('cotacaoId');
    if (cotacaoParam) {
      setActiveTab('notas');
      setInitialCotacaoId(cotacaoParam);
      setNovaNfOpen(true);
    }
  }, [searchParams]);

  const closeNovaNf = () => {
    setNovaNfOpen(false);
    setInitialCotacaoId(null);
    if (searchParams.has('cotacaoId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('cotacaoId');
      setSearchParams(next, { replace: true });
    }
  };

  const fornecedoresMap = useMemo(() => new Map(fornecedores.map((f) => [f.id, f])), [fornecedores]);
  const fazendasMap = useMemo(() => new Map(fazendas.map((f) => [f.id, f])), [fazendas]);
  const insumosMap = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);
  const cotacoesMap = useMemo(() => new Map(cotacoes.map((c) => [c.id, c])), [cotacoes]);

  const activeInsumos = useMemo(() => insumos.filter((i) => i.ativo), [insumos]);

  const summary = useMemo(() => {
    const valorTotalEstoque = activeInsumos.reduce(
      (acc, i) => acc + Math.max(0, i.estoque_atual) * Math.max(0, i.custo_medio),
      0,
    );
    const criticosBaixos = activeInsumos.filter((i) => getStockStatus(i).isAlert).length;
    const negativos = activeInsumos.filter((i) => i.estoque_atual < 0).length;
    const valorTotalNfs = notasFiscaisEntrada.reduce((acc, nf) => acc + nf.valor_total, 0);
    return {
      totalItens: activeInsumos.length,
      valorTotalEstoque,
      criticosBaixos,
      negativos,
      totalNfs: notasFiscaisEntrada.length,
      valorTotalNfs,
    };
  }, [activeInsumos, notasFiscaisEntrada]);

  const filteredInsumos = useMemo(() => {
    const term = search.trim().toLowerCase();
    return activeInsumos
      .filter((i) => {
        if (categoriaFilter !== 'all' && i.categoria !== categoriaFilter) return false;
        if (apenasCriticos && !getStockStatus(i).isAlert) return false;
        if (
          term &&
          !i.nome.toLowerCase().includes(term) &&
          !(i.codigo_interno ?? '').toLowerCase().includes(term) &&
          !(i.principio_ativo ?? '').toLowerCase().includes(term)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }, [activeInsumos, categoriaFilter, apenasCriticos, search]);

  const filteredNfs = useMemo(() => {
    const term = nfSearch.trim().toLowerCase();
    return notasFiscaisEntrada
      .filter((nf) => {
        if (nfFornecedorFilter !== 'all' && nf.fornecedor_id !== nfFornecedorFilter) return false;
        if (term) {
          const forn = fornecedoresMap.get(nf.fornecedor_id);
          const fornNome = `${forn?.nome_fantasia ?? ''} ${forn?.nome_razao_social ?? ''}`.toLowerCase();
          if (
            !nf.numero.toLowerCase().includes(term) &&
            !(nf.chave_acesso ?? '').toLowerCase().includes(term) &&
            !fornNome.includes(term)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => b.data_entrada.localeCompare(a.data_entrada) || b.created_at.localeCompare(a.created_at));
  }, [notasFiscaisEntrada, nfSearch, nfFornecedorFilter, fornecedoresMap]);

  const filteredMovimentacoes = useMemo(() => {
    return movimentacoesEstoque
      .filter((m) => {
        if (kardexInsumoFilter !== 'all' && m.insumo_id !== kardexInsumoFilter) return false;
        if (kardexTipoFilter !== 'all' && m.tipo !== kardexTipoFilter) return false;
        return true;
      })
      .sort((a, b) => b.data_movimentacao.localeCompare(a.data_movimentacao));
  }, [movimentacoesEstoque, kardexInsumoFilter, kardexTipoFilter]);

  const selectedNfItems = useMemo(
    () =>
      selectedNf
        ? notasFiscaisEntradaItens.filter((item) => item.nota_fiscal_id === selectedNf.id)
        : [],
    [selectedNf, notasFiscaisEntradaItens],
  );

  const selectedNfConta = useMemo(
    () =>
      selectedNf
        ? financeiroLancamentos.find((f) => f.nota_fiscal_entrada_id === selectedNf.id) ?? null
        : null,
    [selectedNf, financeiroLancamentos],
  );

  // L6: deriva vínculo de conta a pagar a partir de financeiroLancamentos (funciona em Demo e Supabase)
  const contasByNfId = useMemo(() => {
    const map = new Map<string, (typeof financeiroLancamentos)[number]>();
    financeiroLancamentos.forEach((f) => {
      if (f.nota_fiscal_entrada_id && !map.has(f.nota_fiscal_entrada_id)) {
        map.set(f.nota_fiscal_entrada_id, f);
      }
    });
    return map;
  }, [financeiroLancamentos]);

  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode; count?: number }> = [
    { key: 'posicao', label: 'Posição de Estoque', icon: <Layers className="h-4 w-4" />, count: summary.totalItens },
    { key: 'notas', label: 'Notas Fiscais de Entrada', icon: <FileText className="h-4 w-4" />, count: summary.totalNfs },
    { key: 'kardex', label: 'Movimentações (Kardex)', icon: <History className="h-4 w-4" />, count: movimentacoesEstoque.length },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Estoque & Notas Fiscais de Entrada
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Controle de saldo, custo médio ponderado, entrada de NFs e rastreabilidade (Kardex).
          </p>
        </div>
        <Button
          onClick={() => {
            setInitialCotacaoId(null);
            setNovaNfOpen(true);
          }}
          icon={<Plus className="h-4 w-4" />}
          size="lg"
          className="w-full sm:w-auto"
        >
          Nova Entrada de NF
        </Button>
      </div>

      {/* Cards de resumo */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card padding="sm" className="border-l-4 border-l-agro-600">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500">Total de Itens</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{summary.totalItens}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">Insumos ativos</p>
            </div>
            <div className="rounded-lg bg-agro-50 p-2 text-agro-700">
              <PackageCheck className="h-5 w-5" />
            </div>
          </div>
        </Card>

        <Card padding="sm" className="border-l-4 border-l-emerald-600">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Valor em Estoque</p>
              <p className="text-lg sm:text-2xl font-bold text-slate-900 mt-1 truncate">
                {formatCurrencyBRL(summary.valorTotalEstoque)}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Custo médio ponderado</p>
            </div>
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-700 shrink-0">
              <Wallet className="h-5 w-5" />
            </div>
          </div>
        </Card>

        <Card
          padding="sm"
          className={`border-l-4 ${
            summary.criticosBaixos > 0 ? 'border-l-amber-500 cursor-pointer hover:bg-amber-50/40' : 'border-l-slate-300'
          } transition-colors`}
          onClick={() => {
            if (summary.criticosBaixos > 0) {
              setActiveTab('posicao');
              setApenasCriticos(true);
            }
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500">Críticos / Baixos</p>
              <p
                className={`text-2xl font-bold mt-1 ${
                  summary.criticosBaixos > 0 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {summary.criticosBaixos}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {summary.negativos > 0
                  ? `${summary.negativos} com saldo negativo`
                  : 'Abaixo do mínimo'}
              </p>
            </div>
            <div
              className={`rounded-lg p-2 ${
                summary.criticosBaixos > 0
                  ? 'bg-amber-50 text-amber-600'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
          </div>
        </Card>

        <Card padding="sm" className="border-l-4 border-l-sky-600">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">NFs Registradas</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{summary.totalNfs}</p>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                {formatCurrencyBRL(summary.valorTotalNfs)}
              </p>
            </div>
            <div className="rounded-lg bg-sky-50 p-2 text-sky-700 shrink-0">
              <FileText className="h-5 w-5" />
            </div>
          </div>
        </Card>
      </div>

      {/* Navegação por Abas */}
      <div className="flex gap-1.5 overflow-x-auto border-b border-slate-200 pb-0.5">
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors min-h-[44px] ${
                active
                  ? 'border-agro-700 text-agro-800 bg-agro-50/50 rounded-t-lg'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-t-lg'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    active ? 'bg-agro-200/70 text-agro-900' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ABA 1: POSIÇÃO DE ESTOQUE */}
      {activeTab === 'posicao' && (
        <div className="space-y-4">
          <Card padding="sm">
            <div className="flex flex-col md:flex-row gap-3 md:items-end">
              <div className="flex-1 relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-[34px] pointer-events-none" />
                <Input
                  label="Buscar insumo"
                  placeholder="Nome, código interno ou princípio ativo…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
              <div className="w-full md:w-56">
                <Select
                  label="Categoria"
                  value={categoriaFilter}
                  onChange={(e) => setCategoriaFilter(e.target.value)}
                  options={[
                    { value: 'all', label: 'Todas as categorias' },
                    ...Object.entries(CATEGORIA_LABELS).map(([value, label]) => ({ value, label })),
                  ]}
                />
              </div>
              <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 min-h-[40px] cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={apenasCriticos}
                  onChange={(e) => setApenasCriticos(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                <span className="text-xs font-medium text-slate-700">Apenas Críticos/Baixos</span>
              </label>
            </div>
          </Card>

          {loading ? (
            <Card>
              <p className="text-sm text-slate-500 text-center py-8">Carregando posição de estoque…</p>
            </Card>
          ) : filteredInsumos.length === 0 ? (
            <EmptyState
              icon={<PackageCheck className="h-6 w-6" />}
              title="Nenhum insumo encontrado"
              description="Ajuste os filtros de busca ou cadastre novos insumos no módulo de Cadastros."
            />
          ) : (
            <>
              {/* Tabela Desktop */}
              <Card padding="none" className="hidden lg:block overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Insumo</th>
                        <th className="px-4 py-3">Categoria</th>
                        <th className="px-4 py-3 text-right">Saldo Atual</th>
                        <th className="px-4 py-3 text-right">Mínimo</th>
                        <th className="px-4 py-3 text-right">Custo Médio</th>
                        <th className="px-4 py-3 text-right">Valor Total</th>
                        <th className="px-4 py-3 text-center">Status</th>
                        <th className="px-4 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredInsumos.map((insumo) => {
                        const status = getStockStatus(insumo);
                        const valorTotal = Math.max(0, insumo.estoque_atual) * Math.max(0, insumo.custo_medio);
                        return (
                          <tr key={insumo.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">{insumo.nome}</p>
                              <p className="text-xs text-slate-500">
                                {insumo.codigo_interno ? `${insumo.codigo_interno} • ` : ''}
                                {insumo.principio_ativo ? `PA: ${insumo.principio_ativo}` : insumo.unidade}
                                {insumo.carencia_dias > 0 ? ` • Carência ${insumo.carencia_dias}d` : ''}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600">
                              {CATEGORIA_LABELS[insumo.categoria]}
                            </td>
                            <td
                              className={`px-4 py-3 text-right font-semibold tabular-nums ${
                                insumo.estoque_atual < 0 ? 'text-red-700' : 'text-slate-900'
                              }`}
                            >
                              {formatNumber(insumo.estoque_atual, 2)} {insumo.unidade}
                            </td>
                            <td className="px-4 py-3 text-right text-slate-600 tabular-nums">
                              {formatNumber(insumo.estoque_minimo, 2)} {insumo.unidade}
                            </td>
                            <td className="px-4 py-3 text-right text-slate-700 tabular-nums">
                              {formatCurrencyBRL(insumo.custo_medio)}
                            </td>
                            <td className="px-4 py-3 text-right font-medium text-slate-900 tabular-nums">
                              {formatCurrencyBRL(valorTotal)}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <Badge variant={status.variant} dot>
                                {status.label}
                              </Badge>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                                onClick={() => setAjusteInsumo(insumo)}
                              >
                                Ajustar
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Cards Mobile / Tablet */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:hidden">
                {filteredInsumos.map((insumo) => {
                  const status = getStockStatus(insumo);
                  const valorTotal = Math.max(0, insumo.estoque_atual) * Math.max(0, insumo.custo_medio);
                  return (
                    <Card key={insumo.id} padding="sm" className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-slate-900">{insumo.nome}</h3>
                          <p className="text-xs text-slate-500">
                            {CATEGORIA_LABELS[insumo.categoria]}
                            {insumo.principio_ativo ? ` • ${insumo.principio_ativo}` : ''}
                          </p>
                        </div>
                        <Badge variant={status.variant} dot>
                          {status.label}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs">
                        <div>
                          <span className="text-slate-500 block">Saldo atual</span>
                          <span
                            className={`text-sm font-bold ${
                              insumo.estoque_atual < 0 ? 'text-red-700' : 'text-slate-900'
                            }`}
                          >
                            {formatNumber(insumo.estoque_atual, 2)} {insumo.unidade}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Estoque mínimo</span>
                          <span className="text-sm font-semibold text-slate-700">
                            {formatNumber(insumo.estoque_minimo, 2)} {insumo.unidade}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Custo médio</span>
                          <span className="font-semibold text-slate-800">
                            {formatCurrencyBRL(insumo.custo_medio)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Valor em estoque</span>
                          <span className="font-semibold text-slate-900">
                            {formatCurrencyBRL(valorTotal)}
                          </span>
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1 min-h-[40px]"
                          icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                          onClick={() => setAjusteInsumo(insumo)}
                        >
                          Ajuste Manual
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="min-h-[40px]"
                          icon={<History className="h-3.5 w-3.5" />}
                          onClick={() => {
                            setKardexInsumoFilter(insumo.id);
                            setActiveTab('kardex');
                          }}
                        >
                          Kardex
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* ABA 2: NOTAS FISCAIS DE ENTRADA */}
      {activeTab === 'notas' && (
        <div className="space-y-4">
          <Card padding="sm">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-[34px] pointer-events-none" />
                <Input
                  label="Buscar NF"
                  placeholder="Número, fornecedor ou chave de acesso…"
                  value={nfSearch}
                  onChange={(e) => setNfSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
              <div className="w-full sm:w-64">
                <Select
                  label="Fornecedor"
                  value={nfFornecedorFilter}
                  onChange={(e) => setNfFornecedorFilter(e.target.value)}
                  options={[
                    { value: 'all', label: 'Todos os fornecedores' },
                    ...fornecedores.map((f) => ({
                      value: f.id,
                      label: f.nome_fantasia || f.nome_razao_social,
                    })),
                  ]}
                />
              </div>
            </div>
          </Card>

          {filteredNfs.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-6 w-6" />}
              title="Nenhuma Nota Fiscal encontrada"
              description="Registre a entrada de uma NF para abastecer o estoque, recalcular o custo médio e gerar contas a pagar."
              action={
                <Button onClick={() => setNovaNfOpen(true)} icon={<Plus className="h-4 w-4" />}>
                  Registrar Primeira NF
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredNfs.map((nf) => {
                const forn = fornecedoresMap.get(nf.fornecedor_id);
                const faz = nf.fazenda_id ? fazendasMap.get(nf.fazenda_id) : null;
                const cot = nf.cotacao_id ? cotacoesMap.get(nf.cotacao_id) : null;
                const countItens = notasFiscaisEntradaItens.filter(
                  (i) => i.nota_fiscal_id === nf.id,
                ).length;

                return (
                  <Card
                    key={nf.id}
                    padding="sm"
                    className="hover:border-agro-300 transition-colors cursor-pointer"
                    onClick={() => setSelectedNf(nf)}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm sm:text-base font-bold text-slate-900">
                            NF {nf.numero}
                            {nf.serie ? ` / Série ${nf.serie}` : ''}
                          </span>
                          <Badge variant="slate">{countItens} item(ns)</Badge>
                          {cot && (
                            <Badge variant="blue">
                              {cot.tipo === 'pedido' ? 'Pedido' : 'Cotação'} #
                              {String(cot.numero_sequencial).padStart(4, '0')}
                            </Badge>
                          )}
                          {contasByNfId.has(nf.id) && <Badge variant="green">Conta a pagar</Badge>}
                        </div>
                        <p className="text-sm text-slate-700 font-medium truncate">
                          {forn?.nome_fantasia || forn?.nome_razao_social || 'Fornecedor não identificado'}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span>Emissão: {formatDateBR(nf.data_emissao)}</span>
                          <span>Entrada: {formatDateBR(nf.data_entrada)}</span>
                          {faz && <span>Fazenda: {faz.nome}</span>}
                        </div>
                      </div>
                      <div className="flex sm:flex-col items-center sm:items-end justify-between border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100 shrink-0">
                        <span className="text-xs text-slate-500">Valor total</span>
                        <span className="text-lg font-bold text-agro-800">
                          {formatCurrencyBRL(nf.valor_total)}
                        </span>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ABA 3: MOVIMENTAÇÕES (KARDEX) */}
      {activeTab === 'kardex' && (
        <div className="space-y-4">
          <Card padding="sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Filtrar por insumo"
                value={kardexInsumoFilter}
                onChange={(e) => setKardexInsumoFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'Todos os insumos' },
                  ...insumos
                    .slice()
                    .sort((a, b) => a.nome.localeCompare(b.nome))
                    .map((i) => ({ value: i.id, label: `${i.nome} (${i.unidade})` })),
                ]}
              />
              <Select
                label="Tipo de movimentação"
                value={kardexTipoFilter}
                onChange={(e) => setKardexTipoFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'Todos os tipos' },
                  ...Object.entries(MOVIMENTACAO_META).map(([value, meta]) => ({
                    value,
                    label: meta.label,
                  })),
                ]}
              />
            </div>
          </Card>

          {filteredMovimentacoes.length === 0 ? (
            <EmptyState
              icon={<History className="h-6 w-6" />}
              title="Nenhuma movimentação encontrada"
              description="Entradas de NF, saídas de apontamentos de campo e ajustes manuais aparecerão aqui em ordem cronológica."
            />
          ) : (
            <>
              <Card padding="none" className="hidden md:block overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Data</th>
                        <th className="px-4 py-3">Tipo</th>
                        <th className="px-4 py-3">Insumo</th>
                        <th className="px-4 py-3 text-right">Quantidade</th>
                        <th className="px-4 py-3 text-right">Custo Unit.</th>
                        <th className="px-4 py-3 text-right">Valor Total</th>
                        <th className="px-4 py-3">Observação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredMovimentacoes.map((mov) => {
                        const meta = MOVIMENTACAO_META[mov.tipo];
                        const ins = insumosMap.get(mov.insumo_id);
                        return (
                          <tr key={mov.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                              {formatMovimentacaoData(mov.data_movimentacao)}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <Badge variant={meta.variant}>{meta.label}</Badge>
                            </td>
                            <td className="px-4 py-3 font-medium text-slate-900">
                              {ins?.nome ?? 'Insumo removido'}
                            </td>
                            <td
                              className={`px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums ${
                                meta.sign === '+' ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {meta.sign}
                              {formatNumber(mov.quantidade, 2)} {ins?.unidade ?? ''}
                            </td>
                            <td className="px-4 py-3 text-right text-slate-600 tabular-nums whitespace-nowrap">
                              {formatCurrencyBRL(mov.custo_unitario)}
                            </td>
                            <td className="px-4 py-3 text-right font-medium text-slate-900 tabular-nums whitespace-nowrap">
                              {formatCurrencyBRL(mov.valor_total)}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 max-w-xs truncate">
                              {mov.observacao || '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              <div className="space-y-2.5 md:hidden">
                {filteredMovimentacoes.map((mov) => {
                  const meta = MOVIMENTACAO_META[mov.tipo];
                  const ins = insumosMap.get(mov.insumo_id);
                  return (
                    <Card key={mov.id} padding="sm" className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={`mt-0.5 rounded-lg p-1.5 shrink-0 ${
                            meta.sign === '+'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {meta.sign === '+' ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {ins?.nome ?? 'Insumo'}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            <Badge variant={meta.variant}>{meta.label}</Badge>
                            <span className="text-xs text-slate-500">
                              {formatMovimentacaoData(mov.data_movimentacao)}
                            </span>
                          </div>
                          {mov.observacao && (
                            <p className="text-xs text-slate-600 mt-1">{mov.observacao}</p>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p
                          className={`text-sm font-bold tabular-nums ${
                            meta.sign === '+' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {meta.sign}
                          {formatNumber(mov.quantidade, 2)} {ins?.unidade ?? ''}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {formatCurrencyBRL(mov.valor_total)}
                        </p>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Modal de Ajuste Manual */}
      <AjusteEstoqueModal
        open={Boolean(ajusteInsumo)}
        insumo={ajusteInsumo}
        onClose={() => setAjusteInsumo(null)}
      />

      {/* Modal de Nova Nota Fiscal de Entrada */}
      <NovaNotaFiscalModal
        open={novaNfOpen}
        initialCotacaoId={initialCotacaoId}
        onClose={closeNovaNf}
        onSuccess={() => setActiveTab('notas')}
      />

      {/* Modal de Detalhes da NF */}
      <Modal
        open={Boolean(selectedNf)}
        onClose={() => setSelectedNf(null)}
        title={
          selectedNf
            ? `NF ${selectedNf.numero}${selectedNf.serie ? ` / Série ${selectedNf.serie}` : ''}`
            : ''
        }
        subtitle={
          selectedNf
            ? fornecedoresMap.get(selectedNf.fornecedor_id)?.nome_razao_social || 'Fornecedor'
            : undefined
        }
        size="lg"
        footer={
          <Button variant="outline" onClick={() => setSelectedNf(null)}>
            Fechar
          </Button>
        }
      >
        {selectedNf && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
              <div>
                <span className="text-slate-500 block">Emissão</span>
                <span className="font-semibold text-slate-900">
                  {formatDateBR(selectedNf.data_emissao)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Entrada</span>
                <span className="font-semibold text-slate-900">
                  {formatDateBR(selectedNf.data_entrada)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Frete / Outros</span>
                <span className="font-semibold text-slate-900">
                  {formatCurrencyBRL(selectedNf.valor_frete + selectedNf.valor_outros)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Total da NF</span>
                <span className="font-bold text-agro-800 text-sm">
                  {formatCurrencyBRL(selectedNf.valor_total)}
                </span>
              </div>
            </div>

            {selectedNf.chave_acesso && (
              <div className="text-xs bg-slate-50 rounded-lg border border-slate-200 px-3 py-2">
                <span className="text-slate-500 font-medium">Chave de acesso: </span>
                <span className="font-mono text-slate-800 break-all">{selectedNf.chave_acesso}</span>
              </div>
            )}

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                Itens registrados
              </h4>
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Item</th>
                      <th className="px-3 py-2 text-right">Qtd.</th>
                      <th className="px-3 py-2 text-right">Unitário</th>
                      <th className="px-3 py-2 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedNfItems.map((it) => (
                      <tr key={it.id}>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          <div>{it.descricao}</div>
                          {(it.lote_fabricante || it.data_validade) && (
                            <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                              {it.lote_fabricante ? `Lote: ${it.lote_fabricante}` : ''}
                              {it.lote_fabricante && it.data_validade ? ' • ' : ''}
                              {it.data_validade ? `Val.: ${formatDateBR(it.data_validade)}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {formatNumber(it.quantidade, 2)} {it.unidade}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {formatCurrencyBRL(it.valor_unitario)}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                          {formatCurrencyBRL(it.valor_total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {selectedNfConta && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold text-emerald-900">Conta a Pagar vinculada</p>
                  <p className="text-emerald-800">
                    Vencimento: {formatDateBR(selectedNfConta.data_vencimento)} •{' '}
                    {selectedNfConta.forma_pagamento || 'Forma não informada'}
                  </p>
                </div>
                <Badge variant={selectedNfConta.status === 'pago' ? 'green' : 'amber'}>
                  {selectedNfConta.status} • {formatCurrencyBRL(selectedNfConta.valor)}
                </Badge>
              </div>
            )}

            {selectedNf.observacoes && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 whitespace-pre-line">
                <span className="font-semibold text-slate-900 block mb-1">Observações</span>
                {selectedNf.observacoes}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default EstoquePage;
