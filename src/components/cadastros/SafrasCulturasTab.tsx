import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  Link2,
  Pencil,
  Sprout,
  Trash2,
} from 'lucide-react';
import { useErp } from '../../contexts/ErpContext';
import { formatDateBR, formatNumber, todayLocalISO } from '../../lib/format';
import type {
  CategoriaCultura,
  Cultura,
  Safra,
  StatusTalhaoSafra,
  TalhaoSafra,
  UnidadeProducaoCultura,
} from '../../types/erp';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from '../ui';
import {
  CATEGORIA_CULTURA_LABELS,
  CATEGORIA_CULTURA_OPTIONS,
  STATUS_TALHAO_SAFRA_BADGE,
  STATUS_TALHAO_SAFRA_LABELS,
  STATUS_TALHAO_SAFRA_OPTIONS,
  UNIDADE_PRODUCAO_CULTURA_LABELS,
  UNIDADE_PRODUCAO_CULTURA_OPTIONS,
  UNIDADE_PRODUCAO_CULTURA_SHORT,
} from './labels';
import {
  ConfirmDeleteModal,
  filterSelectClass,
  formatNumericInput,
  normalizeText,
  parseLocaleNumber,
  SearchToolbar,
  tableCellClass,
  tableHeadClass,
  ToggleField,
} from './shared';

interface SafraFormState {
  id?: string;
  nome: string;
  data_inicio: string;
  data_fim: string;
  ativa: boolean;
}

interface CulturaFormState {
  id?: string;
  nome: string;
  categoria: CategoriaCultura;
  unidade_producao: UnidadeProducaoCultura;
  peso_saca_kg: string;
}

interface TalhaoSafraFormState {
  id?: string;
  talhao_id: string;
  safra_id: string;
  cultura_id: string;
  area_plantada_ha: string;
  data_plantio: string;
  data_colheita_prevista: string;
  data_colheita_real: string;
  producao_estimada: string;
  producao_realizada: string;
  unidade_producao: UnidadeProducaoCultura;
  status: StatusTalhaoSafra;
}

export function SafrasCulturasTab() {
  const {
    fazendas,
    talhoes,
    safras,
    culturas,
    talhaoSafras,
    saveSafra,
    deleteSafra,
    saveCultura,
    deleteCultura,
    saveTalhaoSafra,
    deleteTalhaoSafra,
    addToast,
  } = useErp();

  const [view, setView] = useState<'all' | 'vinculos' | 'safras' | 'culturas'>('all');
  const [search, setSearch] = useState('');
  const [safraFilter, setSafraFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Safra modal
  const [safraModalOpen, setSafraModalOpen] = useState(false);
  const [safraForm, setSafraForm] = useState<SafraFormState>({
    nome: '',
    data_inicio: todayLocalISO(),
    data_fim: '',
    ativa: true,
  });
  const [safraErrors, setSafraErrors] = useState<Partial<Record<keyof SafraFormState, string>>>({});
  const [savingSafra, setSavingSafra] = useState(false);
  const [deleteSafraTarget, setDeleteSafraTarget] = useState<Safra | null>(null);
  const [deletingSafra, setDeletingSafra] = useState(false);

  // Cultura modal
  const [culModalOpen, setCulModalOpen] = useState(false);
  const [culForm, setCulForm] = useState<CulturaFormState>({
    nome: '',
    categoria: 'graos',
    unidade_producao: 'saca',
    peso_saca_kg: '60',
  });
  const [culErrors, setCulErrors] = useState<Partial<Record<keyof CulturaFormState, string>>>({});
  const [savingCul, setSavingCul] = useState(false);
  const [deleteCulTarget, setDeleteCulTarget] = useState<Cultura | null>(null);
  const [deletingCul, setDeletingCul] = useState(false);

  // TalhaoSafra modal
  const [tsModalOpen, setTsModalOpen] = useState(false);
  const [tsForm, setTsForm] = useState<TalhaoSafraFormState>({
    talhao_id: '',
    safra_id: '',
    cultura_id: '',
    area_plantada_ha: '',
    data_plantio: '',
    data_colheita_prevista: '',
    data_colheita_real: '',
    producao_estimada: '0',
    producao_realizada: '0',
    unidade_producao: 'saca',
    status: 'planejada',
  });
  const [tsErrors, setTsErrors] = useState<Partial<Record<keyof TalhaoSafraFormState, string>>>({});
  const [savingTs, setSavingTs] = useState(false);
  const [deleteTsTarget, setDeleteTsTarget] = useState<{ item: TalhaoSafra; label: string } | null>(
    null,
  );
  const [deletingTs, setDeletingTs] = useState(false);

  const fazMap = useMemo(() => new Map(fazendas.map((f) => [f.id, f])), [fazendas]);
  const talMap = useMemo(() => new Map(talhoes.map((t) => [t.id, t])), [talhoes]);
  const safMap = useMemo(() => new Map(safras.map((s) => [s.id, s])), [safras]);
  const culMap = useMemo(() => new Map(culturas.map((c) => [c.id, c])), [culturas]);

  const filteredSafras = useMemo(() => {
    const q = normalizeText(search);
    if (!q) return safras;
    return safras.filter((s) => normalizeText(s.nome).includes(q));
  }, [safras, search]);

  const filteredCulturas = useMemo(() => {
    const q = normalizeText(search);
    if (!q) return culturas;
    return culturas.filter((c) =>
      [c.nome, CATEGORIA_CULTURA_LABELS[c.categoria]].some((v) => normalizeText(v).includes(q)),
    );
  }, [culturas, search]);

  const filteredVinculos = useMemo(() => {
    const q = normalizeText(search);
    return talhaoSafras.filter((ts) => {
      if (safraFilter !== 'all' && ts.safra_id !== safraFilter) return false;
      if (statusFilter !== 'all' && ts.status !== statusFilter) return false;
      if (!q) return true;
      const tal = talMap.get(ts.talhao_id);
      const saf = safMap.get(ts.safra_id);
      const cul = culMap.get(ts.cultura_id);
      const faz = tal ? fazMap.get(tal.fazenda_id) : undefined;
      return [tal?.nome, saf?.nome, cul?.nome, faz?.nome].some((v) => normalizeText(v).includes(q));
    });
  }, [talhaoSafras, safraFilter, statusFilter, search, talMap, safMap, culMap, fazMap]);

  const selectedTalhaoForTs = talMap.get(tsForm.talhao_id);
  const parsedAreaPlantada = parseLocaleNumber(tsForm.area_plantada_ha);
  const areaExcedeTalhao =
    selectedTalhaoForTs &&
    parsedAreaPlantada !== null &&
    !Number.isNaN(parsedAreaPlantada) &&
    parsedAreaPlantada > selectedTalhaoForTs.area_ha;

  // SAFRA HANDLERS
  const openCreateSafra = () => {
    setSafraForm({
      nome: '',
      data_inicio: todayLocalISO(),
      data_fim: '',
      ativa: true,
    });
    setSafraErrors({});
    setSafraModalOpen(true);
  };

  const openEditSafra = (s: Safra) => {
    setSafraForm({
      id: s.id,
      nome: s.nome,
      data_inicio: s.data_inicio ? s.data_inicio.slice(0, 10) : '',
      data_fim: s.data_fim ? s.data_fim.slice(0, 10) : '',
      ativa: s.ativa,
    });
    setSafraErrors({});
    setSafraModalOpen(true);
  };

  const handleSaveSafra = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Partial<Record<keyof SafraFormState, string>> = {};
    if (!safraForm.nome.trim()) errs.nome = 'Informe o nome da safra.';
    if (!safraForm.data_inicio) errs.data_inicio = 'Informe a data de início.';
    if (safraForm.data_fim && safraForm.data_inicio && safraForm.data_fim < safraForm.data_inicio) {
      errs.data_fim = 'A data final não pode ser anterior ao início.';
    }
    setSafraErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSavingSafra(true);
    try {
      await saveSafra({
        id: safraForm.id,
        nome: safraForm.nome.trim(),
        data_inicio: safraForm.data_inicio,
        data_fim: (safraForm.data_fim || null) as unknown as string,
        ativa: safraForm.ativa,
      });
      addToast({
        type: 'success',
        title: safraForm.id ? 'Safra atualizada' : 'Safra cadastrada',
        description: safraForm.nome.trim(),
      });
      setSafraModalOpen(false);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar safra',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setSavingSafra(false);
    }
  };

  const handleDeleteSafra = async () => {
    if (!deleteSafraTarget) return;
    setDeletingSafra(true);
    try {
      await deleteSafra(deleteSafraTarget.id);
      addToast({ type: 'success', title: 'Safra excluída', description: deleteSafraTarget.nome });
      setDeleteSafraTarget(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Não foi possível excluir a safra',
        description:
          err instanceof Error
            ? err.message
            : 'Remova primeiro os vínculos Talhão × Safra desta safra.',
      });
    } finally {
      setDeletingSafra(false);
    }
  };

  // CULTURA HANDLERS
  const openCreateCultura = () => {
    setCulForm({
      nome: '',
      categoria: 'graos',
      unidade_producao: 'saca',
      peso_saca_kg: '60',
    });
    setCulErrors({});
    setCulModalOpen(true);
  };

  const openEditCultura = (c: Cultura) => {
    setCulForm({
      id: c.id,
      nome: c.nome,
      categoria: c.categoria,
      unidade_producao: c.unidade_producao,
      peso_saca_kg: formatNumericInput(c.peso_saca_kg),
    });
    setCulErrors({});
    setCulModalOpen(true);
  };

  const handleSaveCultura = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Partial<Record<keyof CulturaFormState, string>> = {};
    if (!culForm.nome.trim()) errs.nome = 'Informe o nome da cultura.';
    const peso = parseLocaleNumber(culForm.peso_saca_kg);
    if (peso === null || Number.isNaN(peso) || peso <= 0) {
      errs.peso_saca_kg = 'Informe um peso maior que zero (kg).';
    }
    setCulErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSavingCul(true);
    try {
      await saveCultura({
        id: culForm.id,
        nome: culForm.nome.trim(),
        categoria: culForm.categoria,
        unidade_producao: culForm.unidade_producao,
        peso_saca_kg: peso ?? 60,
      });
      addToast({
        type: 'success',
        title: culForm.id ? 'Cultura atualizada' : 'Cultura cadastrada',
        description: culForm.nome.trim(),
      });
      setCulModalOpen(false);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar cultura',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setSavingCul(false);
    }
  };

  const handleDeleteCultura = async () => {
    if (!deleteCulTarget) return;
    setDeletingCul(true);
    try {
      await deleteCultura(deleteCulTarget.id);
      addToast({ type: 'success', title: 'Cultura excluída', description: deleteCulTarget.nome });
      setDeleteCulTarget(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Não foi possível excluir a cultura',
        description:
          err instanceof Error
            ? err.message
            : 'Remova primeiro os vínculos Talhão × Safra desta cultura.',
      });
    } finally {
      setDeletingCul(false);
    }
  };

  // TALHÃO × SAFRA × CULTURA HANDLERS
  const openCreateTs = () => {
    if (talhoes.length === 0 || safras.length === 0 || culturas.length === 0) {
      addToast({
        type: 'warning',
        title: 'Pré-requisitos pendentes',
        description: 'Cadastre pelo menos um talhão, uma safra e uma cultura antes de vincular.',
      });
      return;
    }
    const defaultTalhao = talhoes[0];
    const defaultSafra = safras.find((s) => s.ativa) ?? safras[0];
    const defaultCultura = culturas[0];
    setTsForm({
      talhao_id: defaultTalhao.id,
      safra_id: defaultSafra.id,
      cultura_id: defaultCultura.id,
      area_plantada_ha: formatNumericInput(defaultTalhao.area_ha),
      data_plantio: todayLocalISO(),
      data_colheita_prevista: '',
      data_colheita_real: '',
      producao_estimada: '0',
      producao_realizada: '0',
      unidade_producao: defaultCultura.unidade_producao,
      status: 'planejada',
    });
    setTsErrors({});
    setTsModalOpen(true);
  };

  const openEditTs = (ts: TalhaoSafra) => {
    setTsForm({
      id: ts.id,
      talhao_id: ts.talhao_id,
      safra_id: ts.safra_id,
      cultura_id: ts.cultura_id,
      area_plantada_ha: formatNumericInput(ts.area_plantada_ha),
      data_plantio: ts.data_plantio ? ts.data_plantio.slice(0, 10) : '',
      data_colheita_prevista: ts.data_colheita_prevista ? ts.data_colheita_prevista.slice(0, 10) : '',
      data_colheita_real: ts.data_colheita_real ? ts.data_colheita_real.slice(0, 10) : '',
      producao_estimada: formatNumericInput(ts.producao_estimada),
      producao_realizada: formatNumericInput(ts.producao_realizada),
      unidade_producao: ts.unidade_producao,
      status: ts.status,
    });
    setTsErrors({});
    setTsModalOpen(true);
  };

  const handleSaveTs = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Partial<Record<keyof TalhaoSafraFormState, string>> = {};
    if (!tsForm.talhao_id) errs.talhao_id = 'Selecione o talhão.';
    if (!tsForm.safra_id) errs.safra_id = 'Selecione a safra.';
    if (!tsForm.cultura_id) errs.cultura_id = 'Selecione a cultura.';

    const area = parseLocaleNumber(tsForm.area_plantada_ha);
    if (area === null || Number.isNaN(area) || area <= 0) {
      errs.area_plantada_ha = 'Informe uma área plantada maior que zero.';
    }

    const est = parseLocaleNumber(tsForm.producao_estimada);
    if (est === null || Number.isNaN(est) || est < 0) {
      errs.producao_estimada = 'Informe um valor >= 0.';
    }

    const real = parseLocaleNumber(tsForm.producao_realizada);
    if (real === null || Number.isNaN(real) || real < 0) {
      errs.producao_realizada = 'Informe um valor >= 0.';
    }

    // Verifica duplicidade (talhao_id, safra_id, cultura_id)
    const duplicate = talhaoSafras.some(
      (item) =>
        item.id !== tsForm.id &&
        item.talhao_id === tsForm.talhao_id &&
        item.safra_id === tsForm.safra_id &&
        item.cultura_id === tsForm.cultura_id,
    );
    if (duplicate) {
      errs.cultura_id = 'Já existe um vínculo com este talhão, safra e cultura.';
    }

    setTsErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSavingTs(true);
    try {
      await saveTalhaoSafra({
        id: tsForm.id,
        talhao_id: tsForm.talhao_id,
        safra_id: tsForm.safra_id,
        cultura_id: tsForm.cultura_id,
        area_plantada_ha: area ?? 0,
        data_plantio: tsForm.data_plantio || null,
        data_colheita_prevista: tsForm.data_colheita_prevista || null,
        data_colheita_real: tsForm.data_colheita_real || null,
        producao_estimada: est ?? 0,
        producao_realizada: real ?? 0,
        unidade_producao: tsForm.unidade_producao,
        status: tsForm.status,
      });
      addToast({
        type: 'success',
        title: tsForm.id ? 'Vínculo atualizado' : 'Vínculo criado',
        description: `${talMap.get(tsForm.talhao_id)?.nome ?? 'Talhão'} • ${culMap.get(tsForm.cultura_id)?.nome ?? 'Cultura'}`,
      });
      setTsModalOpen(false);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar vínculo',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setSavingTs(false);
    }
  };

  const handleDeleteTs = async () => {
    if (!deleteTsTarget) return;
    setDeletingTs(true);
    try {
      await deleteTalhaoSafra(deleteTsTarget.item.id);
      addToast({ type: 'success', title: 'Vínculo excluído', description: deleteTsTarget.label });
      setDeleteTsTarget(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Não foi possível excluir o vínculo',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setDeletingTs(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 overflow-x-auto max-w-full">
          {(
            [
              { id: 'all', label: 'Tudo' },
              { id: 'vinculos', label: `Talhão × Safra (${talhaoSafras.length})` },
              { id: 'safras', label: `Safras (${safras.length})` },
              { id: 'culturas', label: `Culturas (${culturas.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors ${
                view === item.id
                  ? 'bg-white text-agro-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <SearchToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Buscar por safra, cultura, talhão ou fazenda..."
        filters={
          view === 'all' || view === 'vinculos' ? (
            <>
              <select
                value={safraFilter}
                onChange={(e) => setSafraFilter(e.target.value)}
                aria-label="Filtrar safra"
                className={filterSelectClass}
              >
                <option value="all">Todas safras</option>
                {safras.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filtrar status do plantio"
                className={filterSelectClass}
              >
                <option value="all">Todos os status</option>
                {STATUS_TALHAO_SAFRA_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </>
          ) : undefined
        }
      />

      {/* SEÇÃO: TALHÃO × SAFRA × CULTURA */}
      {(view === 'all' || view === 'vinculos') && (
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Link2 className="h-4 w-4 text-agro-700" />
              <h2 className="text-base font-semibold text-slate-900">
                Vínculos Talhão × Safra × Cultura
              </h2>
            </div>
            <Button variant="primary" size="sm" onClick={openCreateTs}>
              + Novo Vínculo
            </Button>
          </div>

          {filteredVinculos.length === 0 ? (
            <EmptyState
              icon={<Link2 className="h-6 w-6" />}
              title="Nenhum vínculo cadastrado"
              description="Associe cada talhão a uma safra e cultura para acompanhar área plantada, datas e produção."
              action={<Button onClick={openCreateTs}>Criar Vínculo</Button>}
            />
          ) : (
            <>
              {/* Cards mobile */}
              <div className="space-y-3 md:hidden">
                {filteredVinculos.map((ts) => {
                  const tal = talMap.get(ts.talhao_id);
                  const saf = safMap.get(ts.safra_id);
                  const cul = culMap.get(ts.cultura_id);
                  const unShort = UNIDADE_PRODUCAO_CULTURA_SHORT[ts.unidade_producao];
                  return (
                    <Card key={ts.id} padding="sm">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-slate-900">
                            {tal?.nome ?? 'Talhão'}
                          </h3>
                          <p className="text-xs text-slate-500">
                            {cul?.nome ?? 'Cultura'} • {saf?.nome ?? 'Safra'}
                          </p>
                        </div>
                        <Badge variant={STATUS_TALHAO_SAFRA_BADGE[ts.status]} dot>
                          {STATUS_TALHAO_SAFRA_LABELS[ts.status]}
                        </Badge>
                      </div>

                      <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center">
                        <div>
                          <span className="block text-[10px] uppercase text-slate-500">Área</span>
                          <span className="text-xs font-semibold text-slate-900">
                            {formatNumber(ts.area_plantada_ha, 2)} ha
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase text-slate-500">Estimada</span>
                          <span className="text-xs font-semibold text-slate-700">
                            {formatNumber(ts.producao_estimada, 1)} {unShort}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase text-slate-500">Realizada</span>
                          <span className="text-xs font-semibold text-agro-700">
                            {formatNumber(ts.producao_realizada, 1)} {unShort}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span>Plantio: {formatDateBR(ts.data_plantio)}</span>
                        <span>Prev.: {formatDateBR(ts.data_colheita_prevista)}</span>
                        {ts.data_colheita_real && (
                          <span>Colhida: {formatDateBR(ts.data_colheita_real)}</span>
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                        <Button
                          variant="outline"
                          size="sm"
                          icon={<Pencil className="h-3.5 w-3.5" />}
                          onClick={() => openEditTs(ts)}
                        >
                          Editar
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          icon={<Trash2 className="h-3.5 w-3.5" />}
                          onClick={() =>
                            setDeleteTsTarget({
                              item: ts,
                              label: `${tal?.nome ?? 'Talhão'} — ${cul?.nome ?? 'Cultura'} (${saf?.nome ?? 'Safra'})`,
                            })
                          }
                        >
                          Excluir
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>

              {/* Tabela desktop */}
              <Card padding="none" className="hidden md:block overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className={tableHeadClass}>Talhão / Fazenda</th>
                        <th className={tableHeadClass}>Safra / Cultura</th>
                        <th className={`${tableHeadClass} text-right`}>Área</th>
                        <th className={tableHeadClass}>Plantio / Colheita</th>
                        <th className={`${tableHeadClass} text-right`}>Produção (Est. / Real.)</th>
                        <th className={tableHeadClass}>Status</th>
                        <th className={`${tableHeadClass} text-right`}>Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {filteredVinculos.map((ts) => {
                        const tal = talMap.get(ts.talhao_id);
                        const faz = tal ? fazMap.get(tal.fazenda_id) : undefined;
                        const saf = safMap.get(ts.safra_id);
                        const cul = culMap.get(ts.cultura_id);
                        const unShort = UNIDADE_PRODUCAO_CULTURA_SHORT[ts.unidade_producao];
                        return (
                          <tr key={ts.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className={tableCellClass}>
                              <div className="font-medium text-slate-900">{tal?.nome ?? '—'}</div>
                              <div className="text-xs text-slate-500">{faz?.nome ?? '—'}</div>
                            </td>
                            <td className={tableCellClass}>
                              <div className="font-medium text-agro-800">{cul?.nome ?? '—'}</div>
                              <div className="text-xs text-slate-500">{saf?.nome ?? '—'}</div>
                            </td>
                            <td className={`${tableCellClass} text-right font-semibold whitespace-nowrap`}>
                              {formatNumber(ts.area_plantada_ha, 2)} ha
                            </td>
                            <td className={tableCellClass}>
                              <div className="text-xs text-slate-700">
                                Plantio: {formatDateBR(ts.data_plantio)}
                              </div>
                              <div className="text-xs text-slate-500">
                                {ts.data_colheita_real
                                  ? `Colhida: ${formatDateBR(ts.data_colheita_real)}`
                                  : `Prev.: ${formatDateBR(ts.data_colheita_prevista)}`}
                              </div>
                            </td>
                            <td className={`${tableCellClass} text-right whitespace-nowrap`}>
                              <div className="text-xs text-slate-600">
                                Est.: {formatNumber(ts.producao_estimada, 1)} {unShort}
                              </div>
                              <div className="text-xs font-semibold text-agro-700">
                                Real: {formatNumber(ts.producao_realizada, 1)} {unShort}
                              </div>
                            </td>
                            <td className={tableCellClass}>
                              <Badge variant={STATUS_TALHAO_SAFRA_BADGE[ts.status]} dot>
                                {STATUS_TALHAO_SAFRA_LABELS[ts.status]}
                              </Badge>
                            </td>
                            <td className={`${tableCellClass} text-right whitespace-nowrap`}>
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  icon={<Pencil className="h-3.5 w-3.5" />}
                                  onClick={() => openEditTs(ts)}
                                  aria-label="Editar vínculo"
                                />
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                                  icon={<Trash2 className="h-3.5 w-3.5" />}
                                  onClick={() =>
                                    setDeleteTsTarget({
                                      item: ts,
                                      label: `${tal?.nome ?? 'Talhão'} — ${cul?.nome ?? 'Cultura'} (${saf?.nome ?? 'Safra'})`,
                                    })
                                  }
                                  aria-label="Excluir vínculo"
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </section>
      )}

      {/* SEÇÃO: SAFRAS */}
      {(view === 'all' || view === 'safras') && (
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarRange className="h-4 w-4 text-agro-700" />
              <h2 className="text-base font-semibold text-slate-900">Safras</h2>
            </div>
            <Button variant="outline" size="sm" onClick={openCreateSafra}>
              + Nova Safra
            </Button>
          </div>

          {filteredSafras.length === 0 ? (
            <EmptyState
              icon={<CalendarRange className="h-6 w-6" />}
              title="Nenhuma safra cadastrada"
              description="Defina os ciclos de safra (ex.: Safra 2025/2026) para agrupar plantios e custos."
              action={<Button onClick={openCreateSafra}>Cadastrar Safra</Button>}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredSafras.map((s) => {
                const countTs = talhaoSafras.filter((ts) => ts.safra_id === s.id).length;
                return (
                  <Card key={s.id} padding="sm">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">{s.nome}</h3>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatDateBR(s.data_inicio)}{' '}
                          {s.data_fim ? `até ${formatDateBR(s.data_fim)}` : '• Em aberto'}
                        </p>
                      </div>
                      <Badge variant={s.ativa ? 'green' : 'slate'} dot>
                        {s.ativa ? 'Ativa' : 'Encerrada'}
                      </Badge>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2">
                      <span className="text-xs text-slate-500">{countTs} vínculo(s)</span>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<Pencil className="h-3.5 w-3.5" />}
                          onClick={() => openEditSafra(s)}
                          aria-label={`Editar ${s.nome}`}
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          icon={<Trash2 className="h-3.5 w-3.5" />}
                          onClick={() => setDeleteSafraTarget(s)}
                          aria-label={`Excluir ${s.nome}`}
                        />
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SEÇÃO: CULTURAS */}
      {(view === 'all' || view === 'culturas') && (
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sprout className="h-4 w-4 text-agro-700" />
              <h2 className="text-base font-semibold text-slate-900">Culturas</h2>
            </div>
            <Button variant="outline" size="sm" onClick={openCreateCultura}>
              + Nova Cultura
            </Button>
          </div>

          {filteredCulturas.length === 0 ? (
            <EmptyState
              icon={<Sprout className="h-6 w-6" />}
              title="Nenhuma cultura cadastrada"
              description="Cadastre culturas como soja, milho, café, hortifruti ou pastagem."
              action={<Button onClick={openCreateCultura}>Cadastrar Cultura</Button>}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {filteredCulturas.map((c) => {
                const countTs = talhaoSafras.filter((ts) => ts.cultura_id === c.id).length;
                return (
                  <Card key={c.id} padding="sm">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">{c.nome}</h3>
                        <p className="mt-1 text-xs text-slate-500">
                          {CATEGORIA_CULTURA_LABELS[c.categoria]} •{' '}
                          {UNIDADE_PRODUCAO_CULTURA_LABELS[c.unidade_producao]}
                        </p>
                        {c.unidade_producao === 'saca' && (
                          <p className="text-[11px] text-slate-400">
                            Peso saca: {formatNumber(c.peso_saca_kg, 0)} kg
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2">
                      <span className="text-xs text-slate-500">{countTs} vínculo(s)</span>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<Pencil className="h-3.5 w-3.5" />}
                          onClick={() => openEditCultura(c)}
                          aria-label={`Editar ${c.nome}`}
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          icon={<Trash2 className="h-3.5 w-3.5" />}
                          onClick={() => setDeleteCulTarget(c)}
                          aria-label={`Excluir ${c.nome}`}
                        />
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* MODAL SAFRA */}
      <Modal
        open={safraModalOpen}
        onClose={() => setSafraModalOpen(false)}
        title={safraForm.id ? 'Editar Safra' : 'Nova Safra'}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setSafraModalOpen(false)} disabled={savingSafra}>
              Cancelar
            </Button>
            <Button type="submit" form="safra-form" loading={savingSafra}>
              {safraForm.id ? 'Salvar alterações' : 'Cadastrar safra'}
            </Button>
          </>
        }
      >
        <form id="safra-form" onSubmit={(e) => void handleSaveSafra(e)} className="space-y-4">
          <Input
            label="Nome da safra *"
            value={safraForm.nome}
            onChange={(e) => setSafraForm({ ...safraForm, nome: e.target.value })}
            error={safraErrors.nome}
            placeholder="Ex.: Safra 2025/2026"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Data de início *"
              type="date"
              value={safraForm.data_inicio}
              onChange={(e) => setSafraForm({ ...safraForm, data_inicio: e.target.value })}
              error={safraErrors.data_inicio}
              required
            />
            <Input
              label="Data de término"
              type="date"
              value={safraForm.data_fim}
              onChange={(e) => setSafraForm({ ...safraForm, data_fim: e.target.value })}
              error={safraErrors.data_fim}
            />
          </div>
          <ToggleField
            id="safra-ativa"
            label="Safra ativa"
            description="Definida como padrão no painel gerencial."
            checked={safraForm.ativa}
            onChange={(checked) => setSafraForm({ ...safraForm, ativa: checked })}
          />
        </form>
      </Modal>

      {/* MODAL CULTURA */}
      <Modal
        open={culModalOpen}
        onClose={() => setCulModalOpen(false)}
        title={culForm.id ? 'Editar Cultura' : 'Nova Cultura'}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setCulModalOpen(false)} disabled={savingCul}>
              Cancelar
            </Button>
            <Button type="submit" form="cultura-form" loading={savingCul}>
              {culForm.id ? 'Salvar alterações' : 'Cadastrar cultura'}
            </Button>
          </>
        }
      >
        <form id="cultura-form" onSubmit={(e) => void handleSaveCultura(e)} className="space-y-4">
          <Input
            label="Nome da cultura *"
            value={culForm.nome}
            onChange={(e) => setCulForm({ ...culForm, nome: e.target.value })}
            error={culErrors.nome}
            placeholder="Ex.: Soja, Milho Safrinha, Café Arábica"
            required
          />
          <Select
            label="Categoria *"
            value={culForm.categoria}
            onChange={(e) => setCulForm({ ...culForm, categoria: e.target.value as CategoriaCultura })}
            options={CATEGORIA_CULTURA_OPTIONS}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Unidade de produção *"
              value={culForm.unidade_producao}
              onChange={(e) =>
                setCulForm({
                  ...culForm,
                  unidade_producao: e.target.value as UnidadeProducaoCultura,
                })
              }
              options={UNIDADE_PRODUCAO_CULTURA_OPTIONS}
            />
            <Input
              label="Peso da saca (kg) *"
              inputMode="decimal"
              value={culForm.peso_saca_kg}
              onChange={(e) => setCulForm({ ...culForm, peso_saca_kg: e.target.value })}
              error={culErrors.peso_saca_kg}
              hint="Padrão grãos/café: 60 kg."
            />
          </div>
        </form>
      </Modal>

      {/* MODAL TALHÃO × SAFRA × CULTURA */}
      <Modal
        open={tsModalOpen}
        onClose={() => setTsModalOpen(false)}
        title={tsForm.id ? 'Editar Vínculo Talhão × Safra' : 'Novo Vínculo Talhão × Safra'}
        subtitle="Defina a cultura plantada, área, previsão de colheita e produção."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setTsModalOpen(false)} disabled={savingTs}>
              Cancelar
            </Button>
            <Button type="submit" form="ts-form" loading={savingTs}>
              {tsForm.id ? 'Salvar alterações' : 'Criar vínculo'}
            </Button>
          </>
        }
      >
        <form id="ts-form" onSubmit={(e) => void handleSaveTs(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Select
              label="Talhão *"
              value={tsForm.talhao_id}
              onChange={(e) => {
                const nextTal = talMap.get(e.target.value);
                setTsForm({
                  ...tsForm,
                  talhao_id: e.target.value,
                  area_plantada_ha:
                    !tsForm.id && nextTal ? formatNumericInput(nextTal.area_ha) : tsForm.area_plantada_ha,
                });
              }}
              error={tsErrors.talhao_id}
              options={talhoes.map((t) => ({
                value: t.id,
                label: `${t.nome} (${formatNumber(t.area_ha, 1)} ha)`,
              }))}
            />
            <Select
              label="Safra *"
              value={tsForm.safra_id}
              onChange={(e) => setTsForm({ ...tsForm, safra_id: e.target.value })}
              error={tsErrors.safra_id}
              options={safras.map((s) => ({ value: s.id, label: s.nome }))}
            />
            <Select
              label="Cultura *"
              value={tsForm.cultura_id}
              onChange={(e) => {
                const cul = culMap.get(e.target.value);
                setTsForm({
                  ...tsForm,
                  cultura_id: e.target.value,
                  unidade_producao: cul ? cul.unidade_producao : tsForm.unidade_producao,
                });
              }}
              error={tsErrors.cultura_id}
              options={culturas.map((c) => ({ value: c.id, label: c.nome }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Área plantada (ha) *"
              inputMode="decimal"
              value={tsForm.area_plantada_ha}
              onChange={(e) => setTsForm({ ...tsForm, area_plantada_ha: e.target.value })}
              error={tsErrors.area_plantada_ha}
            />
            <Select
              label="Unidade de produção"
              value={tsForm.unidade_producao}
              onChange={(e) =>
                setTsForm({
                  ...tsForm,
                  unidade_producao: e.target.value as UnidadeProducaoCultura,
                })
              }
              options={UNIDADE_PRODUCAO_CULTURA_OPTIONS}
            />
            <Select
              label="Status *"
              value={tsForm.status}
              onChange={(e) => setTsForm({ ...tsForm, status: e.target.value as StatusTalhaoSafra })}
              options={STATUS_TALHAO_SAFRA_OPTIONS}
            />
          </div>

          {areaExcedeTalhao && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                A área plantada ({formatNumber(parsedAreaPlantada, 2)} ha) excede a área total do
                talhão ({formatNumber(selectedTalhaoForTs.area_ha, 2)} ha).
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Data de plantio"
              type="date"
              value={tsForm.data_plantio}
              onChange={(e) => setTsForm({ ...tsForm, data_plantio: e.target.value })}
            />
            <Input
              label="Colheita prevista"
              type="date"
              value={tsForm.data_colheita_prevista}
              onChange={(e) => setTsForm({ ...tsForm, data_colheita_prevista: e.target.value })}
            />
            <Input
              label="Colheita realizada"
              type="date"
              value={tsForm.data_colheita_real}
              onChange={(e) => setTsForm({ ...tsForm, data_colheita_real: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label={`Produção estimada (${UNIDADE_PRODUCAO_CULTURA_SHORT[tsForm.unidade_producao]})`}
              inputMode="decimal"
              value={tsForm.producao_estimada}
              onChange={(e) => setTsForm({ ...tsForm, producao_estimada: e.target.value })}
              error={tsErrors.producao_estimada}
            />
            <Input
              label={`Produção realizada (${UNIDADE_PRODUCAO_CULTURA_SHORT[tsForm.unidade_producao]})`}
              inputMode="decimal"
              value={tsForm.producao_realizada}
              onChange={(e) => setTsForm({ ...tsForm, producao_realizada: e.target.value })}
              error={tsErrors.producao_realizada}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteSafraTarget)}
        onClose={() => setDeleteSafraTarget(null)}
        onConfirm={handleDeleteSafra}
        title="Excluir Safra"
        itemName={deleteSafraTarget?.nome ?? ''}
        warning="Não é possível excluir safras que possuem vínculos ativos de Talhão × Safra."
        loading={deletingSafra}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteCulTarget)}
        onClose={() => setDeleteCulTarget(null)}
        onConfirm={handleDeleteCultura}
        title="Excluir Cultura"
        itemName={deleteCulTarget?.nome ?? ''}
        warning="Não é possível excluir culturas vinculadas a Talhão × Safra."
        loading={deletingCul}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteTsTarget)}
        onClose={() => setDeleteTsTarget(null)}
        onConfirm={handleDeleteTs}
        title="Excluir Vínculo Talhão × Safra"
        itemName={deleteTsTarget?.label ?? ''}
        loading={deletingTs}
      />
    </div>
  );
}
