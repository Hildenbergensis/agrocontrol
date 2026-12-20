import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Home,
  Layers,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useErp } from '../../contexts/ErpContext';
import { isValidCarCodeSp } from '../../lib/calculations';
import { formatNumber } from '../../lib/format';
import type { Fazenda, Talhao, TipoUsoTalhao } from '../../types/erp';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '../ui';
import {
  CORES_MAPA_PRESET,
  TIPO_USO_TALHAO_BADGE,
  TIPO_USO_TALHAO_LABELS,
  TIPO_USO_TALHAO_OPTIONS,
  UF_OPTIONS,
} from './labels';
import {
  ConfirmDeleteModal,
  filterSelectClass,
  formatNumericInput,
  normalizeText,
  nullableString,
  parseLocaleNumber,
  SearchToolbar,
  tableCellClass,
  tableHeadClass,
  ToggleField,
} from './shared';

interface FazendaCarDraft {
  id?: string;
  codigo_car: string;
  apelido: string;
}

interface FazendaFormState {
  id?: string;
  nome: string;
  cpf_cnpj: string;
  cars: FazendaCarDraft[];
  municipio: string;
  uf: string;
  area_total_ha: string;
  latitude: string;
  longitude: string;
  observacoes: string;
  ativo: boolean;
}

interface TalhaoFormState {
  id?: string;
  fazenda_id: string;
  nome: string;
  codigo: string;
  area_ha: string;
  tipo_uso: TipoUsoTalhao;
  cor_mapa: string;
  ativo: boolean;
}

const EMPTY_FAZENDA: FazendaFormState = {
  nome: '',
  cpf_cnpj: '',
  cars: [{ codigo_car: '', apelido: '' }],
  municipio: '',
  uf: 'SP',
  area_total_ha: '0',
  latitude: '',
  longitude: '',
  observacoes: '',
  ativo: true,
};

const EMPTY_TALHAO: TalhaoFormState = {
  fazenda_id: '',
  nome: '',
  codigo: '',
  area_ha: '',
  tipo_uso: 'lavoura',
  cor_mapa: '#16a34a',
  ativo: true,
};

export function FazendasTalhoesTab() {
  const {
    fazendas,
    fazendaCars,
    talhoes,
    saveFazenda,
    deleteFazenda,
    saveFazendaCar,
    deleteFazendaCar,
    saveTalhao,
    deleteTalhao,
    addToast,
  } = useErp();

  const [view, setView] = useState<'all' | 'fazendas' | 'talhoes'>('all');
  const [searchFazenda, setSearchFazenda] = useState('');
  const [searchTalhao, setSearchTalhao] = useState('');
  const [fazendaFilter, setFazendaFilter] = useState<string>('all');
  const [usoFilter, setUsoFilter] = useState<string>('all');

  // Modais Fazenda
  const [fazModalOpen, setFazModalOpen] = useState(false);
  const [fazForm, setFazForm] = useState<FazendaFormState>(EMPTY_FAZENDA);
  const [fazErrors, setFazErrors] = useState<Partial<Record<keyof FazendaFormState, string>>>({});
  const [savingFaz, setSavingFaz] = useState(false);
  const [deleteFazTarget, setDeleteFazTarget] = useState<Fazenda | null>(null);
  const [deletingFaz, setDeletingFaz] = useState(false);

  // Modais Talhão
  const [talModalOpen, setTalModalOpen] = useState(false);
  const [talForm, setTalForm] = useState<TalhaoFormState>(EMPTY_TALHAO);
  const [talErrors, setTalErrors] = useState<Partial<Record<keyof TalhaoFormState, string>>>({});
  const [savingTal, setSavingTal] = useState(false);
  const [deleteTalTarget, setDeleteTalTarget] = useState<Talhao | null>(null);
  const [deletingTal, setDeletingTal] = useState(false);

  const fazendaMap = useMemo(() => new Map(fazendas.map((f) => [f.id, f])), [fazendas]);

  const talhoesCountByFazenda = useMemo(() => {
    const counts = new Map<string, { count: number; area: number }>();
    talhoes.forEach((t) => {
      const prev = counts.get(t.fazenda_id) ?? { count: 0, area: 0 };
      counts.set(t.fazenda_id, { count: prev.count + 1, area: prev.area + Number(t.area_ha || 0) });
    });
    return counts;
  }, [talhoes]);

  const carsByFazenda = useMemo(() => {
    const map = new Map<string, typeof fazendaCars>();
    fazendaCars.forEach((c) => {
      const list = map.get(c.fazenda_id) ?? [];
      list.push(c);
      map.set(c.fazenda_id, list);
    });
    return map;
  }, [fazendaCars]);

  const filteredFazendas = useMemo(() => {
    const q = normalizeText(searchFazenda);
    if (!q) return fazendas;
    return fazendas.filter((f) => {
      const cars = carsByFazenda.get(f.id) ?? [];
      return [
        f.nome,
        f.cpf_cnpj,
        f.codigo_car,
        f.municipio,
        f.uf,
        ...cars.flatMap((c) => [c.codigo_car, c.apelido]),
      ].some((val) => normalizeText(val).includes(q));
    });
  }, [fazendas, carsByFazenda, searchFazenda]);

  const filteredTalhoes = useMemo(() => {
    const q = normalizeText(searchTalhao);
    return talhoes.filter((t) => {
      if (fazendaFilter !== 'all' && t.fazenda_id !== fazendaFilter) return false;
      if (usoFilter !== 'all' && t.tipo_uso !== usoFilter) return false;
      if (!q) return true;
      const fazNome = fazendaMap.get(t.fazenda_id)?.nome ?? '';
      return [t.nome, t.codigo, fazNome, TIPO_USO_TALHAO_LABELS[t.tipo_uso]].some((val) =>
        normalizeText(val).includes(q),
      );
    });
  }, [talhoes, searchTalhao, fazendaFilter, usoFilter, fazendaMap]);

  // Handlers Fazenda
  const openCreateFazenda = () => {
    setFazForm({
      ...EMPTY_FAZENDA,
      cars: [{ codigo_car: '', apelido: '' }],
    });
    setFazErrors({});
    setFazModalOpen(true);
  };

  const openEditFazenda = (item: Fazenda) => {
    const existingCars = carsByFazenda.get(item.id) ?? [];
    const carDrafts: FazendaCarDraft[] =
      existingCars.length > 0
        ? existingCars.map((c) => ({
            id: c.id,
            codigo_car: c.codigo_car,
            apelido: c.apelido ?? '',
          }))
        : item.codigo_car
          ? [{ codigo_car: item.codigo_car, apelido: '' }]
          : [{ codigo_car: '', apelido: '' }];

    setFazForm({
      id: item.id,
      nome: item.nome,
      cpf_cnpj: item.cpf_cnpj ?? '',
      cars: carDrafts,
      municipio: item.municipio ?? '',
      uf: item.uf || 'SP',
      area_total_ha: formatNumericInput(item.area_total_ha),
      latitude: formatNumericInput(item.latitude),
      longitude: formatNumericInput(item.longitude),
      observacoes: item.observacoes ?? '',
      ativo: item.ativo,
    });
    setFazErrors({});
    setFazModalOpen(true);
  };

  const handleAddCarRow = () => {
    setFazForm((prev) => ({
      ...prev,
      cars: [...prev.cars, { codigo_car: '', apelido: '' }],
    }));
  };

  const handleUpdateCarRow = (idx: number, field: 'codigo_car' | 'apelido', value: string) => {
    setFazForm((prev) => ({
      ...prev,
      cars: prev.cars.map((row, i) => (i === idx ? { ...row, [field]: value } : row)),
    }));
  };

  const handleRemoveCarRow = (idx: number) => {
    setFazForm((prev) => {
      if (prev.cars.length <= 1) {
        return { ...prev, cars: [{ codigo_car: '', apelido: '' }] };
      }
      return { ...prev, cars: prev.cars.filter((_, i) => i !== idx) };
    });
  };

  const handleSaveFazenda = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Partial<Record<keyof FazendaFormState, string>> = {};
    if (!fazForm.nome.trim()) errs.nome = 'Informe o nome da propriedade.';
    if (!/^[A-Z]{2}$/.test(fazForm.uf.trim().toUpperCase())) errs.uf = 'UF inválida (ex.: SP).';

    const area = parseLocaleNumber(fazForm.area_total_ha);
    if (area === null || Number.isNaN(area) || area < 0) {
      errs.area_total_ha = 'Informe uma área válida (>= 0).';
    }

    const lat = parseLocaleNumber(fazForm.latitude);
    if (lat !== null && (Number.isNaN(lat) || lat < -90 || lat > 90)) {
      errs.latitude = 'Latitude deve estar entre -90 e 90.';
    }

    const lng = parseLocaleNumber(fazForm.longitude);
    if (lng !== null && (Number.isNaN(lng) || lng < -180 || lng > 180)) {
      errs.longitude = 'Longitude deve estar entre -180 e 180.';
    }

    const docDigits = fazForm.cpf_cnpj.replace(/\D/g, '');
    if (fazForm.cpf_cnpj.trim() && docDigits.length !== 11 && docDigits.length !== 14) {
      errs.cpf_cnpj = 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.';
    }

    setFazErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSavingFaz(true);
    try {
      // Deduplica códigos CAR preenchidos preservando ordem
      const seenCodes = new Set<string>();
      const cleanedCars: FazendaCarDraft[] = [];
      for (const row of fazForm.cars) {
        const code = row.codigo_car.trim().toUpperCase();
        if (!code || seenCodes.has(code)) continue;
        seenCodes.add(code);
        cleanedCars.push({
          id: row.id,
          codigo_car: code,
          apelido: row.apelido.trim(),
        });
      }

      const ufClean = fazForm.uf.trim().toUpperCase();
      const municipioClean = nullableString(fazForm.municipio);

      const savedFazenda = await saveFazenda({
        id: fazForm.id,
        nome: fazForm.nome.trim(),
        cpf_cnpj: nullableString(fazForm.cpf_cnpj),
        codigo_car: cleanedCars[0]?.codigo_car ?? null,
        municipio: municipioClean,
        uf: ufClean,
        area_total_ha: area ?? 0,
        latitude: lat,
        longitude: lng,
        observacoes: nullableString(fazForm.observacoes),
        ativo: fazForm.ativo,
      });

      const previousCars = fazForm.id ? (carsByFazenda.get(fazForm.id) ?? []) : [];
      const previousById = new Map(previousCars.map((c) => [c.id, c]));
      const keptIds = new Set(cleanedCars.map((c) => c.id).filter(Boolean) as string[]);

      // Remove CARs excluídos no formulário
      for (const prev of previousCars) {
        if (!keptIds.has(prev.id)) {
          await deleteFazendaCar(prev.id);
        }
      }

      // Salva/atualiza CARs mantendo polígono e área já obtidos no mapa
      for (const car of cleanedCars) {
        const existing = car.id ? previousById.get(car.id) : undefined;
        await saveFazendaCar({
          id: existing?.id,
          fazenda_id: savedFazenda.id,
          codigo_car: car.codigo_car,
          apelido: car.apelido || null,
          municipio: existing?.municipio ?? municipioClean,
          uf: existing?.uf ?? ufClean,
          area_ha: existing?.area_ha ?? 0,
          situacao: existing?.situacao ?? null,
          poligono_geojson: existing?.poligono_geojson ?? null,
        });
      }

      addToast({
        type: 'success',
        title: fazForm.id ? 'Propriedade atualizada' : 'Propriedade cadastrada',
        description:
          cleanedCars.length > 1
            ? `${fazForm.nome.trim()} (${cleanedCars.length} CARs vinculados)`
            : fazForm.nome.trim(),
      });
      setFazModalOpen(false);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar propriedade',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setSavingFaz(false);
    }
  };

  const handleDeleteFazenda = async () => {
    if (!deleteFazTarget) return;
    setDeletingFaz(true);
    try {
      await deleteFazenda(deleteFazTarget.id);
      addToast({
        type: 'success',
        title: 'Propriedade excluída',
        description: deleteFazTarget.nome,
      });
      setDeleteFazTarget(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Não foi possível excluir a propriedade',
        description: err instanceof Error ? err.message : 'Verifique os vínculos existentes.',
      });
    } finally {
      setDeletingFaz(false);
    }
  };

  // Handlers Talhão
  const openCreateTalhao = (presetFazendaId?: string) => {
    setTalForm({
      ...EMPTY_TALHAO,
      fazenda_id: presetFazendaId || fazendas[0]?.id || '',
    });
    setTalErrors({});
    setTalModalOpen(true);
  };

  const openEditTalhao = (item: Talhao) => {
    setTalForm({
      id: item.id,
      fazenda_id: item.fazenda_id,
      nome: item.nome,
      codigo: item.codigo ?? '',
      area_ha: item.area_ha > 0 ? formatNumericInput(item.area_ha) : '',
      tipo_uso: item.tipo_uso,
      cor_mapa: item.cor_mapa || '#16a34a',
      ativo: item.ativo,
    });
    setTalErrors({});
    setTalModalOpen(true);
  };

  const handleSaveTalhao = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Partial<Record<keyof TalhaoFormState, string>> = {};
    if (!talForm.fazenda_id) errs.fazenda_id = 'Selecione a fazenda.';
    if (!talForm.nome.trim()) errs.nome = 'Informe o nome do talhão.';
    const areaRaw = talForm.area_ha.trim();
    const area = areaRaw ? parseLocaleNumber(areaRaw) : 0;
    if (areaRaw && (area === null || Number.isNaN(area) || area < 0)) {
      errs.area_ha = 'Informe uma área válida (>= 0) ou deixe em branco.';
    }

    setTalErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSavingTal(true);
    try {
      await saveTalhao({
        id: talForm.id,
        fazenda_id: talForm.fazenda_id,
        nome: talForm.nome.trim(),
        codigo: nullableString(talForm.codigo),
        area_ha: area ?? 0,
        tipo_uso: talForm.tipo_uso,
        cor_mapa: talForm.cor_mapa || '#16a34a',
        ativo: talForm.ativo,
      });
      addToast({
        type: 'success',
        title: talForm.id ? 'Talhão atualizado' : 'Talhão cadastrado',
        description: talForm.nome.trim(),
      });
      setTalModalOpen(false);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar talhão',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setSavingTal(false);
    }
  };

  const handleDeleteTalhao = async () => {
    if (!deleteTalTarget) return;
    setDeletingTal(true);
    try {
      await deleteTalhao(deleteTalTarget.id);
      addToast({
        type: 'success',
        title: 'Talhão excluído',
        description: deleteTalTarget.nome,
      });
      setDeleteTalTarget(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Não foi possível excluir o talhão',
        description: err instanceof Error ? err.message : 'Verifique os vínculos existentes.',
      });
    } finally {
      setDeletingTal(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navegação rápida */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
        {(
          [
            { id: 'all', label: 'Tudo' },
            { id: 'fazendas', label: `Fazendas (${fazendas.length})` },
            { id: 'talhoes', label: `Talhões (${talhoes.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setView(item.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors ${
              view === item.id
                ? 'bg-white text-agro-800 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* SEÇÃO: FAZENDAS */}
      {(view === 'all' || view === 'fazendas') && (
        <section>
          <div className="mb-3 flex items-center gap-2">
            <Home className="h-4 w-4 text-agro-700" />
            <h2 className="text-base font-semibold text-slate-900">Propriedades / Fazendas</h2>
          </div>

          <SearchToolbar
            search={searchFazenda}
            onSearchChange={setSearchFazenda}
            placeholder="Buscar fazenda por nome, município ou código CAR..."
            countLabel={`${filteredFazendas.length} de ${fazendas.length}`}
            actionLabel="Nova Fazenda"
            onAction={openCreateFazenda}
          />

          {filteredFazendas.length === 0 ? (
            <EmptyState
              icon={<Home className="h-6 w-6" />}
              title={fazendas.length === 0 ? 'Nenhuma propriedade cadastrada' : 'Nenhuma fazenda encontrada'}
              description="Cadastre suas fazendas ou sítios com código CAR-SP, área total e coordenadas para uso no mapa."
              action={
                fazendas.length === 0 ? (
                  <Button onClick={openCreateFazenda}>Cadastrar Fazenda</Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredFazendas.map((faz) => {
                const stats = talhoesCountByFazenda.get(faz.id) ?? { count: 0, area: 0 };
                const cars = carsByFazenda.get(faz.id) ?? [];
                const primaryCar = cars[0]?.codigo_car ?? faz.codigo_car;
                const validCar = primaryCar ? isValidCarCodeSp(primaryCar) : false;
                return (
                  <Card key={faz.id} padding="md" className={!faz.ativo ? 'opacity-70' : ''}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-semibold text-slate-900">{faz.nome}</h3>
                          <Badge variant={faz.ativo ? 'green' : 'slate'} dot>
                            {faz.ativo ? 'Ativa' : 'Inativa'}
                          </Badge>
                        </div>
                        <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          {[faz.municipio, faz.uf].filter(Boolean).join('/') || 'Município não informado'}
                          {faz.cpf_cnpj && (
                            <span className="ml-2 font-mono text-[11px] text-slate-600">
                              • {faz.cpf_cnpj}
                            </span>
                          )}
                          {faz.latitude !== null && faz.longitude !== null && (
                            <span className="ml-2 font-mono text-[11px] text-slate-400">
                              ({formatNumber(faz.latitude, 4)}, {formatNumber(faz.longitude, 4)})
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<Pencil className="h-3.5 w-3.5" />}
                          onClick={() => openEditFazenda(faz)}
                          aria-label={`Editar ${faz.nome}`}
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          icon={<Trash2 className="h-3.5 w-3.5" />}
                          onClick={() => setDeleteFazTarget(faz)}
                          aria-label={`Excluir ${faz.nome}`}
                        />
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-center">
                      <div>
                        <span className="block text-[10px] uppercase tracking-wide text-slate-500">
                          Área total
                        </span>
                        <span className="text-sm font-semibold text-slate-900">
                          {formatNumber(faz.area_total_ha, 2)} ha
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase tracking-wide text-slate-500">
                          Talhões
                        </span>
                        <span className="text-sm font-semibold text-slate-900">{stats.count}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase tracking-wide text-slate-500">
                          Área mapeada
                        </span>
                        <span className="text-sm font-semibold text-agro-700">
                          {formatNumber(stats.area, 2)} ha
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      {cars.length > 0 ? (
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 text-xs flex-wrap">
                            {validCar ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            ) : (
                              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                            )}
                            <span className="font-mono text-[11px] text-slate-600 truncate">
                              {cars[0].apelido ? `${cars[0].apelido}: ` : ''}
                              {cars[0].codigo_car}
                            </span>
                            <Badge variant={validCar ? 'green' : 'amber'}>
                              {cars.length > 1
                                ? `${cars.length} CARs vinculados`
                                : validCar
                                  ? 'CAR-SP válido'
                                  : 'Formato pendente'}
                            </Badge>
                          </div>
                          {cars.length > 1 && (
                            <div className="pl-5 space-y-0.5">
                              {cars.slice(1).map((c) => (
                                <p
                                  key={c.id}
                                  className="font-mono text-[10px] text-slate-500 truncate"
                                >
                                  {c.apelido ? `${c.apelido}: ` : ''}
                                  {c.codigo_car}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : faz.codigo_car ? (
                        <div className="flex items-center gap-1.5 text-xs min-w-0">
                          {validCar ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          ) : (
                            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                          )}
                          <span className="font-mono text-[11px] text-slate-600 truncate">
                            {faz.codigo_car}
                          </span>
                          <Badge variant={validCar ? 'green' : 'amber'}>
                            {validCar ? 'CAR-SP válido' : 'Formato pendente'}
                          </Badge>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Sem código CAR cadastrado</span>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openCreateTalhao(faz.id)}
                      >
                        + Talhão
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SEÇÃO: TALHÕES */}
      {(view === 'all' || view === 'talhoes') && (
        <section>
          <div className="mb-3 flex items-center gap-2">
            <Layers className="h-4 w-4 text-agro-700" />
            <h2 className="text-base font-semibold text-slate-900">Talhões & Áreas</h2>
          </div>

          <SearchToolbar
            search={searchTalhao}
            onSearchChange={setSearchTalhao}
            placeholder="Buscar talhão por nome, código ou fazenda..."
            countLabel={`${filteredTalhoes.length} de ${talhoes.length}`}
            actionLabel="Novo Talhão"
            onAction={() => {
              if (fazendas.length === 0) {
                addToast({
                  type: 'warning',
                  title: 'Cadastre uma fazenda primeiro',
                  description: 'Todo talhão precisa estar vinculado a uma propriedade.',
                });
                return;
              }
              openCreateTalhao(fazendaFilter !== 'all' ? fazendaFilter : undefined);
            }}
            filters={
              <>
                <select
                  value={fazendaFilter}
                  onChange={(e) => setFazendaFilter(e.target.value)}
                  aria-label="Filtrar fazenda"
                  className={filterSelectClass}
                >
                  <option value="all">Todas fazendas</option>
                  {fazendas.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
                </select>
                <select
                  value={usoFilter}
                  onChange={(e) => setUsoFilter(e.target.value)}
                  aria-label="Filtrar tipo de uso"
                  className={filterSelectClass}
                >
                  <option value="all">Todos os usos</option>
                  {TIPO_USO_TALHAO_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </>
            }
          />

          {filteredTalhoes.length === 0 ? (
            <EmptyState
              icon={<Layers className="h-6 w-6" />}
              title={talhoes.length === 0 ? 'Nenhum talhão cadastrado' : 'Nenhum talhão encontrado'}
              description="Divida a propriedade em talhões ou pastos para controlar safras, custos e apontamentos."
              action={
                talhoes.length === 0 && fazendas.length > 0 ? (
                  <Button onClick={() => openCreateTalhao()}>Cadastrar Talhão</Button>
                ) : undefined
              }
            />
          ) : (
            <>
              {/* Cards mobile */}
              <div className="space-y-3 md:hidden">
                {filteredTalhoes.map((t) => {
                  const faz = fazendaMap.get(t.fazenda_id);
                  return (
                    <Card key={t.id} padding="sm" className={!t.ativo ? 'opacity-70' : ''}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className="mt-1 h-4 w-4 rounded-full border border-slate-300 shrink-0"
                            style={{ backgroundColor: t.cor_mapa }}
                            title={`Cor no mapa: ${t.cor_mapa}`}
                          />
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-slate-900 truncate">
                              {t.nome}
                            </h3>
                            <p className="text-xs text-slate-500 truncate">
                              {faz?.nome ?? 'Fazenda'} {t.codigo ? `• Cód. ${t.codigo}` : ''}
                            </p>
                          </div>
                        </div>
                        <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
                          {formatNumber(t.area_ha, 2)} ha
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <Badge variant={TIPO_USO_TALHAO_BADGE[t.tipo_uso]}>
                          {TIPO_USO_TALHAO_LABELS[t.tipo_uso]}
                        </Badge>
                        {!t.ativo && <Badge variant="slate">Inativo</Badge>}
                      </div>

                      <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                        <Button
                          variant="outline"
                          size="sm"
                          icon={<Pencil className="h-3.5 w-3.5" />}
                          onClick={() => openEditTalhao(t)}
                        >
                          Editar
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          icon={<Trash2 className="h-3.5 w-3.5" />}
                          onClick={() => setDeleteTalTarget(t)}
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
                        <th className={tableHeadClass}>Talhão</th>
                        <th className={tableHeadClass}>Fazenda</th>
                        <th className={tableHeadClass}>Uso</th>
                        <th className={`${tableHeadClass} text-right`}>Área (ha)</th>
                        <th className={tableHeadClass}>Cor no mapa</th>
                        <th className={tableHeadClass}>Status</th>
                        <th className={`${tableHeadClass} text-right`}>Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {filteredTalhoes.map((t) => (
                        <tr
                          key={t.id}
                          className={`hover:bg-slate-50/70 transition-colors ${!t.ativo ? 'opacity-65' : ''}`}
                        >
                          <td className={tableCellClass}>
                            <div className="font-medium text-slate-900">{t.nome}</div>
                            {t.codigo && (
                              <div className="text-xs font-mono text-slate-500">{t.codigo}</div>
                            )}
                          </td>
                          <td className={tableCellClass}>
                            <span className="text-xs text-slate-600">
                              {fazendaMap.get(t.fazenda_id)?.nome ?? '—'}
                            </span>
                          </td>
                          <td className={tableCellClass}>
                            <Badge variant={TIPO_USO_TALHAO_BADGE[t.tipo_uso]}>
                              {TIPO_USO_TALHAO_LABELS[t.tipo_uso]}
                            </Badge>
                          </td>
                          <td className={`${tableCellClass} text-right font-semibold whitespace-nowrap`}>
                            {formatNumber(t.area_ha, 2)} ha
                          </td>
                          <td className={tableCellClass}>
                            <div className="inline-flex items-center gap-2 text-xs text-slate-600 font-mono">
                              <span
                                className="h-4 w-4 rounded-full border border-slate-300"
                                style={{ backgroundColor: t.cor_mapa }}
                              />
                              {t.cor_mapa}
                            </div>
                          </td>
                          <td className={tableCellClass}>
                            <Badge variant={t.ativo ? 'green' : 'slate'} dot>
                              {t.ativo ? 'Ativo' : 'Inativo'}
                            </Badge>
                          </td>
                          <td className={`${tableCellClass} text-right whitespace-nowrap`}>
                            <div className="inline-flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                icon={<Pencil className="h-3.5 w-3.5" />}
                                onClick={() => openEditTalhao(t)}
                                aria-label={`Editar ${t.nome}`}
                              />
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-red-600 hover:bg-red-50 hover:text-red-700"
                                icon={<Trash2 className="h-3.5 w-3.5" />}
                                onClick={() => setDeleteTalTarget(t)}
                                aria-label={`Excluir ${t.nome}`}
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </section>
      )}

      {/* MODAL: FAZENDA */}
      <Modal
        open={fazModalOpen}
        onClose={() => setFazModalOpen(false)}
        title={fazForm.id ? 'Editar Propriedade' : 'Nova Propriedade'}
        subtitle="Informe dados cadastrais, código CAR-SP e coordenadas centrais."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setFazModalOpen(false)} disabled={savingFaz}>
              Cancelar
            </Button>
            <Button type="submit" form="fazenda-form" loading={savingFaz}>
              {fazForm.id ? 'Salvar alterações' : 'Cadastrar fazenda'}
            </Button>
          </>
        }
      >
        <form id="fazenda-form" onSubmit={(e) => void handleSaveFazenda(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <Input
                label="Nome da fazenda / sítio *"
                value={fazForm.nome}
                onChange={(e) => setFazForm({ ...fazForm, nome: e.target.value })}
                error={fazErrors.nome}
                placeholder="Ex.: Sítio Boa Esperança"
                required
              />
            </div>
            <Input
              label="CPF / CNPJ do produtor"
              value={fazForm.cpf_cnpj}
              onChange={(e) => setFazForm({ ...fazForm, cpf_cnpj: e.target.value })}
              error={fazErrors.cpf_cnpj}
              placeholder="000.000.000-00"
              hint="Usado para validar NF-e."
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-slate-800">Códigos CAR (São Paulo)</p>
                <p className="text-[11px] text-slate-500">
                  Adicione um ou mais CARs caso a propriedade possua várias divisões/matrículas.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                icon={<Plus className="h-3.5 w-3.5" />}
                onClick={handleAddCarRow}
              >
                Adicionar CAR
              </Button>
            </div>

            <div className="space-y-2.5">
              {fazForm.cars.map((carRow, idx) => {
                const trimmed = carRow.codigo_car.trim();
                const valid = trimmed ? isValidCarCodeSp(trimmed) : false;
                return (
                  <div
                    key={carRow.id ?? `new-${idx}`}
                    className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2"
                  >
                    <div className="flex items-start gap-2">
                      <div className="flex-1 min-w-0 space-y-2">
                        <Input
                          label={
                            fazForm.cars.length > 1
                              ? `Código CAR #${idx + 1}`
                              : 'Código CAR (São Paulo)'
                          }
                          value={carRow.codigo_car}
                          onChange={(e) => handleUpdateCarRow(idx, 'codigo_car', e.target.value)}
                          placeholder="SP-3538709-A1B2C3D4E5F678901234567890123456"
                          className="font-mono text-xs sm:text-sm"
                        />
                        <Input
                          label="Identificação / Divisão (opcional)"
                          value={carRow.apelido}
                          onChange={(e) => handleUpdateCarRow(idx, 'apelido', e.target.value)}
                          placeholder="Ex.: Divisão Norte, Gleba 2, Matrícula 123"
                        />
                      </div>
                      {(fazForm.cars.length > 1 || trimmed.length > 0) && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCarRow(idx)}
                          title="Remover CAR"
                          aria-label={`Remover CAR ${idx + 1}`}
                          className="mt-6 rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors shrink-0"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {trimmed ? (
                      valid ? (
                        <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          Formato CAR-SP válido!
                        </p>
                      ) : (
                        <p className="flex items-start gap-1.5 text-xs text-amber-700">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                          <span>
                            Formato CAR-SP incompleto ou diferente do padrão oficial (
                            <code className="font-mono">SP-XXXXXXX-32 caracteres hex</code>). Você
                            pode salvar e completar depois.
                          </span>
                        </p>
                      )
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Município"
              value={fazForm.municipio}
              onChange={(e) => setFazForm({ ...fazForm, municipio: e.target.value })}
              placeholder="Piracicaba"
            />
            <Select
              label="UF *"
              value={fazForm.uf}
              onChange={(e) => setFazForm({ ...fazForm, uf: e.target.value })}
              error={fazErrors.uf}
              options={UF_OPTIONS}
            />
            <Input
              label="Área total (ha) *"
              inputMode="decimal"
              value={fazForm.area_total_ha}
              onChange={(e) => setFazForm({ ...fazForm, area_total_ha: e.target.value })}
              error={fazErrors.area_total_ha}
              placeholder="Ex.: 98,5"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Latitude central"
              inputMode="decimal"
              value={fazForm.latitude}
              onChange={(e) => setFazForm({ ...fazForm, latitude: e.target.value })}
              error={fazErrors.latitude}
              placeholder="Ex.: -22.7030"
              hint="Entre -90 e 90 (opcional)."
            />
            <Input
              label="Longitude central"
              inputMode="decimal"
              value={fazForm.longitude}
              onChange={(e) => setFazForm({ ...fazForm, longitude: e.target.value })}
              error={fazErrors.longitude}
              placeholder="Ex.: -47.6830"
              hint="Entre -180 e 180 (opcional)."
            />
          </div>

          <Textarea
            label="Observações"
            value={fazForm.observacoes}
            onChange={(e) => setFazForm({ ...fazForm, observacoes: e.target.value })}
            placeholder="Tipo de solo, acesso, benfeitorias..."
          />

          <ToggleField
            id="fazenda-ativa"
            label="Propriedade ativa"
            checked={fazForm.ativo}
            onChange={(checked) => setFazForm({ ...fazForm, ativo: checked })}
          />
        </form>
      </Modal>

      {/* MODAL: TALHÃO */}
      <Modal
        open={talModalOpen}
        onClose={() => setTalModalOpen(false)}
        title={talForm.id ? 'Editar Talhão' : 'Novo Talhão'}
        subtitle="Vincule o talhão a uma fazenda e escolha a cor exibida no mapa."
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setTalModalOpen(false)} disabled={savingTal}>
              Cancelar
            </Button>
            <Button type="submit" form="talhao-form" loading={savingTal}>
              {talForm.id ? 'Salvar alterações' : 'Cadastrar talhão'}
            </Button>
          </>
        }
      >
        <form id="talhao-form" onSubmit={(e) => void handleSaveTalhao(e)} className="space-y-4">
          <Select
            label="Fazenda *"
            value={talForm.fazenda_id}
            onChange={(e) => setTalForm({ ...talForm, fazenda_id: e.target.value })}
            error={talErrors.fazenda_id}
            options={fazendas.map((f) => ({ value: f.id, label: f.nome }))}
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <Input
                label="Nome do talhão *"
                value={talForm.nome}
                onChange={(e) => setTalForm({ ...talForm, nome: e.target.value })}
                error={talErrors.nome}
                placeholder="Ex.: Talhão 01 — Baixada Norte"
                required
              />
            </div>
            <Input
              label="Código"
              value={talForm.codigo}
              onChange={(e) => setTalForm({ ...talForm, codigo: e.target.value })}
              placeholder="Ex.: T-01"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Área (ha)"
              inputMode="decimal"
              value={talForm.area_ha}
              onChange={(e) => setTalForm({ ...talForm, area_ha: e.target.value })}
              error={talErrors.area_ha}
              placeholder="Opcional — ou desenhe no mapa"
              hint="Opcional. Calculada automaticamente ao desenhar o polígono."
            />
            <Select
              label="Tipo de uso *"
              value={talForm.tipo_uso}
              onChange={(e) => setTalForm({ ...talForm, tipo_uso: e.target.value as TipoUsoTalhao })}
              options={TIPO_USO_TALHAO_OPTIONS}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Cor no mapa</label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="color"
                value={talForm.cor_mapa}
                onChange={(e) => setTalForm({ ...talForm, cor_mapa: e.target.value })}
                aria-label="Selecionar cor personalizada"
                className="h-9 w-11 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
              />
              {CORES_MAPA_PRESET.map((preset) => (
                <button
                  key={preset.hex}
                  type="button"
                  title={preset.label}
                  onClick={() => setTalForm({ ...talForm, cor_mapa: preset.hex })}
                  className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                    talForm.cor_mapa.toLowerCase() === preset.hex.toLowerCase()
                      ? 'border-slate-900 scale-110'
                      : 'border-white shadow'
                  }`}
                  style={{ backgroundColor: preset.hex }}
                />
              ))}
              <span className="text-xs font-mono text-slate-500 ml-1">{talForm.cor_mapa}</span>
            </div>
          </div>

          <ToggleField
            id="talhao-ativo"
            label="Talhão ativo"
            checked={talForm.ativo}
            onChange={(checked) => setTalForm({ ...talForm, ativo: checked })}
          />
        </form>
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteFazTarget)}
        onClose={() => setDeleteFazTarget(null)}
        onConfirm={handleDeleteFazenda}
        title="Excluir Propriedade"
        itemName={deleteFazTarget?.nome ?? ''}
        warning="Excluir a fazenda também poderá remover talhões e lotes vinculados em cascata."
        loading={deletingFaz}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteTalTarget)}
        onClose={() => setDeleteTalTarget(null)}
        onConfirm={handleDeleteTalhao}
        title="Excluir Talhão"
        itemName={deleteTalTarget?.nome ?? ''}
        warning="Vínculos de Talhão × Safra associados a este talhão também serão afetados."
        loading={deletingTal}
      />
    </div>
  );
}
