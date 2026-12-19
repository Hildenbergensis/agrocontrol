import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  FileText,
  Info,
  Scale,
  Sprout,
  Wallet,
} from 'lucide-react';
import type { FinanceiroLancamento, TipoLancamentoFinanceiro } from '../types/erp';
import { useErp } from '../contexts/ErpContext';
import { formatCurrencyBRL, formatNumber, todayLocalISO } from '../lib/format';
import { Badge, Button, Card, Modal } from '../components/ui';
import { LancamentoModal } from '../components/financeiro/LancamentoModal';
import { LancamentosListTab } from '../components/financeiro/LancamentosListTab';
import { LiquidacaoModal } from '../components/financeiro/LiquidacaoModal';
import { ResumoCustosTab } from '../components/financeiro/ResumoCustosTab';
import {
  getEffectiveStatus,
  getSettledStatus,
  isOpenLancamento,
} from '../components/financeiro/financeiroUtils';

type FinanceiroTab = 'resumo' | 'pagar' | 'receber';

export function FinanceiroPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    financeiroLancamentos,
    custosTalhaoSafra,
    custosLoteAnimal,
    selectedFazendaId,
    loading,
    saveFinanceiroLancamento,
    deleteFinanceiroLancamento,
    atualizarStatusFinanceiro,
    addToast,
  } = useErp();

  const hoje = todayLocalISO();

  const [activeTab, setActiveTab] = useState<FinanceiroTab>('resumo');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTipo, setModalTipo] = useState<TipoLancamentoFinanceiro>('pagar');
  const [editing, setEditing] = useState<FinanceiroLancamento | null>(null);
  const [defaultDate, setDefaultDate] = useState<string | undefined>(undefined);
  const [liquidando, setLiquidando] = useState<FinanceiroLancamento | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<FinanceiroLancamento | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Suporta ?novo=pagar|receber e ?data=YYYY-MM-DD (ex.: vindo do Calendário)
  useEffect(() => {
    const novo = searchParams.get('novo');
    const dataParam = searchParams.get('data');
    if (novo === 'pagar' || novo === 'receber') {
      setActiveTab(novo);
      setModalTipo(novo);
      setEditing(null);
      setDefaultDate(
        dataParam && /^\d{4}-\d{2}-\d{2}$/.test(dataParam) ? dataParam : undefined,
      );
      setModalOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('novo');
      next.delete('data');
      setSearchParams(next, { replace: true });
    } else if (searchParams.get('aba') === 'pagar' || searchParams.get('aba') === 'receber') {
      setActiveTab(searchParams.get('aba') as FinanceiroTab);
    }
  }, [searchParams, setSearchParams]);

  const lancamentosFiltrados = useMemo(() => {
    if (selectedFazendaId === 'all') return financeiroLancamentos;
    return financeiroLancamentos.filter(
      (l) => !l.fazenda_id || l.fazenda_id === selectedFazendaId,
    );
  }, [financeiroLancamentos, selectedFazendaId]);

  const kpis = useMemo(() => {
    let aPagar = 0;
    let aPagarAtrasadoCount = 0;
    let aReceber = 0;
    let aReceberAtrasadoCount = 0;
    let pago = 0;
    let recebido = 0;
    let nfsEmitidasCount = 0;

    for (const l of lancamentosFiltrados) {
      const eff = getEffectiveStatus(l, hoje);
      if (eff === 'cancelado') continue;

      if (l.tipo === 'pagar') {
        if (isOpenLancamento(eff)) {
          aPagar += l.valor;
          if (eff === 'atrasado') aPagarAtrasadoCount += 1;
        } else if (eff === 'pago') {
          pago += l.valor;
        }
      } else {
        if (l.nf_emitida_numero) nfsEmitidasCount += 1;
        if (isOpenLancamento(eff)) {
          aReceber += l.valor;
          if (eff === 'atrasado') aReceberAtrasadoCount += 1;
        } else if (eff === 'recebido') {
          recebido += l.valor;
        }
      }
    }

    const areaTotal = custosTalhaoSafra.reduce((s, c) => s + c.area_plantada_ha, 0);
    const custoTotalLavoura = custosTalhaoSafra.reduce((s, c) => s + c.custo_total, 0);
    const custoMedioHa = areaTotal > 0 ? custoTotalLavoura / areaTotal : 0;

    return {
      aPagar,
      aPagarAtrasadoCount,
      aReceber,
      aReceberAtrasadoCount,
      pago,
      recebido,
      saldoRealizado: recebido - pago,
      nfsEmitidasCount,
      areaTotal,
      custoMedioHa,
    };
  }, [lancamentosFiltrados, custosTalhaoSafra, hoje]);

  const openNewModal = (tipo: TipoLancamentoFinanceiro, data?: string) => {
    setModalTipo(tipo);
    setEditing(null);
    setDefaultDate(data);
    setModalOpen(true);
  };

  const openEditModal = (lanc: FinanceiroLancamento) => {
    setModalTipo(lanc.tipo);
    setEditing(lanc);
    setDefaultDate(undefined);
    setModalOpen(true);
  };

  const handleSaveLancamento = async (data: Partial<FinanceiroLancamento>) => {
    await saveFinanceiroLancamento(data);
    addToast({
      type: 'success',
      title: data.id ? 'Lançamento atualizado' : 'Lançamento cadastrado',
      description: data.descricao,
    });
  };

  const handleConfirmLiquidacao = async (id: string, dataLiquidacao: string) => {
    const alvo = financeiroLancamentos.find((l) => l.id === id);
    if (!alvo) return;
    const novoStatus = getSettledStatus(alvo.tipo);
    await atualizarStatusFinanceiro(id, novoStatus, dataLiquidacao);
    addToast({
      type: 'success',
      title: alvo.tipo === 'pagar' ? 'Conta marcada como paga' : 'Recebimento confirmado',
      description: alvo.descricao,
    });
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await deleteFinanceiroLancamento(confirmDelete.id);
      addToast({
        type: 'info',
        title: 'Lançamento excluído',
        description: confirmDelete.descricao,
      });
      setConfirmDelete(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao excluir',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const tabs: Array<{
    id: FinanceiroTab;
    label: string;
    icon: React.ReactNode;
    badge?: string;
  }> = [
    { id: 'resumo', label: 'Resumo & Custos', icon: <BarChart3 className="h-4 w-4" /> },
    {
      id: 'pagar',
      label: 'Contas a Pagar',
      icon: <ArrowDownRight className="h-4 w-4" />,
      badge: String(lancamentosFiltrados.filter((l) => l.tipo === 'pagar').length),
    },
    {
      id: 'receber',
      label: 'Contas a Receber & NFs Emitidas',
      icon: <FileText className="h-4 w-4" />,
      badge: String(lancamentosFiltrados.filter((l) => l.tipo === 'receber').length),
    },
  ];

  if (loading && financeiroLancamentos.length === 0 && custosTalhaoSafra.length === 0) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-slate-200/70" />
          ))}
        </div>
        <div className="h-96 rounded-xl bg-slate-200/70" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Aviso explícito do modelo de sítio familiar */}
      <div className="flex items-start gap-3 rounded-xl border border-agro-200 bg-agro-50/70 px-4 py-3 text-xs sm:text-sm text-agro-900">
        <Info className="h-4 w-4 text-agro-700 mt-0.5 shrink-0" />
        <p>
          <strong>Gestão Rural Familiar:</strong> controle financeiro simplificado{' '}
          <span className="font-medium">sem folha de pagamento</span> e{' '}
          <span className="font-medium">sem emissor fiscal automático</span> — com registro
          manual das <strong>NFs emitidas pelo escritório contábil</strong> em Contas a Receber
          para apuração real de receita e margem por cultura/lote.
        </p>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="border-l-4 border-l-red-500">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-slate-500">A Pagar (Pendente / Atrasado)</p>
            <ArrowDownRight className="h-4 w-4 text-red-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatCurrencyBRL(kpis.aPagar)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis.aPagarAtrasadoCount > 0 ? (
              <span className="text-red-600 font-semibold">
                {kpis.aPagarAtrasadoCount} conta(s) em atraso
              </span>
            ) : (
              'Nenhuma conta em atraso'
            )}
          </p>
        </Card>

        <Card className="border-l-4 border-l-emerald-500">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-slate-500">A Receber (Pendente / Atrasado)</p>
            <ArrowUpRight className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatCurrencyBRL(kpis.aReceber)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis.nfsEmitidasCount} NF(s) emitida(s) registrada(s)
            {kpis.aReceberAtrasadoCount > 0 && (
              <span className="text-red-600 font-semibold">
                {' '}
                • {kpis.aReceberAtrasadoCount} atrasada(s)
              </span>
            )}
          </p>
        </Card>

        <Card className="border-l-4 border-l-sky-500">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-slate-500">Realizado (Saldo Liquidado)</p>
            <Scale className="h-4 w-4 text-sky-600" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold tabular-nums ${
              kpis.saldoRealizado >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatCurrencyBRL(kpis.saldoRealizado)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Rec.: {formatCurrencyBRL(kpis.recebido)} • Pago: {formatCurrencyBRL(kpis.pago)}
          </p>
        </Card>

        <Card className="border-l-4 border-l-agro-600">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-slate-500">Custo Médio / ha da Safra</p>
            <Sprout className="h-4 w-4 text-agro-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatCurrencyBRL(kpis.custoMedioHa)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Base: {formatNumber(kpis.areaTotal, 1)} ha em lavoura/pastagem
          </p>
        </Card>
      </div>

      {/* Navegação por abas */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-0">
        <nav className="flex gap-1 overflow-x-auto -mb-px" aria-label="Abas do Financeiro">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'border-agro-700 text-agro-800'
                    : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.badge && (
                  <Badge variant={active ? 'green' : 'slate'} className="px-2 py-0 text-[11px]">
                    {tab.badge}
                  </Badge>
                )}
              </button>
            );
          })}
        </nav>

        <div className="hidden sm:flex items-center gap-2 pb-2">
          <Wallet className="h-4 w-4 text-slate-400" />
          <span className="text-xs text-slate-500">
            Todos os lançamentos exigem Centro de Custo
          </span>
        </div>
      </div>

      {/* Conteúdo da aba ativa */}
      {activeTab === 'resumo' && (
        <ResumoCustosTab
          custosTalhaoSafra={custosTalhaoSafra}
          custosLoteAnimal={custosLoteAnimal}
        />
      )}

      {activeTab === 'pagar' && (
        <LancamentosListTab
          tipo="pagar"
          lancamentos={lancamentosFiltrados}
          onNovo={() => openNewModal('pagar')}
          onEditar={openEditModal}
          onLiquidar={setLiquidando}
          onExcluir={setConfirmDelete}
        />
      )}

      {activeTab === 'receber' && (
        <LancamentosListTab
          tipo="receber"
          lancamentos={lancamentosFiltrados}
          onNovo={() => openNewModal('receber')}
          onEditar={openEditModal}
          onLiquidar={setLiquidando}
          onExcluir={setConfirmDelete}
        />
      )}

      {/* Modal de criação / edição */}
      <LancamentoModal
        open={modalOpen}
        tipo={modalTipo}
        editing={editing}
        defaultDate={defaultDate}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
          setDefaultDate(undefined);
        }}
        onSave={handleSaveLancamento}
      />

      {/* Modal de baixa rápida */}
      <LiquidacaoModal
        open={Boolean(liquidando)}
        lancamento={liquidando}
        onClose={() => setLiquidando(null)}
        onConfirm={handleConfirmLiquidacao}
      />

      {/* Modal de confirmação de exclusão */}
      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        size="sm"
        title="Excluir Lançamento"
        subtitle="Esta ação não pode ser desfeita."
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmDelete(null)} disabled={deleting}>
              Cancelar
            </Button>
            <Button variant="danger" loading={deleting} onClick={handleConfirmDelete}>
              Excluir
            </Button>
          </>
        }
      >
        {confirmDelete && (
          <div className="space-y-2 text-sm text-slate-700">
            <p>
              Deseja realmente excluir o lançamento{' '}
              <strong className="text-slate-900">{confirmDelete.descricao}</strong>?
            </p>
            <p className="text-xs text-slate-500">
              Valor: <strong>{formatCurrencyBRL(confirmDelete.valor)}</strong>
              {confirmDelete.nf_emitida_numero
                ? ` • NF ${confirmDelete.nf_emitida_numero}`
                : ''}
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default FinanceiroPage;
