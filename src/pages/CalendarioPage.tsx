import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  Bug,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  FlaskConical,
  List,
  Plus,
  ShieldAlert,
  Tractor,
  Wallet,
} from 'lucide-react';
import type {
  Atividade,
  EventoCalendario,
  FinanceiroLancamento,
  TipoEventoCalendario,
} from '../types/erp';
import { useErp } from '../contexts/ErpContext';
import { formatCurrencyBRL, formatDateBR, formatNumber, todayLocalISO } from '../lib/format';
import { Badge, Button, Card, EmptyState, Modal } from '../components/ui';
import {
  getEffectiveStatus,
  getStatusBadgeVariant,
  getStatusLabel,
  resolveCentroCustoDetalhe,
} from '../components/financeiro/financeiroUtils';

type ViewMode = 'mensal' | 'agenda';

interface LayerConfig {
  tipo: TipoEventoCalendario;
  label: string;
  shortLabel: string;
  chipActive: string;
  chipInactive: string;
  dotClass: string;
  eventPill: string;
  badgeVariant: 'red' | 'green' | 'amber' | 'blue' | 'purple' | 'slate';
}

const LAYERS: LayerConfig[] = [
  {
    tipo: 'pagar',
    label: 'Contas a Pagar',
    shortLabel: 'Pagar',
    chipActive: 'bg-red-600 text-white border-red-600',
    chipInactive: 'bg-white text-red-700 border-red-200 hover:bg-red-50',
    dotClass: 'bg-red-500',
    eventPill: 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100',
    badgeVariant: 'red',
  },
  {
    tipo: 'receber',
    label: 'Contas a Receber / NFs',
    shortLabel: 'Receber',
    chipActive: 'bg-emerald-600 text-white border-emerald-600',
    chipInactive: 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50',
    dotClass: 'bg-emerald-500',
    eventPill: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100',
    badgeVariant: 'green',
  },
  {
    tipo: 'defensivo',
    label: 'Defensivos',
    shortLabel: 'Defensivo',
    chipActive: 'bg-amber-500 text-white border-amber-500',
    chipInactive: 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50',
    dotClass: 'bg-amber-500',
    eventPill: 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100',
    badgeVariant: 'amber',
  },
  {
    tipo: 'adubo',
    label: 'Adubos / Fertilizantes',
    shortLabel: 'Adubo',
    chipActive: 'bg-sky-600 text-white border-sky-600',
    chipInactive: 'bg-white text-sky-800 border-sky-200 hover:bg-sky-50',
    dotClass: 'bg-sky-500',
    eventPill: 'bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100',
    badgeVariant: 'blue',
  },
  {
    tipo: 'manejo_animal',
    label: 'Manejo Animal',
    shortLabel: 'Manejo',
    chipActive: 'bg-purple-600 text-white border-purple-600',
    chipInactive: 'bg-white text-purple-800 border-purple-200 hover:bg-purple-50',
    dotClass: 'bg-purple-500',
    eventPill: 'bg-purple-50 text-purple-900 border-purple-200 hover:bg-purple-100',
    badgeVariant: 'purple',
  },
  {
    tipo: 'outra_atividade',
    label: 'Outras Atividades',
    shortLabel: 'Atividade',
    chipActive: 'bg-slate-700 text-white border-slate-700',
    chipInactive: 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100',
    dotClass: 'bg-slate-500',
    eventPill: 'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200',
    badgeVariant: 'slate',
  },
];

const LAYER_MAP = new Map<TipoEventoCalendario, LayerConfig>(LAYERS.map((l) => [l.tipo, l]));

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const MONTHS_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const TIPO_ATIVIDADE_LABELS: Record<Atividade['tipo'], string> = {
  pulverizacao_defensivo: 'Pulverização / Defensivo',
  adubacao: 'Adubação',
  plantio: 'Plantio',
  colheita: 'Colheita',
  preparo_solo: 'Preparo de Solo',
  irrigacao: 'Irrigação',
  manejo_animal: 'Manejo Animal',
  vacinacao: 'Vacinação',
  ordenha: 'Ordenha',
  manutencao_maquina: 'Manutenção de Máquina',
  outros: 'Outros',
};

/** Converte ano/mês (0-indexed)/dia locais em string `YYYY-MM-DD` sem UTC. */
function toLocalISODate(year: number, monthZeroBased: number, day: number): string {
  const dt = new Date(year, monthZeroBased, day);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatMonthKey(year: number, monthZeroBased: number): string {
  return `${year}-${String(monthZeroBased + 1).padStart(2, '0')}`;
}

function parseMonthFromISO(iso: string): { year: number; month: number } {
  const [y, m] = iso.slice(0, 7).split('-').map(Number);
  return {
    year: y || new Date().getFullYear(),
    month: (m ? m - 1 : new Date().getMonth()),
  };
}

interface CalendarCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

function buildMonthGrid(year: number, monthZeroBased: number): CalendarCell[] {
  const firstDayOfWeek = new Date(year, monthZeroBased, 1).getDay(); // 0 = Dom
  const daysInMonth = new Date(year, monthZeroBased + 1, 0).getDate();
  const cells: CalendarCell[] = [];

  // Dias do mês anterior para preencher Dom..primeiro dia
  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const dt = new Date(year, monthZeroBased, -i);
    cells.push({
      iso: toLocalISODate(dt.getFullYear(), dt.getMonth(), dt.getDate()),
      day: dt.getDate(),
      inCurrentMonth: false,
    });
  }

  // Dias do mês atual
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      iso: toLocalISODate(year, monthZeroBased, day),
      day,
      inCurrentMonth: true,
    });
  }

  // Completa até múltiplo de 7 (5 ou 6 semanas)
  const remainder = cells.length % 7;
  if (remainder !== 0) {
    const needed = 7 - remainder;
    for (let d = 1; d <= needed; d++) {
      const dt = new Date(year, monthZeroBased + 1, d);
      cells.push({
        iso: toLocalISODate(dt.getFullYear(), dt.getMonth(), dt.getDate()),
        day: dt.getDate(),
        inCurrentMonth: false,
      });
    }
  }

  return cells;
}

export function CalendarioPage() {
  const {
    eventosCalendario,
    financeiroLancamentos,
    atividades,
    atividadeInsumos,
    insumos,
    fazendas,
    talhoes,
    safras,
    culturas,
    talhaoSafras,
    lotesAnimais,
    maquinas,
    fornecedores,
    clientes,
    selectedFazendaId,
  } = useErp();

  const hojeISO = todayLocalISO();
  const initialMonth = useMemo(() => parseMonthFromISO(hojeISO), [hojeISO]);

  const [viewYear, setViewYear] = useState(initialMonth.year);
  const [viewMonth, setViewMonth] = useState(initialMonth.month);
  const [viewMode, setViewMode] = useState<ViewMode>('mensal');
  const [activeLayers, setActiveLayers] = useState<Set<TipoEventoCalendario>>(
    () => new Set(LAYERS.map((l) => l.tipo)),
  );

  // Modal de detalhes (por dia ou evento específico)
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [focusedEventoId, setFocusedEventoId] = useState<string | null>(null);

  const monthKey = formatMonthKey(viewYear, viewMonth);

  const toggleLayer = (tipo: TipoEventoCalendario) => {
    setActiveLayers((prev) => {
      const next = new Set(prev);
      if (next.has(tipo)) {
        next.delete(tipo);
      } else {
        next.add(tipo);
      }
      return next;
    });
  };

  const resetAllLayers = () => {
    setActiveLayers(new Set(LAYERS.map((l) => l.tipo)));
  };

  const handlePrevMonth = () => {
    const dt = new Date(viewYear, viewMonth - 1, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  const handleNextMonth = () => {
    const dt = new Date(viewYear, viewMonth + 1, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  const handleToday = () => {
    const cur = parseMonthFromISO(hojeISO);
    setViewYear(cur.year);
    setViewMonth(cur.month);
  };

  const monthGrid = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  // Lookup maps
  const finMap = useMemo(
    () => new Map(financeiroLancamentos.map((f) => [f.id, f])),
    [financeiroLancamentos],
  );
  const atvMap = useMemo(() => new Map(atividades.map((a) => [a.id, a])), [atividades]);
  const insumoMap = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);
  const talhaoMap = useMemo(() => new Map(talhoes.map((t) => [t.id, t])), [talhoes]);
  const loteMap = useMemo(() => new Map(lotesAnimais.map((l) => [l.id, l])), [lotesAnimais]);
  const maquinaMap = useMemo(() => new Map(maquinas.map((m) => [m.id, m])), [maquinas]);
  const fornecedorMap = useMemo(
    () => new Map(fornecedores.map((f) => [f.id, f.nome_fantasia || f.nome_razao_social])),
    [fornecedores],
  );
  const clienteMap = useMemo(
    () => new Map(clientes.map((c) => [c.id, c.nome_razao_social])),
    [clientes],
  );
  const ccLookup = useMemo(
    () => ({ fazendas, talhoes, safras, culturas, talhaoSafras, lotesAnimais, maquinas }),
    [fazendas, talhoes, safras, culturas, talhaoSafras, lotesAnimais, maquinas],
  );

  const selectedFazendaNome = useMemo(() => {
    if (selectedFazendaId === 'all') return null;
    return fazendas.find((f) => f.id === selectedFazendaId)?.nome ?? null;
  }, [selectedFazendaId, fazendas]);

  // Filtra eventos conforme o seletor global de fazenda (lançamentos administrativos sem fazenda permanecem visíveis)
  const eventosDaFazenda = useMemo(() => {
    if (selectedFazendaId === 'all') return eventosCalendario;
    return eventosCalendario.filter((ev) => {
      if (ev.origemTipo === 'financeiro') {
        const lanc = finMap.get(ev.origemId);
        return !lanc || !lanc.fazenda_id || lanc.fazenda_id === selectedFazendaId;
      }
      const atv = atvMap.get(ev.origemId);
      return atv ? atv.fazenda_id === selectedFazendaId : false;
    });
  }, [eventosCalendario, selectedFazendaId, finMap, atvMap]);

  // Resumo do mês (independe dos chips de camada para refletir o mês completo da fazenda selecionada)
  const monthSummary = useMemo(() => {
    const evsMes = eventosDaFazenda.filter((e) => e.data.slice(0, 7) === monthKey);
    const totalPagar = evsMes
      .filter((e) => e.tipo === 'pagar')
      .reduce((s, e) => s + (e.valor ?? 0), 0);
    const totalReceber = evsMes
      .filter((e) => e.tipo === 'receber')
      .reduce((s, e) => s + (e.valor ?? 0), 0);
    const countDefensivo = evsMes.filter((e) => e.tipo === 'defensivo').length;
    const countAdubo = evsMes.filter((e) => e.tipo === 'adubo').length;
    return { totalPagar, totalReceber, countDefensivo, countAdubo, totalEventos: evsMes.length };
  }, [eventosDaFazenda, monthKey]);

  const filteredEventos = useMemo(
    () => eventosDaFazenda.filter((e) => activeLayers.has(e.tipo)),
    [eventosDaFazenda, activeLayers],
  );

  const eventosByDate = useMemo(() => {
    const map = new Map<string, EventoCalendario[]>();
    for (const ev of filteredEventos) {
      const key = ev.data.slice(0, 10);
      const list = map.get(key);
      if (list) {
        list.push(ev);
      } else {
        map.set(key, [ev]);
      }
    }
    return map;
  }, [filteredEventos]);

  const agendaGroups = useMemo(() => {
    const evsMes = filteredEventos
      .filter((e) => e.data.slice(0, 7) === monthKey)
      .sort((a, b) => a.data.localeCompare(b.data));

    const groups: Array<{ date: string; eventos: EventoCalendario[] }> = [];
    for (const ev of evsMes) {
      const key = ev.data.slice(0, 10);
      const last = groups[groups.length - 1];
      if (last && last.date === key) {
        last.eventos.push(ev);
      } else {
        groups.push({ date: key, eventos: [ev] });
      }
    }
    return groups;
  }, [filteredEventos, monthKey]);

  const selectedDayEventos = useMemo(() => {
    if (!selectedDate) return [];
    const list = eventosDaFazenda.filter((e) => e.data.slice(0, 10) === selectedDate);
    if (focusedEventoId) {
      const focused = list.find((e) => e.id === focusedEventoId);
      const rest = list.filter((e) => e.id !== focusedEventoId);
      return focused ? [focused, ...rest] : list;
    }
    return list;
  }, [selectedDate, focusedEventoId, eventosDaFazenda]);

  const openDay = (iso: string, eventoId?: string) => {
    setSelectedDate(iso);
    setFocusedEventoId(eventoId ?? null);
  };

  const renderFinanceiroDetail = (lanc: FinanceiroLancamento) => {
    const effective = getEffectiveStatus(lanc, hojeISO);
    const cc = resolveCentroCustoDetalhe(lanc, ccLookup);
    const parceiro =
      lanc.tipo === 'pagar'
        ? lanc.fornecedor_id
          ? fornecedorMap.get(lanc.fornecedor_id)
          : undefined
        : lanc.cliente_id
          ? clienteMap.get(lanc.cliente_id)
          : undefined;

    return (
      <div className="space-y-2.5 text-xs sm:text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant={getStatusBadgeVariant(effective)} dot>
            {getStatusLabel(effective)}
          </Badge>
          <span
            className={`text-base font-bold tabular-nums ${
              lanc.tipo === 'pagar' ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {formatCurrencyBRL(lanc.valor)}
          </span>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 text-xs text-slate-600 bg-slate-50 rounded-lg p-3">
          <div>
            <span className="text-slate-400 block">Categoria</span>
            <strong className="text-slate-800">{lanc.categoria}</strong>
          </div>
          <div>
            <span className="text-slate-400 block">Vencimento</span>
            <strong className="text-slate-800">{formatDateBR(lanc.data_vencimento)}</strong>
          </div>
          <div>
            <span className="text-slate-400 block">Centro de Custo ({cc.tipoLabel})</span>
            <strong className="text-slate-800">{cc.detalhe}</strong>
          </div>
          {parceiro && (
            <div>
              <span className="text-slate-400 block">
                {lanc.tipo === 'pagar' ? 'Fornecedor' : 'Cliente'}
              </span>
              <strong className="text-slate-800">{parceiro}</strong>
            </div>
          )}
          {lanc.forma_pagamento && (
            <div>
              <span className="text-slate-400 block">Forma de Pagamento</span>
              <strong className="text-slate-800">{lanc.forma_pagamento}</strong>
            </div>
          )}
          {lanc.data_liquidacao && (
            <div>
              <span className="text-slate-400 block">
                {lanc.tipo === 'pagar' ? 'Pago em' : 'Recebido em'}
              </span>
              <strong className="text-emerald-700">{formatDateBR(lanc.data_liquidacao)}</strong>
            </div>
          )}
        </div>

        {lanc.nf_emitida_numero && (
          <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-sky-900">
              <FileText className="h-3.5 w-3.5" />
              NF Emitida {lanc.nf_emitida_numero}
              {lanc.nf_emitida_serie ? ` • Série ${lanc.nf_emitida_serie}` : ''}
            </div>
            {lanc.nf_emitida_data && (
              <p className="text-sky-800">Emissão: {formatDateBR(lanc.nf_emitida_data)}</p>
            )}
            {lanc.quantidade_vendida !== null && lanc.quantidade_vendida > 0 && (
              <p className="text-sky-800">
                Volume: <strong>{formatNumber(lanc.quantidade_vendida, 2)}</strong>{' '}
                {lanc.unidade_vendida || 'un'}
              </p>
            )}
            {lanc.nf_emitida_chave && (
              <p className="text-[11px] text-sky-700 break-all">
                Chave: {lanc.nf_emitida_chave}
              </p>
            )}
          </div>
        )}

        {lanc.observacoes && (
          <p className="text-xs text-slate-600 italic">{lanc.observacoes}</p>
        )}

        <div className="pt-1">
          <Link
            to={`/financeiro?aba=${lanc.tipo}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-agro-700 hover:underline"
          >
            <Wallet className="h-3.5 w-3.5" />
            Abrir no Financeiro →
          </Link>
        </div>
      </div>
    );
  };

  const renderAtividadeDetail = (atv: Atividade) => {
    const talhao = atv.talhao_id ? talhaoMap.get(atv.talhao_id) : undefined;
    const lote = atv.lote_animal_id ? loteMap.get(atv.lote_animal_id) : undefined;
    const maquina = atv.maquina_id ? maquinaMap.get(atv.maquina_id) : undefined;
    const itensAplicados = atividadeInsumos.filter((ai) => ai.atividade_id === atv.id);

    return (
      <div className="space-y-2.5 text-xs sm:text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={atv.status === 'realizada' ? 'green' : 'blue'} dot>
            {atv.status === 'realizada' ? 'Realizada' : 'Planejada'}
          </Badge>
          <span className="text-xs font-medium text-slate-600">
            {TIPO_ATIVIDADE_LABELS[atv.tipo] ?? atv.tipo}
          </span>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 text-xs text-slate-600 bg-slate-50 rounded-lg p-3">
          {talhao && (
            <div>
              <span className="text-slate-400 block">Talhão</span>
              <strong className="text-slate-800">{talhao.nome}</strong>
            </div>
          )}
          {lote && (
            <div>
              <span className="text-slate-400 block">Lote Animal</span>
              <strong className="text-slate-800">
                {lote.nome} ({lote.quantidade_cabecas} cab.)
              </strong>
            </div>
          )}
          {atv.area_trabalhada_ha !== null && atv.area_trabalhada_ha > 0 && (
            <div>
              <span className="text-slate-400 block">Área Aplicada</span>
              <strong className="text-slate-800">{formatNumber(atv.area_trabalhada_ha, 2)} ha</strong>
            </div>
          )}
          {maquina && (
            <div>
              <span className="text-slate-400 block">Máquina / Horas</span>
              <strong className="text-slate-800 inline-flex items-center gap-1">
                <Tractor className="h-3.5 w-3.5 text-slate-500" />
                {maquina.nome}
                {atv.horas_maquina > 0 ? ` (${formatNumber(atv.horas_maquina, 1)} h)` : ''}
              </strong>
            </div>
          )}
          {atv.responsavel && (
            <div>
              <span className="text-slate-400 block">Responsável</span>
              <strong className="text-slate-800">{atv.responsavel}</strong>
            </div>
          )}
          {(atv.clima || atv.condicao_aplicacao) && (
            <div>
              <span className="text-slate-400 block">Clima / Condições</span>
              <strong className="text-slate-800">
                {[atv.clima, atv.condicao_aplicacao].filter(Boolean).join(' • ')}
              </strong>
            </div>
          )}
        </div>

        {itensAplicados.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-700">Insumos / Doses Aplicadas</p>
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {itensAplicados.map((ai) => {
                const ins = insumoMap.get(ai.insumo_id);
                return (
                  <div key={ai.id} className="p-2.5 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {ins?.nome ?? 'Insumo'}
                      </span>
                      <span className="text-slate-700 tabular-nums">
                        <strong>{formatNumber(ai.quantidade, 2)}</strong> {ai.unidade}
                        {ai.dose_por_ha !== null && ai.dose_por_ha > 0
                          ? ` (${formatNumber(ai.dose_por_ha, 2)} ${ai.unidade}/ha)`
                          : ''}
                      </span>
                    </div>
                    {(ins?.principio_ativo || (ins && ins.carencia_dias > 0)) && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-amber-800">
                        {ins.principio_ativo && (
                          <span>Princ. ativo: {ins.principio_ativo}</span>
                        )}
                        {ins.carencia_dias > 0 && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 font-medium">
                            <ShieldAlert className="h-3 w-3" />
                            Carência: {ins.carencia_dias} dia(s)
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {atv.observacoes && (
          <p className="text-xs text-slate-600 italic">{atv.observacoes}</p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Resumo do mês no topo */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="border-l-4 border-l-red-500">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-slate-500">A Pagar em {MONTHS_PT[viewMonth]}</p>
            <ArrowDownRight className="h-4 w-4 text-red-500" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
            {formatCurrencyBRL(monthSummary.totalPagar)}
          </p>
        </Card>

        <Card className="border-l-4 border-l-emerald-500">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-slate-500">A Receber em {MONTHS_PT[viewMonth]}</p>
            <ArrowUpRight className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
            {formatCurrencyBRL(monthSummary.totalReceber)}
          </p>
        </Card>

        <Card className="border-l-4 border-l-amber-500">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-slate-500">Aplicações de Defensivo</p>
            <Bug className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
            {monthSummary.countDefensivo}
          </p>
        </Card>

        <Card className="border-l-4 border-l-sky-500">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-slate-500">Aplicações de Adubo</p>
            <FlaskConical className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
            {monthSummary.countAdubo}
          </p>
        </Card>
      </div>

      {/* Controles de navegação, alternador Mensal/Agenda e filtros de camada */}
      <Card padding="sm" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handlePrevMonth}
              aria-label="Mês anterior"
              icon={<ChevronLeft className="h-4 w-4" />}
            />
            <h2 className="min-w-[155px] text-center text-base sm:text-lg font-bold text-slate-900">
              {MONTHS_PT[viewMonth]} {viewYear}
            </h2>
            <Button
              variant="outline"
              size="sm"
              onClick={handleNextMonth}
              aria-label="Próximo mês"
              icon={<ChevronRight className="h-4 w-4" />}
            />
            <Button variant="ghost" size="sm" onClick={handleToday}>
              Hoje
            </Button>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('mensal')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'mensal'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              Mensal
            </button>
            <button
              type="button"
              onClick={() => setViewMode('agenda')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'agenda'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Agenda
            </button>
          </div>
        </div>

        {/* Chips de camadas */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          {LAYERS.map((layer) => {
            const active = activeLayers.has(layer.tipo);
            return (
              <button
                key={layer.tipo}
                type="button"
                onClick={() => toggleLayer(layer.tipo)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  active ? layer.chipActive : layer.chipInactive
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${active ? 'bg-white' : layer.dotClass}`}
                />
                {layer.label}
              </button>
            );
          })}
          {activeLayers.size < LAYERS.length && (
            <button
              type="button"
              onClick={resetAllLayers}
              className="text-xs font-medium text-agro-700 hover:underline px-2"
            >
              Mostrar todas
            </button>
          )}
          {selectedFazendaNome && (
            <Badge variant="green" className="ml-auto">
              Fazenda: {selectedFazendaNome}
            </Badge>
          )}
        </div>
      </Card>

      {/* Visualização Mensal (Dom–Sáb) */}
      {viewMode === 'mensal' ? (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[680px]">
              <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
                {WEEKDAYS.map((wd) => (
                  <div
                    key={wd}
                    className="py-2.5 text-center text-xs font-semibold uppercase tracking-wider text-slate-500"
                  >
                    {wd}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 divide-x divide-y divide-slate-200/80">
                {monthGrid.map((cell) => {
                  const isToday = cell.iso === hojeISO;
                  const dayEvents = eventosByDate.get(cell.iso) ?? [];
                  const maxVisible = 3;
                  const hiddenCount = Math.max(0, dayEvents.length - maxVisible);

                  return (
                    <div
                      key={cell.iso}
                      onClick={() => openDay(cell.iso)}
                      className={`min-h-[108px] p-1.5 transition-colors cursor-pointer ${
                        cell.inCurrentMonth
                          ? 'bg-white hover:bg-slate-50/80'
                          : 'bg-slate-50/70 text-slate-400 hover:bg-slate-100/70'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                            isToday
                              ? 'bg-agro-700 text-white shadow-sm'
                              : cell.inCurrentMonth
                                ? 'text-slate-700'
                                : 'text-slate-400'
                          }`}
                        >
                          {cell.day}
                        </span>
                        {dayEvents.length > 0 && (
                          <span className="text-[10px] font-medium text-slate-400">
                            {dayEvents.length}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1">
                        {dayEvents.slice(0, maxVisible).map((ev) => {
                          const layer = LAYER_MAP.get(ev.tipo);
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openDay(cell.iso, ev.id);
                              }}
                              className={`w-full flex items-center gap-1 rounded border px-1.5 py-0.5 text-left text-[11px] font-medium truncate transition-colors ${
                                layer?.eventPill ?? 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                              title={`${ev.titulo}${ev.valor !== undefined ? ` — ${formatCurrencyBRL(ev.valor)}` : ''}`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full shrink-0 ${layer?.dotClass ?? 'bg-slate-500'}`}
                              />
                              <span className="truncate">{ev.titulo}</span>
                            </button>
                          );
                        })}
                        {hiddenCount > 0 && (
                          <p className="text-[10px] font-semibold text-agro-700 pl-1">
                            +{hiddenCount} mais…
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </Card>
      ) : (
        /* Visualização Agenda / Lista (ideal no celular no campo) */
        <Card>
          {agendaGroups.length === 0 ? (
            <EmptyState
              icon={<CalendarIcon className="h-6 w-6" />}
              title={`Nenhum evento em ${MONTHS_PT[viewMonth]} ${viewYear}`}
              description="Ajuste os filtros de camada acima ou navegue para outro mês."
            />
          ) : (
            <div className="space-y-4">
              {agendaGroups.map((group) => {
                const isToday = group.date === hojeISO;
                return (
                  <div key={group.date} className="space-y-2">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-bold ${isToday ? 'text-agro-700' : 'text-slate-900'}`}
                        >
                          {formatDateBR(group.date)}
                        </span>
                        {isToday && <Badge variant="green">Hoje</Badge>}
                      </div>
                      <button
                        type="button"
                        onClick={() => openDay(group.date)}
                        className="text-xs font-medium text-agro-700 hover:underline inline-flex items-center gap-1"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Ações do dia
                      </button>
                    </div>

                    <div className="space-y-2">
                      {group.eventos.map((ev) => {
                        const layer = LAYER_MAP.get(ev.tipo);
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => openDay(group.date, ev.id)}
                            className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left hover:border-agro-300 hover:bg-agro-50/30 transition-colors"
                          >
                            <div className="min-w-0 flex items-start gap-2.5">
                              <span
                                className={`mt-1.5 h-2.5 w-2.5 rounded-full shrink-0 ${layer?.dotClass ?? 'bg-slate-500'}`}
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900 truncate">
                                  {ev.titulo}
                                </p>
                                <p className="text-xs text-slate-500 truncate">{ev.subtitulo}</p>
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-1 shrink-0">
                              <Badge variant={layer?.badgeVariant ?? 'slate'}>
                                {layer?.shortLabel ?? ev.tipo}
                              </Badge>
                              {ev.valor !== undefined && (
                                <span
                                  className={`text-xs font-bold tabular-nums ${
                                    ev.tipo === 'pagar' ? 'text-red-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {formatCurrencyBRL(ev.valor)}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Modal de detalhes do dia / evento */}
      <Modal
        open={Boolean(selectedDate)}
        onClose={() => {
          setSelectedDate(null);
          setFocusedEventoId(null);
        }}
        size="lg"
        title={selectedDate ? `Eventos em ${formatDateBR(selectedDate)}` : 'Detalhes'}
        subtitle={
          selectedDayEventos.length > 0
            ? `${selectedDayEventos.length} registro(s) encontrado(s) nesta data`
            : 'Nenhum evento registrado para esta data'
        }
        footer={
          selectedDate ? (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="flex flex-wrap gap-2">
                <Link
                  to={`/apontamentos?data=${selectedDate}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-agro-700 px-3 py-2 text-xs font-semibold text-white hover:bg-agro-800 transition-colors"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  Novo Apontamento
                </Link>
                <Link
                  to={`/financeiro?novo=pagar&data=${selectedDate}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 transition-colors"
                >
                  <ArrowDownRight className="h-3.5 w-3.5" />
                  Nova Conta a Pagar
                </Link>
                <Link
                  to={`/financeiro?novo=receber&data=${selectedDate}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Novo Recebimento / NF
                </Link>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedDate(null);
                  setFocusedEventoId(null);
                }}
              >
                Fechar
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedDayEventos.length === 0 ? (
          <EmptyState
            icon={<CalendarIcon className="h-6 w-6" />}
            title="Dia livre"
            description="Use os atalhos abaixo para registrar um apontamento de campo ou lançamento financeiro nesta data."
          />
        ) : (
          <div className="space-y-4">
            {selectedDayEventos.map((ev) => {
              const layer = LAYER_MAP.get(ev.tipo);
              const isFocused = focusedEventoId === ev.id;
              const lanc = ev.origemTipo === 'financeiro' ? finMap.get(ev.origemId) : undefined;
              const atv = ev.origemTipo === 'atividade' ? atvMap.get(ev.origemId) : undefined;

              return (
                <div
                  key={ev.id}
                  className={`rounded-xl border p-4 space-y-3 ${
                    isFocused
                      ? 'border-agro-400 bg-agro-50/20 ring-1 ring-agro-200'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 rounded-full shrink-0 ${layer?.dotClass ?? 'bg-slate-500'}`}
                        />
                        <h4 className="text-sm sm:text-base font-bold text-slate-900">
                          {ev.titulo}
                        </h4>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{ev.subtitulo}</p>
                    </div>
                    <Badge variant={layer?.badgeVariant ?? 'slate'}>
                      {layer?.label ?? ev.tipo}
                    </Badge>
                  </div>

                  {lanc && renderFinanceiroDetail(lanc)}
                  {atv && renderAtividadeDetail(atv)}
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default CalendarioPage;
