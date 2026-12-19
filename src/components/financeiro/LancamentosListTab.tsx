import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit2,
  FileText,
  Filter,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CentroCustoTipo,
  FinanceiroLancamento,
  TipoLancamentoFinanceiro,
} from '../../types/erp';
import { useErp } from '../../contexts/ErpContext';
import { addDaysISO, currentMonthISO, formatCurrencyBRL, formatDateBR, formatNumber, todayLocalISO } from '../../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, Input, Select } from '../ui';
import {
  CENTRO_CUSTO_OPTIONS,
  getEffectiveStatus,
  getStatusBadgeVariant,
  getStatusLabel,
  isOpenLancamento,
  resolveCentroCustoDetalhe,
} from './financeiroUtils';

export interface LancamentosListTabProps {
  tipo: TipoLancamentoFinanceiro;
  lancamentos: FinanceiroLancamento[];
  onNovo: () => void;
  onEditar: (lanc: FinanceiroLancamento) => void;
  onLiquidar: (lanc: FinanceiroLancamento) => void;
  onExcluir: (lanc: FinanceiroLancamento) => void;
}

type VencimentoFilter = 'todos' | 'atrasados' | 'hoje' | '7dias' | 'mes_atual';

export function LancamentosListTab({
  tipo,
  lancamentos,
  onNovo,
  onEditar,
  onLiquidar,
  onExcluir,
}: LancamentosListTabProps) {
  const {
    fazendas,
    talhoes,
    safras,
    culturas,
    talhaoSafras,
    lotesAnimais,
    maquinas,
    fornecedores,
    clientes,
  } = useErp();

  const isPagar = tipo === 'pagar';
  const hoje = todayLocalISO();
  const mesAtual = currentMonthISO();
  const em7Dias = addDaysISO(hoje, 7);

  const [busca, setBusca] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [vencimentoFilter, setVencimentoFilter] = useState<VencimentoFilter>('todos');
  const [centroCustoFilter, setCentroCustoFilter] = useState<string>('todos');

  const lookup = useMemo(
    () => ({
      fazendas,
      talhoes,
      safras,
      culturas,
      talhaoSafras,
      lotesAnimais,
      maquinas,
    }),
    [fazendas, talhoes, safras, culturas, talhaoSafras, lotesAnimais, maquinas],
  );

  const fornecedorMap = useMemo(
    () => new Map(fornecedores.map((f) => [f.id, f.nome_fantasia || f.nome_razao_social])),
    [fornecedores],
  );
  const clienteMap = useMemo(
    () => new Map(clientes.map((c) => [c.id, c.nome_razao_social])),
    [clientes],
  );

  const filtered = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return lancamentos
      .filter((l) => l.tipo === tipo)
      .map((l) => ({
        lanc: l,
        effectiveStatus: getEffectiveStatus(l, hoje),
        cc: resolveCentroCustoDetalhe(l, lookup),
        parceiro: isPagar
          ? (l.fornecedor_id ? fornecedorMap.get(l.fornecedor_id) ?? '' : '')
          : (l.cliente_id ? clienteMap.get(l.cliente_id) ?? '' : ''),
      }))
      .filter(({ lanc, effectiveStatus, cc, parceiro }) => {
        if (statusFilter !== 'todos' && effectiveStatus !== statusFilter) return false;
        if (centroCustoFilter !== 'todos' && lanc.centro_custo_tipo !== (centroCustoFilter as CentroCustoTipo)) {
          return false;
        }
        const venc = lanc.data_vencimento ? lanc.data_vencimento.slice(0, 10) : '';
        if (vencimentoFilter === 'atrasados') {
          if (effectiveStatus !== 'atrasado') return false;
        } else if (vencimentoFilter === 'hoje') {
          if (venc !== hoje) return false;
        } else if (vencimentoFilter === '7dias') {
          if (!isOpenLancamento(effectiveStatus) || venc < hoje || venc > em7Dias) return false;
        } else if (vencimentoFilter === 'mes_atual') {
          if (!venc.startsWith(mesAtual)) return false;
        }

        if (q) {
          const hay = [
            lanc.descricao,
            lanc.categoria,
            parceiro,
            cc.tipoLabel,
            cc.detalhe,
            lanc.nf_emitida_numero ?? '',
            lanc.nf_emitida_chave ?? '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.lanc.data_vencimento.localeCompare(b.lanc.data_vencimento));
  }, [
    lancamentos,
    tipo,
    hoje,
    em7Dias,
    mesAtual,
    busca,
    statusFilter,
    vencimentoFilter,
    centroCustoFilter,
    lookup,
    isPagar,
    fornecedorMap,
    clienteMap,
  ]);

  const totalFiltrado = useMemo(
    () =>
      filtered
        .filter((f) => f.effectiveStatus !== 'cancelado')
        .reduce((sum, f) => sum + f.lanc.valor, 0),
    [filtered],
  );

  const hasFilters =
    busca.trim() !== '' ||
    statusFilter !== 'todos' ||
    vencimentoFilter !== 'todos' ||
    centroCustoFilter !== 'todos';

  const clearFilters = () => {
    setBusca('');
    setStatusFilter('todos');
    setVencimentoFilter('todos');
    setCentroCustoFilter('todos');
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title={isPagar ? 'Contas a Pagar' : 'Contas a Receber & NFs Emitidas'}
          subtitle={
            isPagar
              ? 'Despesas e parcelas vinculadas obrigatoriamente ao centro de custo da propriedade'
              : 'Recebimentos de vendas com registro das notas fiscais emitidas pelo escritório contábil'
          }
          action={
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="h-4 w-4" />}
              onClick={onNovo}
            >
              {isPagar ? 'Novo Lançamento a Pagar' : 'Novo Recebimento / NF Emitida'}
            </Button>
          }
        />

        {/* Filtros */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end pb-4 border-b border-slate-100">
          <div className="lg:col-span-2 relative">
            <Input
              label="Buscar"
              placeholder={
                isPagar
                  ? 'Descrição, categoria, fornecedor ou centro de custo…'
                  : 'Descrição, cliente, nº da NF ou centro de custo…'
              }
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="pl-9"
            />
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-[34px] pointer-events-none" />
          </div>

          <Select
            label="Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'todos', label: 'Todos os status' },
              { value: 'pendente', label: 'Pendente' },
              { value: 'atrasado', label: 'Atrasado' },
              { value: isPagar ? 'pago' : 'recebido', label: isPagar ? 'Pago' : 'Recebido' },
              { value: 'cancelado', label: 'Cancelado' },
            ]}
          />

          <Select
            label="Vencimento"
            value={vencimentoFilter}
            onChange={(e) => setVencimentoFilter(e.target.value as VencimentoFilter)}
            options={[
              { value: 'todos', label: 'Todas as datas' },
              { value: 'atrasados', label: 'Em atraso' },
              { value: 'hoje', label: 'Vence hoje' },
              { value: '7dias', label: 'Próximos 7 dias' },
              { value: 'mes_atual', label: 'Mês atual' },
            ]}
          />

          <Select
            label="Centro de Custo"
            value={centroCustoFilter}
            onChange={(e) => setCentroCustoFilter(e.target.value)}
            options={[
              { value: 'todos', label: 'Todos os centros' },
              ...CENTRO_CUSTO_OPTIONS,
            ]}
          />
        </div>

        {/* Barra de resumo dos filtros */}
        <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <Filter className="h-3.5 w-3.5 text-slate-400" />
            <span>
              Exibindo <strong>{filtered.length}</strong> lançamento(s) • Total:{' '}
              <strong className={isPagar ? 'text-red-700' : 'text-emerald-700'}>
                {formatCurrencyBRL(totalFiltrado)}
              </strong>
            </span>
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-agro-700 hover:underline"
            >
              <X className="h-3.5 w-3.5" />
              Limpar filtros
            </button>
          )}
        </div>

        {/* Lista */}
        {filtered.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-6 w-6" />}
            title={
              hasFilters
                ? 'Nenhum lançamento encontrado para os filtros aplicados'
                : isPagar
                  ? 'Nenhuma conta a pagar cadastrada'
                  : 'Nenhum recebimento ou NF emitida cadastrada'
            }
            description={
              hasFilters
                ? 'Tente ajustar a busca ou limpar os filtros.'
                : isPagar
                  ? 'Clique em "Novo Lançamento a Pagar" para registrar despesas da propriedade.'
                  : 'Registre suas vendas e inclua os dados da NF emitida pelo escritório contábil.'
            }
            action={
              !hasFilters ? (
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Plus className="h-4 w-4" />}
                  onClick={onNovo}
                >
                  {isPagar ? 'Novo Lançamento a Pagar' : 'Novo Recebimento / NF Emitida'}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[900px] text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-3 font-medium">Descrição / Parceiro</th>
                  {!isPagar && <th className="py-2.5 px-2 font-medium">NF Emitida / Qtd.</th>}
                  <th className="py-2.5 px-2 font-medium">Centro de Custo</th>
                  <th className="py-2.5 px-2 font-medium">Vencimento</th>
                  <th className="py-2.5 px-2 font-medium">Status</th>
                  <th className="py-2.5 px-2 font-medium text-right">Valor</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(({ lanc, effectiveStatus, cc, parceiro }) => {
                  const open = isOpenLancamento(effectiveStatus);
                  return (
                    <tr key={lanc.id} className="hover:bg-slate-50 align-top">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-slate-900">{lanc.descricao}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {lanc.categoria}
                          {parceiro ? ` • ${parceiro}` : ''}
                        </p>
                        {lanc.forma_pagamento && (
                          <p className="text-[11px] text-slate-400">{lanc.forma_pagamento}</p>
                        )}
                      </td>

                      {!isPagar && (
                        <td className="py-3 px-2">
                          {lanc.nf_emitida_numero ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 border border-sky-200 px-2 py-0.5 text-xs font-semibold text-sky-800">
                                <FileText className="h-3 w-3" />
                                NF {lanc.nf_emitida_numero}
                                {lanc.nf_emitida_serie ? `/${lanc.nf_emitida_serie}` : ''}
                              </span>
                              {lanc.nf_emitida_data && (
                                <p className="text-[11px] text-slate-500">
                                  Emissão: {formatDateBR(lanc.nf_emitida_data)}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Sem NF informada</span>
                          )}
                          {lanc.quantidade_vendida !== null && lanc.quantidade_vendida > 0 && (
                            <p className="text-[11px] text-slate-600 mt-0.5">
                              {formatNumber(lanc.quantidade_vendida, 2)} {lanc.unidade_vendida || 'un'}
                            </p>
                          )}
                        </td>
                      )}

                      <td className="py-3 px-2">
                        <Badge variant="slate">{cc.tipoLabel}</Badge>
                        <p className="text-xs text-slate-600 mt-1 max-w-[200px] truncate" title={cc.detalhe}>
                          {cc.detalhe}
                        </p>
                      </td>

                      <td className="py-3 px-2 whitespace-nowrap">
                        <p className="text-slate-800 font-medium">
                          {formatDateBR(lanc.data_vencimento)}
                        </p>
                        {lanc.data_liquidacao && (
                          <p className="text-[11px] text-emerald-700">
                            {isPagar ? 'Pago em ' : 'Recebido em '}
                            {formatDateBR(lanc.data_liquidacao)}
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-2">
                        <Badge variant={getStatusBadgeVariant(effectiveStatus)} dot>
                          {getStatusLabel(effectiveStatus)}
                        </Badge>
                      </td>

                      <td className="py-3 px-2 text-right whitespace-nowrap tabular-nums">
                        <span
                          className={`font-bold ${
                            lanc.status === 'cancelado'
                              ? 'text-slate-400 line-through'
                              : isPagar
                                ? 'text-red-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {formatCurrencyBRL(lanc.valor)}
                        </span>
                      </td>

                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {open && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => onLiquidar(lanc)}
                              title={isPagar ? 'Marcar como Pago' : 'Marcar como Recebido'}
                              className="border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                              icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                            >
                              <span className="hidden xl:inline">
                                {isPagar ? 'Pagar' : 'Receber'}
                              </span>
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onEditar(lanc)}
                            aria-label="Editar lançamento"
                            title="Editar"
                            icon={<Edit2 className="h-3.5 w-3.5" />}
                          />
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onExcluir(lanc)}
                            aria-label="Excluir lançamento"
                            title="Excluir"
                            className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            icon={<Trash2 className="h-3.5 w-3.5" />}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
