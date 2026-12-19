import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Beef,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CloudOff,
  Droplets,
  FlaskConical,
  MoreHorizontal,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sprout,
  Syringe,
  Tractor,
  Trash2,
  UploadCloud,
  Wheat,
  Wrench,
} from 'lucide-react';
import type { StatusAtividade, TipoAtividade } from '../types/erp';
import { useErp } from '../contexts/ErpContext';
import {
  formatCurrencyBRL,
  formatDateBR,
  formatNumber,
  generateUuid,
  todayLocalISO,
} from '../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, Input, Select, Textarea } from '../components/ui';
import type { BadgeVariant } from '../components/ui';

type ViewMode = 'novo' | 'historico';

interface TipoAtividadeMeta {
  value: TipoAtividade;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
  badgeVariant: BadgeVariant;
  isAnimal?: boolean;
  isMachineOnly?: boolean;
  primary?: boolean;
}

const TIPO_ATIVIDADE_LIST: TipoAtividadeMeta[] = [
  {
    value: 'pulverizacao_defensivo',
    label: 'Pulverização / Defensivo',
    shortLabel: 'Pulverização',
    icon: <ShieldAlert className="h-5 w-5" />,
    badgeVariant: 'red',
    primary: true,
  },
  {
    value: 'adubacao',
    label: 'Adubação',
    shortLabel: 'Adubação',
    icon: <FlaskConical className="h-5 w-5" />,
    badgeVariant: 'blue',
    primary: true,
  },
  {
    value: 'plantio',
    label: 'Plantio',
    shortLabel: 'Plantio',
    icon: <Sprout className="h-5 w-5" />,
    badgeVariant: 'green',
    primary: true,
  },
  {
    value: 'colheita',
    label: 'Colheita',
    shortLabel: 'Colheita',
    icon: <Wheat className="h-5 w-5" />,
    badgeVariant: 'amber',
    primary: true,
  },
  {
    value: 'manejo_animal',
    label: 'Manejo Animal',
    shortLabel: 'Manejo Animal',
    icon: <Beef className="h-5 w-5" />,
    badgeVariant: 'purple',
    isAnimal: true,
    primary: true,
  },
  {
    value: 'preparo_solo',
    label: 'Preparo de Solo',
    shortLabel: 'Preparo Solo',
    icon: <Tractor className="h-5 w-5" />,
    badgeVariant: 'slate',
    primary: true,
  },
  {
    value: 'manutencao_maquina',
    label: 'Manutenção de Máquina',
    shortLabel: 'Manutenção',
    icon: <Wrench className="h-5 w-5" />,
    badgeVariant: 'amber',
    isMachineOnly: true,
    primary: true,
  },
  {
    value: 'outros',
    label: 'Outros',
    shortLabel: 'Outros',
    icon: <MoreHorizontal className="h-5 w-5" />,
    badgeVariant: 'slate',
    primary: true,
  },
  {
    value: 'irrigacao',
    label: 'Irrigação',
    shortLabel: 'Irrigação',
    icon: <Droplets className="h-5 w-5" />,
    badgeVariant: 'blue',
    primary: false,
  },
  {
    value: 'vacinacao',
    label: 'Vacinação',
    shortLabel: 'Vacinação',
    icon: <Syringe className="h-5 w-5" />,
    badgeVariant: 'purple',
    isAnimal: true,
    primary: false,
  },
  {
    value: 'ordenha',
    label: 'Ordenha',
    shortLabel: 'Ordenha',
    icon: <Beef className="h-5 w-5" />,
    badgeVariant: 'purple',
    isAnimal: true,
    primary: false,
  },
];

const TIPO_MAP = new Map<TipoAtividade, TipoAtividadeMeta>(
  TIPO_ATIVIDADE_LIST.map((t) => [t.value, t]),
);

const STATUS_META: Record<StatusAtividade, { label: string; variant: BadgeVariant }> = {
  realizada: { label: 'Realizada', variant: 'green' },
  planejada: { label: 'Planejada', variant: 'blue' },
  cancelada: { label: 'Cancelada', variant: 'slate' },
};

interface DraftInsumoLinha {
  key: string;
  insumo_id: string;
  modo: 'dose_ha' | 'direto';
  dose_por_ha: string;
  quantidade_direta: string;
}

function createEmptyInsumoLinha(defaultModo: 'dose_ha' | 'direto' = 'dose_ha'): DraftInsumoLinha {
  return {
    key: generateUuid(),
    insumo_id: '',
    modo: defaultModo,
    dose_por_ha: '',
    quantidade_direta: '',
  };
}

export function ApontamentosPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    fazendas,
    talhoes,
    talhaoSafras,
    safras,
    culturas,
    lotesAnimais,
    maquinas,
    insumos,
    atividades,
    atividadeInsumos,
    isOnline,
    isDemoMode,
    pendingApontamentos,
    syncing,
    loading,
    syncOfflineQueue,
    discardPendingApontamento,
    registrarApontamento,
    addToast,
  } = useErp();

  const [confirmDiscardUuid, setConfirmDiscardUuid] = useState<string | null>(null);
  const consumedParamsRef = useRef(false);
  const defaultFazendaSetRef = useRef(false);

  const [viewMode, setViewMode] = useState<ViewMode>('novo');

  // Form state
  const [tipo, setTipo] = useState<TipoAtividade>('pulverizacao_defensivo');
  const [titulo, setTitulo] = useState('');
  const [dataAtividade, setDataAtividade] = useState(todayLocalISO());
  const [fazendaId, setFazendaId] = useState('');
  const [talhaoId, setTalhaoId] = useState('');
  const [talhaoSafraId, setTalhaoSafraId] = useState('');
  const [loteAnimalId, setLoteAnimalId] = useState('');
  const [maquinaId, setMaquinaId] = useState('');
  const [horasMaquina, setHorasMaquina] = useState('');
  const [areaAplicadaHa, setAreaAplicadaHa] = useState('');
  const [responsavel, setResponsavel] = useState('');
  const [clima, setClima] = useState('');
  const [status, setStatus] = useState<StatusAtividade>('realizada');
  const [observacoes, setObservacoes] = useState('');
  const [insumoLinhas, setInsumoLinhas] = useState<DraftInsumoLinha[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // History filters
  const [histTipo, setHistTipo] = useState('all');
  const [histLocal, setHistLocal] = useState('all');
  const [histDataInicio, setHistDataInicio] = useState('');
  const [histDataFim, setHistDataFim] = useState('');

  const fazendasMap = useMemo(() => new Map(fazendas.map((f) => [f.id, f])), [fazendas]);
  const talhoesMap = useMemo(() => new Map(talhoes.map((t) => [t.id, t])), [talhoes]);
  const safrasMap = useMemo(() => new Map(safras.map((s) => [s.id, s])), [safras]);
  const culturasMap = useMemo(() => new Map(culturas.map((c) => [c.id, c])), [culturas]);
  const talhaoSafrasMap = useMemo(() => new Map(talhaoSafras.map((ts) => [ts.id, ts])), [talhaoSafras]);
  const lotesMap = useMemo(() => new Map(lotesAnimais.map((l) => [l.id, l])), [lotesAnimais]);
  const maquinasMap = useMemo(() => new Map(maquinas.map((m) => [m.id, m])), [maquinas]);
  const insumosMap = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);

  const tipoMeta = TIPO_MAP.get(tipo) ?? TIPO_ATIVIDADE_LIST[0];
  const isAnimalTipo = Boolean(tipoMeta.isAnimal);
  const isMachineOnlyTipo = Boolean(tipoMeta.isMachineOnly);

  // AUD-05: Consome query params uma única vez (fazendaId, talhaoId, talhaoSafraId, loteAnimalId, data)
  useEffect(() => {
    if (consumedParamsRef.current) return;

    const paramFazendaId = searchParams.get('fazendaId');
    const paramTalhaoId = searchParams.get('talhaoId');
    const paramTalhaoSafraId = searchParams.get('talhaoSafraId');
    const paramLoteAnimalId = searchParams.get('loteAnimalId');
    const paramData = searchParams.get('data');

    const hasAnyParam = Boolean(
      paramFazendaId || paramTalhaoId || paramTalhaoSafraId || paramLoteAnimalId || paramData,
    );
    if (!hasAnyParam) {
      consumedParamsRef.current = true;
      return;
    }

    // Aguarda carregamento inicial se precisar resolver entidades por ID
    const needsLookup = Boolean(paramFazendaId || paramTalhaoId || paramTalhaoSafraId || paramLoteAnimalId);
    if (loading && needsLookup) return;

    if (paramData && /^\d{4}-\d{2}-\d{2}$/.test(paramData)) {
      setDataAtividade(paramData);
    }

    if (paramLoteAnimalId) {
      const lote = lotesAnimais.find((l) => l.id === paramLoteAnimalId);
      setTipo((prev) => (TIPO_MAP.get(prev)?.isAnimal ? prev : 'manejo_animal'));
      setLoteAnimalId(paramLoteAnimalId);
      setTalhaoId('');
      setTalhaoSafraId('');
      setAreaAplicadaHa('');
      if (lote) {
        setFazendaId(paramFazendaId || lote.fazenda_id);
        defaultFazendaSetRef.current = true;
      } else if (paramFazendaId) {
        setFazendaId(paramFazendaId);
        defaultFazendaSetRef.current = true;
      }
      setViewMode('novo');
    } else if (paramTalhaoSafraId) {
      const ts = talhaoSafras.find((item) => item.id === paramTalhaoSafraId);
      if (ts) {
        const tal = talhoes.find((t) => t.id === ts.talhao_id);
        setTalhaoSafraId(ts.id);
        setTalhaoId(ts.talhao_id);
        if (tal) {
          setFazendaId(paramFazendaId || tal.fazenda_id);
          defaultFazendaSetRef.current = true;
          setAreaAplicadaHa(String(ts.area_plantada_ha || tal.area_ha));
        } else if (paramFazendaId) {
          setFazendaId(paramFazendaId);
          defaultFazendaSetRef.current = true;
        }
      }
      setViewMode('novo');
    } else if (paramTalhaoId) {
      const tal = talhoes.find((t) => t.id === paramTalhaoId);
      if (tal) {
        setFazendaId(paramFazendaId || tal.fazenda_id);
        defaultFazendaSetRef.current = true;
        setTalhaoId(tal.id);
        setAreaAplicadaHa(String(tal.area_ha));
        const tsAtiva =
          talhaoSafras.find((ts) => ts.talhao_id === tal.id && ts.status === 'em_andamento') ||
          talhaoSafras.find((ts) => ts.talhao_id === tal.id);
        if (tsAtiva) {
          setTalhaoSafraId(tsAtiva.id);
          setAreaAplicadaHa(String(tsAtiva.area_plantada_ha || tal.area_ha));
        }
      } else if (paramFazendaId) {
        setFazendaId(paramFazendaId);
        defaultFazendaSetRef.current = true;
      }
      setViewMode('novo');
    } else if (paramFazendaId) {
      if (fazendas.some((f) => f.id === paramFazendaId)) {
        setFazendaId(paramFazendaId);
        defaultFazendaSetRef.current = true;
      }
      setViewMode('novo');
    } else if (paramData) {
      setViewMode('novo');
    }

    consumedParamsRef.current = true;
    const next = new URLSearchParams(searchParams);
    next.delete('fazendaId');
    next.delete('talhaoId');
    next.delete('talhaoSafraId');
    next.delete('loteAnimalId');
    next.delete('data');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, loading, fazendas, talhoes, talhaoSafras, lotesAnimais]);

  // Seleciona a primeira fazenda como padrão apenas uma vez, sem sobrescrever escolhas manuais
  useEffect(() => {
    if (defaultFazendaSetRef.current) return;
    if (!fazendaId && fazendas.length > 0) {
      setFazendaId(fazendas[0].id);
      defaultFazendaSetRef.current = true;
    }
  }, [fazendas, fazendaId]);

  const talhoesDaFazenda = useMemo(
    () => talhoes.filter((t) => t.ativo && (!fazendaId || t.fazenda_id === fazendaId)),
    [talhoes, fazendaId],
  );

  const talhaoSafrasDoTalhao = useMemo(
    () => talhaoSafras.filter((ts) => ts.talhao_id === talhaoId),
    [talhaoSafras, talhaoId],
  );

  const lotesDaFazenda = useMemo(
    () => lotesAnimais.filter((l) => l.status === 'ativo' && (!fazendaId || l.fazenda_id === fazendaId)),
    [lotesAnimais, fazendaId],
  );

  const maquinasDaFazenda = useMemo(
    () => maquinas.filter((m) => m.status !== 'inativo' && (!fazendaId || !m.fazenda_id || m.fazenda_id === fazendaId)),
    [maquinas, fazendaId],
  );

  const ativosInsumos = useMemo(() => insumos.filter((i) => i.ativo), [insumos]);

  const selectedMaquina = maquinaId ? maquinasMap.get(maquinaId) : undefined;
  const parsedHoras = Number(horasMaquina.replace(',', '.')) || 0;
  const custoMaquinaEstimado = useMemo(() => {
    if (!selectedMaquina || !Number.isFinite(parsedHoras) || parsedHoras <= 0) return 0;
    return Number((parsedHoras * (selectedMaquina.custo_hora_estimado || 0)).toFixed(2));
  }, [selectedMaquina, parsedHoras]);

  const parsedAreaHa = Number(areaAplicadaHa.replace(',', '.')) || 0;

  const computeLinhaQuantidade = (linha: DraftInsumoLinha): number => {
    if (linha.modo === 'dose_ha') {
      const dose = Number(linha.dose_por_ha.replace(',', '.'));
      if (!Number.isFinite(dose) || dose <= 0 || parsedAreaHa <= 0) return 0;
      return Number((dose * parsedAreaHa).toFixed(4));
    }
    const direct = Number(linha.quantidade_direta.replace(',', '.'));
    return Number.isFinite(direct) && direct > 0 ? Number(direct.toFixed(4)) : 0;
  };

  const handleSelectTalhao = (newTalhaoId: string) => {
    setTalhaoId(newTalhaoId);
    const tal = talhoesMap.get(newTalhaoId);
    if (tal) {
      setAreaAplicadaHa(String(tal.area_ha));
      const tsAtiva =
        talhaoSafras.find((ts) => ts.talhao_id === tal.id && ts.status === 'em_andamento') ||
        talhaoSafras.find((ts) => ts.talhao_id === tal.id);
      setTalhaoSafraId(tsAtiva?.id ?? '');
      if (tsAtiva?.area_plantada_ha) {
        setAreaAplicadaHa(String(tsAtiva.area_plantada_ha));
      }
    } else {
      setTalhaoSafraId('');
      setAreaAplicadaHa('');
    }
  };

  const handleAddInsumo = () => {
    const defaultModo = isAnimalTipo || isMachineOnlyTipo || parsedAreaHa <= 0 ? 'direto' : 'dose_ha';
    setInsumoLinhas((prev) => [...prev, createEmptyInsumoLinha(defaultModo)]);
  };

  const updateLinha = (key: string, patch: Partial<DraftInsumoLinha>) => {
    setInsumoLinhas((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const removeLinha = (key: string) => {
    setInsumoLinhas((prev) => prev.filter((l) => l.key !== key));
  };

  const totalCustoInsumosEstimado = useMemo(() => {
    return insumoLinhas.reduce((acc, linha) => {
      const ins = insumosMap.get(linha.insumo_id);
      const qtd = computeLinhaQuantidade(linha);
      if (!ins || qtd <= 0) return acc;
      return acc + qtd * Math.max(0, ins.custo_medio);
    }, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insumoLinhas, insumosMap, parsedAreaHa]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!fazendaId) {
      setFormError('Selecione a fazenda para registrar o apontamento.');
      return;
    }

    if (isAnimalTipo && !loteAnimalId && lotesDaFazenda.length > 0) {
      setFormError('Selecione o lote animal para este manejo.');
      return;
    }

    const insumosPayload = [];
    for (let idx = 0; idx < insumoLinhas.length; idx += 1) {
      const linha = insumoLinhas[idx];
      if (!linha.insumo_id) {
        setFormError(`Insumo #${idx + 1}: selecione o produto ou remova a linha.`);
        return;
      }
      const ins = insumosMap.get(linha.insumo_id);
      const qtd = computeLinhaQuantidade(linha);
      if (!ins || qtd <= 0) {
        setFormError(
          `Insumo #${idx + 1} (${ins?.nome ?? ''}): informe uma ${
            linha.modo === 'dose_ha' ? 'dose/ha e área aplicada válidas' : 'quantidade maior que zero'
          }.`,
        );
        return;
      }
      const doseNum =
        linha.modo === 'dose_ha' ? Number(linha.dose_por_ha.replace(',', '.')) || null : null;
      insumosPayload.push({
        insumo_id: ins.id,
        quantidade: qtd,
        unidade: ins.unidade,
        dose_por_ha: doseNum,
        custo_unitario_momento: ins.custo_medio,
      });
    }

    const localLabel = isAnimalTipo
      ? lotesMap.get(loteAnimalId)?.nome
      : talhoesMap.get(talhaoId)?.nome;
    const tituloFinal =
      titulo.trim() || `${tipoMeta.shortLabel}${localLabel ? ` — ${localLabel}` : ''}`;

    // L3: preserva clima em observacoes para não ser perdido no Supabase (sem coluna dedicada)
    const obsParts: string[] = [];
    if (observacoes.trim()) obsParts.push(observacoes.trim());
    if (tipo === 'pulverizacao_defensivo' && clima.trim()) {
      obsParts.push(`Clima: ${clima.trim()}`);
    }
    const observacoesFinal = obsParts.length > 0 ? obsParts.join('\n') : null;

    setSaving(true);
    try {
      const result = await registrarApontamento({
        tipo,
        titulo: tituloFinal,
        data_atividade: dataAtividade,
        fazenda_id: fazendaId,
        talhao_id: isAnimalTipo || isMachineOnlyTipo ? null : talhaoId || null,
        talhao_safra_id: isAnimalTipo || isMachineOnlyTipo ? null : talhaoSafraId || null,
        lote_animal_id: isAnimalTipo ? loteAnimalId || null : null,
        maquina_id: maquinaId || null,
        horas_maquina: parsedHoras > 0 ? parsedHoras : 0,
        custo_maquina_estimado: custoMaquinaEstimado,
        area_trabalhada_ha: !isAnimalTipo && !isMachineOnlyTipo && parsedAreaHa > 0 ? parsedAreaHa : null,
        responsavel: responsavel.trim() || null,
        clima: clima.trim() || null,
        observacoes: observacoesFinal,
        status,
        insumos: insumosPayload,
      });

      if (result.offlineQueued) {
        // Toast already fired by ErpContext
      } else {
        addToast({
          type: 'success',
          title: result.deduplicated
            ? 'Apontamento já estava sincronizado'
            : 'Apontamento salvo com sucesso!',
          description:
            status === 'realizada' && insumosPayload.length > 0
              ? `Baixa automática realizada para ${insumosPayload.length} insumo(s).`
              : `${tituloFinal} (${formatDateBR(dataAtividade)}).`,
        });
      }

      // Reset leve para facilitar próximo apontamento no campo
      setTitulo('');
      setHorasMaquina('');
      setClima('');
      setObservacoes('');
      setInsumoLinhas([]);
      setViewMode('historico');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar apontamento.';
      setFormError(msg);
      addToast({ type: 'error', title: 'Falha ao registrar', description: msg });
    } finally {
      setSaving(false);
    }
  };

  // Histórico filtrado
  const localFilterOptions = useMemo(() => {
    const opts = [{ value: 'all', label: 'Todos os talhões / lotes' }];
    talhoes.forEach((t) => opts.push({ value: `tal:${t.id}`, label: `Talhão: ${t.nome}` }));
    lotesAnimais.forEach((l) => opts.push({ value: `lote:${l.id}`, label: `Lote: ${l.nome}` }));
    return opts;
  }, [talhoes, lotesAnimais]);

  const filteredAtividades = useMemo(() => {
    return atividades
      .filter((a) => {
        if (histTipo !== 'all' && a.tipo !== histTipo) return false;
        if (histLocal.startsWith('tal:') && a.talhao_id !== histLocal.slice(4)) return false;
        if (histLocal.startsWith('lote:') && a.lote_animal_id !== histLocal.slice(5)) return false;
        if (histDataInicio && a.data_atividade < histDataInicio) return false;
        if (histDataFim && a.data_atividade > histDataFim) return false;
        return true;
      })
      .sort(
        (a, b) =>
          b.data_atividade.localeCompare(a.data_atividade) || b.created_at.localeCompare(a.created_at),
      );
  }, [atividades, histTipo, histLocal, histDataInicio, histDataFim]);

  const atividadeInsumosByAtv = useMemo(() => {
    const map = new Map<string, typeof atividadeInsumos>();
    atividadeInsumos.forEach((ai) => {
      const list = map.get(ai.atividade_id) ?? [];
      list.push(ai);
      map.set(ai.atividade_id, list);
    });
    return map;
  }, [atividadeInsumos]);

  const primaryTipos = TIPO_ATIVIDADE_LIST.filter((t) => t.primary);
  const secondaryTipos = TIPO_ATIVIDADE_LIST.filter((t) => !t.primary);

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Apontamentos de Campo (OS)
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Registro rápido com baixa automática de estoque e suporte offline no campo.
          </p>
        </div>
        <div className="flex rounded-xl bg-slate-200/80 p-1 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setViewMode('novo')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-lg px-4 min-h-[44px] text-sm font-semibold transition-all ${
              viewMode === 'novo'
                ? 'bg-agro-700 text-white shadow-sm'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <Plus className="h-4 w-4" />
            Novo Apontamento
          </button>
          <button
            type="button"
            onClick={() => setViewMode('historico')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-lg px-4 min-h-[44px] text-sm font-semibold transition-all ${
              viewMode === 'historico'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="h-4 w-4" />
            Histórico ({atividades.length})
          </button>
        </div>
      </div>

      {/* Banner Offline */}
      {!isOnline && (
        <div
          role="alert"
          className="rounded-xl border-2 border-amber-500 bg-amber-50 p-4 flex items-start gap-3 text-amber-950 shadow-sm"
        >
          <CloudOff className="h-6 w-6 text-amber-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-sm sm:text-base font-bold">
              Você está Offline (sem sinal de internet)
            </p>
            <p className="text-xs sm:text-sm text-amber-900">
              {isDemoMode
                ? 'No Modo Demonstração os dados continuam sendo salvos localmente no aparelho.'
                : 'Pode registrar normalmente! Os apontamentos ficarão salvos na fila deste dispositivo e serão sincronizados automaticamente quando o sinal voltar.'}
            </p>
          </div>
        </div>
      )}

      {/* Fila de Sincronização Offline */}
      {pendingApontamentos.length > 0 && (
        <Card padding="sm" className="border-2 border-sky-400 bg-sky-50/80 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <UploadCloud className="h-5 w-5 text-sky-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-sky-950">
                  {pendingApontamentos.length} apontamento(s) aguardando sincronização
                </h2>
                <p className="text-xs text-sky-800">
                  Salvos localmente no dispositivo. Toque em sincronizar quando houver conexão.
                </p>
              </div>
            </div>
            <Button
              onClick={() => void syncOfflineQueue()}
              loading={syncing}
              disabled={!isOnline}
              icon={<RefreshCw className="h-4 w-4" />}
              size="lg"
              className="w-full sm:w-auto min-h-[46px]"
            >
              Sincronizar Agora
            </Button>
          </div>

          <div className="space-y-2">
            {pendingApontamentos.map((item) => {
              const meta = TIPO_MAP.get(item.payload.tipo);
              const localNome = item.payload.talhao_id
                ? talhoesMap.get(item.payload.talhao_id)?.nome
                : item.payload.lote_animal_id
                  ? lotesMap.get(item.payload.lote_animal_id)?.nome
                  : undefined;
              return (
                <div
                  key={item.client_uuid}
                  className="rounded-lg bg-white border border-sky-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {item.payload.titulo}
                      </span>
                      <Badge variant={meta?.badgeVariant ?? 'slate'}>
                        {meta?.shortLabel ?? item.payload.tipo}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {formatDateBR(item.payload.data_atividade)}
                      {localNome ? ` • ${localNome}` : ''}
                      {item.payload.insumos.length > 0
                        ? ` • ${item.payload.insumos.length} insumo(s)`
                        : ''}
                    </p>
                    {item.ultimo_erro && (
                      <p className="text-xs font-medium text-red-700 mt-1 flex items-center gap-1">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        Último erro ({item.tentativas}x): {item.ultimo_erro}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant="blue" dot>
                      Pendente
                    </Badge>
                    {confirmDiscardUuid === item.client_uuid ? (
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          className="min-h-[38px]"
                          onClick={async () => {
                            await discardPendingApontamento(item.client_uuid);
                            setConfirmDiscardUuid(null);
                            addToast({
                              type: 'info',
                              title: 'Pendência descartada',
                              description: `"${item.payload.titulo}" foi removido da fila offline.`,
                            });
                          }}
                        >
                          Confirmar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="min-h-[38px]"
                          onClick={() => setConfirmDiscardUuid(null)}
                        >
                          Cancelar
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-[38px] text-red-700 border-red-200 hover:bg-red-50"
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                        onClick={() => setConfirmDiscardUuid(item.client_uuid)}
                      >
                        Descartar
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* MODO: NOVO APONTAMENTO */}
      {viewMode === 'novo' && (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 1. Escolha rápida do tipo */}
          <Card padding="sm" className="space-y-3">
            <CardHeader
              title="1. Qual atividade foi realizada?"
              subtitle="Toque em uma opção abaixo"
              className="mb-2"
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {primaryTipos.map((opt) => {
                const selected = tipo === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTipo(opt.value)}
                    className={`min-h-[68px] flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 px-2 py-3 text-center transition-all active:scale-[0.98] ${
                      selected
                        ? 'border-agro-700 bg-agro-700 text-white shadow-md'
                        : 'border-slate-300 bg-white text-slate-900 hover:border-agro-500 hover:bg-agro-50/50'
                    }`}
                  >
                    <span className={selected ? 'text-white' : 'text-agro-700'}>{opt.icon}</span>
                    <span className="text-xs sm:text-sm font-bold leading-tight">
                      {opt.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-medium text-slate-500">Outras:</span>
              {secondaryTipos.map((opt) => {
                const selected = tipo === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTipo(opt.value)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 min-h-[38px] text-xs font-semibold transition-colors ${
                      selected
                        ? 'border-agro-700 bg-agro-700 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.icon}
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>
          </Card>

          {/* 2. Localização, Data e Operador */}
          <Card padding="sm" className="space-y-3.5">
            <CardHeader
              title="2. Onde e quando?"
              subtitle={
                isAnimalTipo
                  ? 'Vincule à fazenda e ao lote animal'
                  : isMachineOnlyTipo
                    ? 'Vincule à fazenda e à máquina/equipamento'
                    : 'Selecione fazenda, talhão e safra/cultura'
              }
              className="mb-1"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <Select
                label="Fazenda *"
                value={fazendaId}
                onChange={(e) => {
                  setFazendaId(e.target.value);
                  setTalhaoId('');
                  setTalhaoSafraId('');
                  setLoteAnimalId('');
                  setAreaAplicadaHa('');
                }}
                required
                className="min-h-[46px] text-base sm:text-sm"
                options={[
                  { value: '', label: 'Selecione a fazenda…' },
                  ...fazendas.map((f) => ({ value: f.id, label: f.nome })),
                ]}
              />

              {isAnimalTipo ? (
                <Select
                  label="Lote Animal *"
                  value={loteAnimalId}
                  onChange={(e) => setLoteAnimalId(e.target.value)}
                  className="min-h-[46px] text-base sm:text-sm"
                  options={[
                    { value: '', label: 'Selecione o lote…' },
                    ...lotesDaFazenda.map((l) => ({
                      value: l.id,
                      label: `${l.nome} (${l.quantidade_cabecas} cab.)`,
                    })),
                  ]}
                />
              ) : !isMachineOnlyTipo ? (
                <>
                  <Select
                    label="Talhão"
                    value={talhaoId}
                    onChange={(e) => handleSelectTalhao(e.target.value)}
                    className="min-h-[46px] text-base sm:text-sm"
                    options={[
                      { value: '', label: 'Geral / Sem talhão específico' },
                      ...talhoesDaFazenda.map((t) => ({
                        value: t.id,
                        label: `${t.nome} (${formatNumber(t.area_ha, 1)} ha)`,
                      })),
                    ]}
                  />
                  <Select
                    label="Safra / Cultura"
                    value={talhaoSafraId}
                    onChange={(e) => {
                      setTalhaoSafraId(e.target.value);
                      const ts = talhaoSafrasMap.get(e.target.value);
                      if (ts?.area_plantada_ha) setAreaAplicadaHa(String(ts.area_plantada_ha));
                    }}
                    disabled={!talhaoId}
                    className="min-h-[46px] text-base sm:text-sm"
                    options={[
                      { value: '', label: talhaoId ? 'Selecione a safra/cultura…' : 'Escolha o talhão primeiro' },
                      ...talhaoSafrasDoTalhao.map((ts) => ({
                        value: ts.id,
                        label: `${culturasMap.get(ts.cultura_id)?.nome ?? 'Cultura'} — ${safrasMap.get(ts.safra_id)?.nome ?? 'Safra'}`,
                      })),
                    ]}
                  />
                </>
              ) : null}

              <Input
                label="Data *"
                type="date"
                value={dataAtividade}
                onChange={(e) => setDataAtividade(e.target.value)}
                required
                className="min-h-[46px] text-base sm:text-sm"
              />

              {!isAnimalTipo && !isMachineOnlyTipo && (
                <Input
                  label="Área aplicada (ha)"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="Ex.: 24.5"
                  value={areaAplicadaHa}
                  onChange={(e) => setAreaAplicadaHa(e.target.value)}
                  className="min-h-[46px] text-base sm:text-sm"
                  hint="Usada no cálculo automático da dose/ha"
                />
              )}

              <Input
                label="Operador / Responsável"
                placeholder="Ex.: João Silva"
                value={responsavel}
                onChange={(e) => setResponsavel(e.target.value)}
                className="min-h-[46px] text-base sm:text-sm"
              />

              <Select
                label="Status"
                value={status}
                onChange={(e) => setStatus(e.target.value as StatusAtividade)}
                className="min-h-[46px] text-base sm:text-sm"
                options={[
                  { value: 'realizada', label: 'Realizada (baixa estoque)' },
                  { value: 'planejada', label: 'Planejada (sem baixar estoque)' },
                ]}
              />

              <Input
                label="Título curto (opcional)"
                placeholder={`Ex.: ${tipoMeta.shortLabel} 1ª aplicação`}
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                className="min-h-[46px] text-base sm:text-sm sm:col-span-2"
              />
            </div>
          </Card>

          {/* 3. Máquina / Equipamento */}
          <Card padding="sm" className="space-y-3">
            <CardHeader
              title="3. Máquina / Equipamento (opcional)"
              subtitle="Calcula o custo estimado automaticamente pela hora/máquina"
              className="mb-1"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <Select
                label="Máquina / Trator"
                value={maquinaId}
                onChange={(e) => setMaquinaId(e.target.value)}
                className="min-h-[46px] text-base sm:text-sm"
                options={[
                  { value: '', label: 'Nenhuma máquina' },
                  ...maquinasDaFazenda.map((m) => ({
                    value: m.id,
                    label: `${m.nome} (${formatCurrencyBRL(m.custo_hora_estimado)}/h)`,
                  })),
                ]}
              />
              <Input
                label="Horas trabalhadas"
                type="number"
                min="0"
                step="0.1"
                inputMode="decimal"
                placeholder="Ex.: 3.5"
                value={horasMaquina}
                onChange={(e) => setHorasMaquina(e.target.value)}
                disabled={!maquinaId}
                className="min-h-[46px] text-base sm:text-sm"
              />
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 min-h-[46px] flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">Custo máquina</span>
                <span className="text-sm font-bold text-slate-900">
                  {formatCurrencyBRL(custoMaquinaEstimado)}
                </span>
              </div>
            </div>
          </Card>

          {/* 4. Insumos com baixa automática */}
          <Card padding="sm" className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  4. Insumos utilizados (opcional)
                </h3>
                <p className="text-xs text-slate-600">
                  Informe a dose/ha para calcular a quantidade total ou digite a quantidade direta.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={handleAddInsumo}
                icon={<Plus className="h-4 w-4" />}
                className="min-h-[44px] w-full sm:w-auto"
              >
                Adicionar Insumo
              </Button>
            </div>

            {insumoLinhas.length === 0 ? (
              <p className="text-xs text-slate-500 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-center">
                Nenhum insumo adicionado. Toque em <strong>“Adicionar Insumo”</strong> para registrar defensivos, adubos, sementes, medicamentos ou combustível.
              </p>
            ) : (
              <div className="space-y-3">
                {insumoLinhas.map((linha, idx) => {
                  const ins = insumosMap.get(linha.insumo_id);
                  const qtdTotal = computeLinhaQuantidade(linha);
                  const saldoApos = ins && status === 'realizada' ? ins.estoque_atual - qtdTotal : ins?.estoque_atual ?? 0;
                  const ficaraNegativo = ins && status === 'realizada' && qtdTotal > 0 && saldoApos < 0;

                  return (
                    <div
                      key={linha.key}
                      className={`rounded-xl border-2 p-3.5 space-y-3 ${
                        ficaraNegativo
                          ? 'border-amber-400 bg-amber-50/50'
                          : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-700">
                          Insumo #{idx + 1}
                        </span>
                        <div className="flex items-center gap-2">
                          <div className="inline-flex rounded-lg border border-slate-300 bg-white overflow-hidden">
                            <button
                              type="button"
                              onClick={() => updateLinha(linha.key, { modo: 'dose_ha' })}
                              className={`px-2.5 min-h-[34px] text-[11px] font-semibold ${
                                linha.modo === 'dose_ha'
                                  ? 'bg-agro-700 text-white'
                                  : 'text-slate-600'
                              }`}
                            >
                              Dose/ha
                            </button>
                            <button
                              type="button"
                              onClick={() => updateLinha(linha.key, { modo: 'direto' })}
                              className={`px-2.5 min-h-[34px] text-[11px] font-semibold ${
                                linha.modo === 'direto'
                                  ? 'bg-agro-700 text-white'
                                  : 'text-slate-600'
                              }`}
                            >
                              Qtd. Direta
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeLinha(linha.key)}
                            aria-label="Remover insumo"
                            className="inline-flex items-center justify-center rounded-lg p-2 min-h-[36px] min-w-[36px] text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                        <div className="sm:col-span-6">
                          <Select
                            label="Produto / Insumo *"
                            value={linha.insumo_id}
                            onChange={(e) => updateLinha(linha.key, { insumo_id: e.target.value })}
                            className="min-h-[46px] text-base sm:text-sm"
                            options={[
                              { value: '', label: 'Selecione o insumo…' },
                              ...ativosInsumos.map((i) => ({
                                value: i.id,
                                label: `${i.nome} — Saldo: ${formatNumber(i.estoque_atual, 1)} ${i.unidade}`,
                              })),
                            ]}
                          />
                        </div>

                        {linha.modo === 'dose_ha' ? (
                          <div className="sm:col-span-3">
                            <Input
                              label={`Dose/ha ${ins ? `(${ins.unidade}/ha)` : ''}`}
                              type="number"
                              min="0.0001"
                              step="any"
                              inputMode="decimal"
                              placeholder="Ex.: 2.5"
                              value={linha.dose_por_ha}
                              onChange={(e) => updateLinha(linha.key, { dose_por_ha: e.target.value })}
                              className="min-h-[46px] text-base sm:text-sm"
                            />
                          </div>
                        ) : (
                          <div className="sm:col-span-3">
                            <Input
                              label={`Quantidade total ${ins ? `(${ins.unidade})` : ''}`}
                              type="number"
                              min="0.0001"
                              step="any"
                              inputMode="decimal"
                              placeholder="Ex.: 10"
                              value={linha.quantidade_direta}
                              onChange={(e) =>
                                updateLinha(linha.key, { quantidade_direta: e.target.value })
                              }
                              className="min-h-[46px] text-base sm:text-sm"
                            />
                          </div>
                        )}

                        <div className="sm:col-span-3">
                          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 min-h-[46px] flex flex-col justify-center">
                            <span className="text-[10px] uppercase tracking-wide text-slate-500">
                              Total a baixar
                            </span>
                            <span className="text-sm font-bold text-slate-900">
                              {formatNumber(qtdTotal, 2)} {ins?.unidade ?? ''}
                            </span>
                          </div>
                        </div>
                      </div>

                      {linha.modo === 'dose_ha' && parsedAreaHa <= 0 && (
                        <p className="text-xs font-medium text-amber-800">
                          Informe a “Área aplicada (ha)” no passo 2 para calcular a quantidade total ou altere para “Qtd. Direta”.
                        </p>
                      )}

                      {ins && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                          <span className="text-slate-700">
                            Saldo atual:{' '}
                            <strong className={ins.estoque_atual <= 0 ? 'text-red-700' : 'text-slate-900'}>
                              {formatNumber(ins.estoque_atual, 2)} {ins.unidade}
                            </strong>
                          </span>
                          {ins.principio_ativo && (
                            <Badge variant="red">PA: {ins.principio_ativo}</Badge>
                          )}
                          {ins.carencia_dias > 0 && (
                            <Badge variant="amber">Carência: {ins.carencia_dias} dia(s)</Badge>
                          )}
                          {qtdTotal > 0 && (
                            <span className="text-slate-600">
                              Custo est.:{' '}
                              <strong className="text-slate-900">
                                {formatCurrencyBRL(qtdTotal * ins.custo_medio)}
                              </strong>
                            </span>
                          )}
                        </div>
                      )}

                      {ficaraNegativo && ins && (
                        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-100/90 px-3 py-2 text-xs font-medium text-amber-950">
                          <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                          <span>
                            Atenção: o saldo de <strong>{ins.nome}</strong> ficará negativo (
                            <strong>
                              {formatNumber(saldoApos, 2)} {ins.unidade}
                            </strong>
                            ). Você pode salvar mesmo assim e dar entrada na NF depois.
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* 5. Condições e Observações */}
          <Card padding="sm" className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {tipo === 'pulverizacao_defensivo' && (
                <Input
                  label="Clima / Condições de aplicação"
                  placeholder="Ex.: Sem vento, 24°C, umidade 65%"
                  value={clima}
                  onChange={(e) => setClima(e.target.value)}
                  className="min-h-[46px] text-base sm:text-sm"
                />
              )}
              <div className={tipo === 'pulverizacao_defensivo' ? '' : 'sm:col-span-2'}>
                <Textarea
                  label="Observações de campo"
                  placeholder="Anotações sobre pragas encontradas, regulagem da barra, condição do solo ou dos animais…"
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  rows={2}
                  className="text-base sm:text-sm"
                />
              </div>
            </div>
          </Card>

          {formError && (
            <div className="flex items-start gap-2 rounded-xl border-2 border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-red-600" />
              <span>{formError}</span>
            </div>
          )}

          {/* Barra fixa/destacada de resumo e envio */}
          <div className="sticky bottom-3 z-20 rounded-2xl border-2 border-agro-700 bg-white/95 backdrop-blur p-3.5 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs sm:text-sm">
              <div>
                <span className="text-slate-500 block text-[11px]">Custo insumos est.</span>
                <span className="font-bold text-slate-900">
                  {formatCurrencyBRL(totalCustoInsumosEstimado)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">Custo máquina est.</span>
                <span className="font-bold text-slate-900">
                  {formatCurrencyBRL(custoMaquinaEstimado)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">Total estimado</span>
                <span className="font-extrabold text-agro-800 text-base">
                  {formatCurrencyBRL(totalCustoInsumosEstimado + custoMaquinaEstimado)}
                </span>
              </div>
            </div>
            <Button
              type="submit"
              loading={saving}
              size="lg"
              icon={isOnline ? <CheckCircle2 className="h-5 w-5" /> : <CloudOff className="h-5 w-5" />}
              className="w-full sm:w-auto min-h-[50px] text-base font-bold px-6"
            >
              {isOnline || isDemoMode ? 'Salvar Apontamento' : 'Salvar Offline'}
            </Button>
          </div>
        </form>
      )}

      {/* MODO: HISTÓRICO */}
      {viewMode === 'historico' && (
        <div className="space-y-4">
          <Card padding="sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <Select
                label="Tipo de atividade"
                value={histTipo}
                onChange={(e) => setHistTipo(e.target.value)}
                className="min-h-[44px]"
                options={[
                  { value: 'all', label: 'Todos os tipos' },
                  ...TIPO_ATIVIDADE_LIST.map((t) => ({ value: t.value, label: t.label })),
                ]}
              />
              <Select
                label="Talhão ou Lote Animal"
                value={histLocal}
                onChange={(e) => setHistLocal(e.target.value)}
                className="min-h-[44px]"
                options={localFilterOptions}
              />
              <Input
                label="Data inicial"
                type="date"
                value={histDataInicio}
                onChange={(e) => setHistDataInicio(e.target.value)}
                className="min-h-[44px]"
              />
              <Input
                label="Data final"
                type="date"
                value={histDataFim}
                onChange={(e) => setHistDataFim(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
          </Card>

          {filteredAtividades.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="h-6 w-6" />}
              title="Nenhum apontamento encontrado"
              description="Ajuste os filtros ou registre um novo apontamento de campo."
              action={
                <Button onClick={() => setViewMode('novo')} icon={<Plus className="h-4 w-4" />}>
                  Novo Apontamento
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              {filteredAtividades.map((atv) => {
                const meta = TIPO_MAP.get(atv.tipo) ?? TIPO_ATIVIDADE_LIST[7];
                const st = STATUS_META[atv.status];
                const faz = fazendasMap.get(atv.fazenda_id);
                const tal = atv.talhao_id ? talhoesMap.get(atv.talhao_id) : null;
                const ts = atv.talhao_safra_id ? talhaoSafrasMap.get(atv.talhao_safra_id) : null;
                const cul = ts ? culturasMap.get(ts.cultura_id) : null;
                const lote = atv.lote_animal_id ? lotesMap.get(atv.lote_animal_id) : null;
                const maq = atv.maquina_id ? maquinasMap.get(atv.maquina_id) : null;
                const itens = atividadeInsumosByAtv.get(atv.id) ?? [];
                const custoInsumos = itens.reduce((acc, i) => acc + i.custo_total, 0);
                const custoTotal = custoInsumos + (atv.custo_maquina_estimado || 0);

                const isDefensivo = atv.tipo === 'pulverizacao_defensivo';
                const isAdubo = atv.tipo === 'adubacao';

                return (
                  <Card
                    key={atv.id}
                    padding="sm"
                    className={`space-y-3 border-l-4 ${
                      isDefensivo
                        ? 'border-l-red-500'
                        : isAdubo
                          ? 'border-l-sky-500'
                          : meta.isAnimal
                            ? 'border-l-purple-500'
                            : 'border-l-agro-600'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={meta.badgeVariant}>{meta.shortLabel}</Badge>
                          <Badge variant={st.variant} dot>
                            {st.label}
                          </Badge>
                          {atv.sync_status === 'pending' && <Badge variant="amber">Offline</Badge>}
                        </div>
                        <h3 className="text-base font-bold text-slate-900">{atv.titulo}</h3>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                            <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                            {formatDateBR(atv.data_atividade)}
                          </span>
                          {faz && <span>{faz.nome}</span>}
                          {tal && (
                            <span className="font-medium text-agro-800">
                              {tal.nome}
                              {cul ? ` (${cul.nome})` : ''}
                            </span>
                          )}
                          {lote && (
                            <span className="font-medium text-purple-800">Lote: {lote.nome}</span>
                          )}
                          {atv.area_trabalhada_ha && atv.area_trabalhada_ha > 0 && (
                            <span>{formatNumber(atv.area_trabalhada_ha, 2)} ha</span>
                          )}
                          {atv.responsavel && <span>Resp.: {atv.responsavel}</span>}
                        </div>
                      </div>
                      <div className="flex sm:flex-col items-center sm:items-end justify-between border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100 shrink-0">
                        <span className="text-[11px] text-slate-500">Custo total est.</span>
                        <span className="text-base font-bold text-slate-900">
                          {formatCurrencyBRL(custoTotal)}
                        </span>
                      </div>
                    </div>

                    {/* Insumos utilizados com destaque para defensivos (PA/Carência) */}
                    {itens.length > 0 && (
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Insumos aplicados ({itens.length})
                        </p>
                        <div className="divide-y divide-slate-200/70">
                          {itens.map((ai) => {
                            const ins = insumosMap.get(ai.insumo_id);
                            return (
                              <div
                                key={ai.id}
                                className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                  <span className="font-semibold text-slate-900">
                                    {ins?.nome ?? 'Insumo'}
                                  </span>
                                  {ins?.principio_ativo && (
                                    <Badge variant="red">PA: {ins.principio_ativo}</Badge>
                                  )}
                                  {ins && ins.carencia_dias > 0 && (
                                    <Badge variant="amber">
                                      Carência: {ins.carencia_dias}d
                                    </Badge>
                                  )}
                                </div>
                                <div className="text-right text-slate-700 whitespace-nowrap">
                                  <span className="font-semibold">
                                    {formatNumber(ai.quantidade, 2)} {ai.unidade}
                                  </span>
                                  {ai.dose_por_ha ? (
                                    <span className="text-slate-500">
                                      {' '}
                                      ({formatNumber(ai.dose_por_ha, 2)}/ha)
                                    </span>
                                  ) : null}
                                  <span className="text-slate-500 ml-2">
                                    {formatCurrencyBRL(ai.custo_total)}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Máquina, clima e observações */}
                    {(maq || atv.clima || atv.observacoes) && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                        {maq && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            {maq.nome}: {formatNumber(atv.horas_maquina, 1)}h (
                            {formatCurrencyBRL(atv.custo_maquina_estimado)})
                          </span>
                        )}
                        {atv.clima && !(atv.observacoes ?? '').includes(`Clima: ${atv.clima}`) && (
                          <span>Clima: {atv.clima}</span>
                        )}
                        {atv.observacoes && (
                          <p className="w-full text-slate-700 bg-slate-50 rounded-lg px-2.5 py-1.5 mt-1 border border-slate-100">
                            {atv.observacoes}
                          </p>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default ApontamentosPage;
