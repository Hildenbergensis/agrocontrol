import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  Edit3,
  FileSpreadsheet,
  Mail,
  PackagePlus,
  Plus,
  Search,
  Send,
  ShoppingCart,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { Cotacao, CotacaoItem, StatusCotacao, TipoCotacao } from '../types/erp';
import { useErp } from '../contexts/ErpContext';
import { formatCurrencyBRL, formatDateBR, formatNumber } from '../lib/format';
import { Badge, Button, Card, EmptyState, Modal, Select } from '../components/ui';
import { CotacaoFormModal } from '../components/cotacoes/CotacaoFormModal';
import { CotacaoEmailModal } from '../components/cotacoes/CotacaoEmailModal';
import {
  formatCotacaoNumero,
  STATUS_COTACAO_META,
  STATUS_FLUXO_ORDEM,
  STATUS_OPTIONS_FILTER,
  TIPO_COTACAO_LABEL,
} from '../components/cotacoes/cotacoesMeta';

const EMPTY_ITENS: CotacaoItem[] = [];

function getNextStatusAction(
  cotacao: Cotacao,
): { nextStatus: StatusCotacao; label: string } | null {
  switch (cotacao.status) {
    case 'rascunho':
      return { nextStatus: 'enviada', label: 'Marcar Enviada' };
    case 'enviada':
      return { nextStatus: 'respondida', label: 'Marcar Respondida' };
    case 'respondida':
      return { nextStatus: 'aprovada', label: 'Aprovar' };
    case 'aprovada':
      return { nextStatus: 'pedido_emitido', label: 'Emitir Pedido' };
    case 'pedido_emitido':
      return { nextStatus: 'recebida', label: 'Marcar Recebida' };
    default:
      return null;
  }
}

export function CotacoesPage() {
  const navigate = useNavigate();
  const {
    cotacoes,
    cotacaoItens,
    fornecedores,
    fazendas,
    selectedFazendaId,
    saveCotacaoComItens,
    deleteCotacao,
    addToast,
    loading,
  } = useErp();

  // Filtros
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [tipoFilter, setTipoFilter] = useState<'all' | TipoCotacao>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Modais
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [defaultTipo, setDefaultTipo] = useState<TipoCotacao>('cotacao');
  const [editingCotacao, setEditingCotacao] = useState<Cotacao | null>(null);

  const [emailCotacao, setEmailCotacao] = useState<Cotacao | null>(null);
  const [deletingCotacao, setDeletingCotacao] = useState<Cotacao | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fornecedorMap = useMemo(
    () => new Map(fornecedores.map((f) => [f.id, f])),
    [fornecedores],
  );
  const fazendaMap = useMemo(() => new Map(fazendas.map((f) => [f.id, f])), [fazendas]);

  const itensByCotacao = useMemo(() => {
    const map = new Map<string, CotacaoItem[]>();
    for (const item of cotacaoItens) {
      const list = map.get(item.cotacao_id) ?? [];
      list.push(item);
      map.set(item.cotacao_id, list);
    }
    return map;
  }, [cotacaoItens]);

  // Escopo global por fazenda selecionada
  const cotacoesNoEscopo = useMemo(() => {
    return cotacoes
      .filter((c) => {
        if (selectedFazendaId === 'all') return true;
        return !c.fazenda_id || c.fazenda_id === selectedFazendaId;
      })
      .sort((a, b) => b.numero_sequencial - a.numero_sequencial);
  }, [cotacoes, selectedFazendaId]);

  // KPIs
  const resumo = useMemo(() => {
    const rascunho = cotacoesNoEscopo.filter((c) => c.status === 'rascunho').length;
    const enviadas = cotacoesNoEscopo.filter((c) => c.status === 'enviada').length;
    const aprovadasOuPedidos = cotacoesNoEscopo.filter(
      (c) => c.status === 'aprovada' || c.status === 'pedido_emitido',
    ).length;
    const totalEmAberto = cotacoesNoEscopo
      .filter((c) => c.status !== 'cancelada' && c.status !== 'recebida')
      .reduce((acc, c) => acc + Number(c.valor_total_estimado || 0), 0);

    return { rascunho, enviadas, aprovadasOuPedidos, totalEmAberto };
  }, [cotacoesNoEscopo]);

  // Filtragem aplicada na listagem
  const cotacoesFiltradas = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return cotacoesNoEscopo.filter((c) => {
      if (tipoFilter !== 'all' && c.tipo !== tipoFilter) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!term) return true;

      const forn = fornecedorMap.get(c.fornecedor_id);
      const numFmt = formatCotacaoNumero(c.numero_sequencial).toLowerCase();
      const numPlain = String(c.numero_sequencial);
      const itens = itensByCotacao.get(c.id) ?? [];

      const matchFornecedor =
        forn?.nome_razao_social?.toLowerCase().includes(term) ||
        forn?.nome_fantasia?.toLowerCase().includes(term);
      const matchNumero = numFmt.includes(term) || numPlain.includes(term);
      const matchEmail = c.email_destinatario?.toLowerCase().includes(term);
      const matchItem = itens.some((it) => it.descricao.toLowerCase().includes(term));

      return Boolean(matchFornecedor || matchNumero || matchEmail || matchItem);
    });
  }, [cotacoesNoEscopo, tipoFilter, statusFilter, searchTerm, fornecedorMap, itensByCotacao]);

  const openCreateModal = (tipo: TipoCotacao) => {
    setEditingCotacao(null);
    setDefaultTipo(tipo);
    setFormOpen(true);
  };

  const openEditModal = (cotacao: Cotacao) => {
    setEditingCotacao(cotacao);
    setDefaultTipo(cotacao.tipo);
    setFormOpen(true);
  };

  const handleStatusChange = async (cotacao: Cotacao, nextStatus: StatusCotacao) => {
    setBusyId(cotacao.id);
    try {
      const itens = itensByCotacao.get(cotacao.id) ?? [];
      await saveCotacaoComItens({ ...cotacao, status: nextStatus }, itens);
      addToast({
        type: 'success',
        title: `${formatCotacaoNumero(cotacao.numero_sequencial)} atualizado`,
        description: `Status alterado para "${STATUS_COTACAO_META[nextStatus].label}".`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao atualizar status',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConverterEmPedido = async (cotacao: Cotacao) => {
    setBusyId(cotacao.id);
    try {
      const itens = itensByCotacao.get(cotacao.id) ?? [];
      await saveCotacaoComItens(
        {
          ...cotacao,
          tipo: 'pedido',
          status: 'pedido_emitido',
        },
        itens,
      );
      addToast({
        type: 'success',
        title: `Cotação ${formatCotacaoNumero(cotacao.numero_sequencial)} convertida em Pedido`,
        description: 'Status atualizado para Pedido Emitido. Você já pode enviar ou lançar a NF de entrada.',
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao converter em pedido',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingCotacao) return;
    setBusyId(deletingCotacao.id);
    try {
      await deleteCotacao(deletingCotacao.id);
      addToast({
        type: 'info',
        title: `${TIPO_COTACAO_LABEL[deletingCotacao.tipo]} ${formatCotacaoNumero(deletingCotacao.numero_sequencial)} excluído`,
      });
      setDeletingCotacao(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao excluir',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Cotações & Pedidos de Compra
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Solicite orçamentos, envie e-mails padronizados aos fornecedores e converta em pedidos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            icon={<ShoppingCart className="h-4 w-4" />}
            onClick={() => openCreateModal('pedido')}
          >
            Novo Pedido
          </Button>
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => openCreateModal('cotacao')}>
            Nova Cotação
          </Button>
        </div>
      </div>

      {/* Cards de resumo */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card padding="sm" className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Em Rascunho</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              <Edit3 className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-bold text-slate-900">{resumo.rascunho}</div>
            <p className="text-[11px] text-slate-500">Prontas para revisar e enviar</p>
          </div>
        </Card>

        <Card padding="sm" className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Aguardando Resposta</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-bold text-sky-900">{resumo.enviadas}</div>
            <p className="text-[11px] text-slate-500">Cotações enviadas</p>
          </div>
        </Card>

        <Card padding="sm" className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Aprovadas / Pedidos</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-agro-50 text-agro-700">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-bold text-agro-900">{resumo.aprovadasOuPedidos}</div>
            <p className="text-[11px] text-slate-500">Aguardando entrada de NF</p>
          </div>
        </Card>

        <Card padding="sm" className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total em Aberto</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 truncate">
              {formatCurrencyBRL(resumo.totalEmAberto)}
            </div>
            <p className="text-[11px] text-slate-500">Exceto recebidas e canceladas</p>
          </div>
        </Card>
      </div>

      {/* Filtros */}
      <Card padding="sm">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-6 relative">
            <label htmlFor="cotacoes-search" className="block text-xs font-medium text-slate-700 mb-1">
              Buscar
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="cotacoes-search"
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Fornecedor, número (#0001), item ou e-mail…"
                className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-agro-600 focus:outline-none focus:ring-2 focus:ring-agro-600/20"
              />
            </div>
          </div>

          <div className="sm:col-span-3">
            <Select
              label="Tipo"
              value={tipoFilter}
              onChange={(e) => setTipoFilter(e.target.value as 'all' | TipoCotacao)}
              options={[
                { value: 'all', label: 'Cotações e Pedidos' },
                { value: 'cotacao', label: 'Apenas Cotações' },
                { value: 'pedido', label: 'Apenas Pedidos' },
              ]}
            />
          </div>

          <div className="sm:col-span-3">
            <Select
              label="Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={STATUS_OPTIONS_FILTER}
            />
          </div>
        </div>
      </Card>

      {/* Lista de Cotações / Pedidos */}
      {loading && cotacoes.length === 0 ? (
        <Card className="py-12 text-center text-sm text-slate-500">
          Carregando cotações e pedidos…
        </Card>
      ) : cotacoesFiltradas.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet className="h-6 w-6" />}
          title={
            cotacoesNoEscopo.length === 0
              ? 'Nenhuma cotação ou pedido cadastrado'
              : 'Nenhum resultado para os filtros aplicados'
          }
          description={
            cotacoesNoEscopo.length === 0
              ? 'Crie sua primeira cotação para comparar preços com fornecedores e enviar por e-mail em segundos.'
              : 'Tente limpar a busca ou alterar o filtro de tipo/status.'
          }
          action={
            cotacoesNoEscopo.length === 0 ? (
              <Button icon={<Plus className="h-4 w-4" />} onClick={() => openCreateModal('cotacao')}>
                Criar Primeira Cotação
              </Button>
            ) : (
              <Button
                variant="outline"
                onClick={() => {
                  setSearchTerm('');
                  setTipoFilter('all');
                  setStatusFilter('all');
                }}
              >
                Limpar Filtros
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-3.5">
          {cotacoesFiltradas.map((cotacao) => {
            const fornecedor = fornecedorMap.get(cotacao.fornecedor_id);
            const fazenda = cotacao.fazenda_id ? fazendaMap.get(cotacao.fazenda_id) : undefined;
            const itens = itensByCotacao.get(cotacao.id) ?? [];
            const meta = STATUS_COTACAO_META[cotacao.status];
            const nextAction = getNextStatusAction(cotacao);
            const semEmail = !cotacao.email_destinatario?.trim() && !fornecedor?.email?.trim();
            const isBusy = busyId === cotacao.id;
            const currentOrder = meta.stepOrder;

            return (
              <Card key={cotacao.id} padding="md" className="hover:border-slate-300 transition-colors">
                <div className="flex flex-col gap-4">
                  {/* Linha superior: Identificação + Total */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md">
                          {formatCotacaoNumero(cotacao.numero_sequencial)}
                        </span>
                        <Badge variant={cotacao.tipo === 'pedido' ? 'green' : 'slate'}>
                          {TIPO_COTACAO_LABEL[cotacao.tipo]}
                        </Badge>
                        <Badge variant={meta.variant} dot>
                          {meta.label}
                        </Badge>
                        {semEmail && (
                          <Badge variant="amber">
                            <AlertTriangle className="h-3 w-3" />
                            Sem e-mail
                          </Badge>
                        )}
                      </div>

                      <h2 className="text-base font-semibold text-slate-900 truncate">
                        {fornecedor?.nome_fantasia ||
                          fornecedor?.nome_razao_social ||
                          'Fornecedor não encontrado'}
                      </h2>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                        {fazenda && <span>Fazenda: {fazenda.nome}</span>}
                        <span>Emissão: {formatDateBR(cotacao.data_emissao)}</span>
                        <span>Validade: {cotacao.validade_dias}d</span>
                        {cotacao.prazo_entrega && <span>Entrega: {cotacao.prazo_entrega}</span>}
                        {cotacao.condicao_pagamento && (
                          <span>Pgto.: {cotacao.condicao_pagamento}</span>
                        )}
                      </div>
                    </div>

                    <div className="sm:text-right shrink-0">
                      <div className="text-[11px] uppercase tracking-wider font-medium text-slate-400">
                        Total Estimado
                      </div>
                      <div className="text-xl font-bold text-agro-900">
                        {formatCurrencyBRL(cotacao.valor_total_estimado)}
                      </div>
                      <div className="text-xs text-slate-500">
                        {itens.length} item(ns)
                        {cotacao.email_enviado_em && (
                          <span className="ml-1.5 inline-flex items-center gap-1 text-emerald-700">
                            <Mail className="h-3 w-3" />
                            Enviado em {formatDateBR(cotacao.email_enviado_em)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Preview compacto dos itens */}
                  {itens.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {itens.slice(0, 4).map((it) => (
                        <span
                          key={it.id}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-50 border border-slate-200 px-2 py-0.5 text-xs text-slate-700"
                        >
                          <span className="font-medium truncate max-w-[180px]">{it.descricao}</span>
                          <span className="text-slate-400">•</span>
                          <span className="text-slate-500">
                            {formatNumber(it.quantidade, 2)} {it.unidade}
                          </span>
                        </span>
                      ))}
                      {itens.length > 4 && (
                        <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          +{itens.length - 4} item(ns)
                        </span>
                      )}
                    </div>
                  )}

                  {/* Barra de progresso do fluxo */}
                  {cotacao.status !== 'cancelada' && (
                    <div className="hidden md:flex items-center gap-1 pt-1">
                      {STATUS_FLUXO_ORDEM.map((st, idx) => {
                        const stepInfo = STATUS_COTACAO_META[st];
                        const done = stepInfo.stepOrder <= currentOrder;
                        const active = st === cotacao.status;
                        return (
                          <div key={st} className="flex items-center flex-1 last:flex-none">
                            <div
                              className={`flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap ${
                                active
                                  ? 'text-agro-800 font-semibold'
                                  : done
                                    ? 'text-emerald-700'
                                    : 'text-slate-400'
                              }`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  active
                                    ? 'bg-agro-600 ring-2 ring-agro-200'
                                    : done
                                      ? 'bg-emerald-500'
                                      : 'bg-slate-200'
                                }`}
                              />
                              {stepInfo.shortLabel}
                            </div>
                            {idx < STATUS_FLUXO_ORDEM.length - 1 && (
                              <div
                                className={`mx-2 h-0.5 flex-1 rounded-full ${
                                  stepInfo.stepOrder < currentOrder ? 'bg-emerald-400' : 'bg-slate-200'
                                }`}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Barra de ações */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        icon={<Send className="h-3.5 w-3.5" />}
                        onClick={() => setEmailCotacao(cotacao)}
                      >
                        E-mail Profissional
                      </Button>

                      <Button
                        variant="outline"
                        size="sm"
                        icon={<Edit3 className="h-3.5 w-3.5" />}
                        onClick={() => openEditModal(cotacao)}
                      >
                        Editar
                      </Button>

                      {cotacao.tipo === 'cotacao' &&
                        cotacao.status !== 'cancelada' &&
                        cotacao.status !== 'recebida' && (
                          <Button
                            variant="outline"
                            size="sm"
                            loading={isBusy}
                            icon={<ArrowRightLeft className="h-3.5 w-3.5 text-agro-700" />}
                            onClick={() => handleConverterEmPedido(cotacao)}
                          >
                            Converter em Pedido
                          </Button>
                        )}

                      {cotacao.status !== 'cancelada' && (
                        <Button
                          variant="outline"
                          size="sm"
                          icon={<PackagePlus className="h-3.5 w-3.5 text-sky-700" />}
                          onClick={() => navigate(`/estoque?cotacaoId=${cotacao.id}`)}
                        >
                          Lançar NF no Estoque
                        </Button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {nextAction && (
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={isBusy}
                          icon={<ArrowRight className="h-3.5 w-3.5" />}
                          onClick={() => handleStatusChange(cotacao, nextAction.nextStatus)}
                        >
                          {nextAction.label}
                        </Button>
                      )}

                      <select
                        aria-label={`Alterar status de ${formatCotacaoNumero(cotacao.numero_sequencial)}`}
                        value={cotacao.status}
                        disabled={isBusy}
                        onChange={(e) =>
                          handleStatusChange(cotacao, e.target.value as StatusCotacao)
                        }
                        className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 focus:border-agro-600 focus:outline-none focus:ring-2 focus:ring-agro-600/20"
                      >
                        <option value="rascunho">Rascunho</option>
                        <option value="enviada">Enviada</option>
                        <option value="respondida">Respondida</option>
                        <option value="aprovada">Aprovada</option>
                        <option value="pedido_emitido">Pedido Emitido</option>
                        <option value="recebida">Recebida</option>
                        <option value="cancelada">Cancelada</option>
                      </select>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeletingCotacao(cotacao)}
                        aria-label={`Excluir ${formatCotacaoNumero(cotacao.numero_sequencial)}`}
                        className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Nova / Editar Cotação ou Pedido */}
      <CotacaoFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingCotacao={editingCotacao}
        editingItens={editingCotacao ? (itensByCotacao.get(editingCotacao.id) ?? EMPTY_ITENS) : EMPTY_ITENS}
        defaultTipo={defaultTipo}
      />

      {/* Modal Pré-visualização e Envio de E-mail Profissional */}
      <CotacaoEmailModal
        open={Boolean(emailCotacao)}
        onClose={() => setEmailCotacao(null)}
        cotacao={emailCotacao}
        itens={emailCotacao ? (itensByCotacao.get(emailCotacao.id) ?? EMPTY_ITENS) : EMPTY_ITENS}
      />

      {/* Modal Confirmação de Exclusão */}
      <Modal
        open={Boolean(deletingCotacao)}
        onClose={() => setDeletingCotacao(null)}
        size="sm"
        title="Excluir Documento?"
        subtitle={
          deletingCotacao
            ? `${TIPO_COTACAO_LABEL[deletingCotacao.tipo]} ${formatCotacaoNumero(deletingCotacao.numero_sequencial)}`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setDeletingCotacao(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={Boolean(deletingCotacao && busyId === deletingCotacao.id)}
              onClick={handleConfirmDelete}
            >
              Confirmar Exclusão
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Esta ação remove permanentemente o documento e todos os seus itens vinculados. Deseja
          continuar?
        </p>
      </Modal>
    </div>
  );
}

export default CotacoesPage;
