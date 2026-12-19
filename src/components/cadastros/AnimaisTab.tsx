import React, { useMemo, useState } from 'react';
import { Beef, Pencil, Trash2 } from 'lucide-react';
import { useErp } from '../../contexts/ErpContext';
import { formatNumber } from '../../lib/format';
import type {
  EspecieAnimal,
  LoteAnimal,
  StatusLoteAnimal,
  UnidadeProducaoAnimal,
} from '../../types/erp';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '../ui';
import {
  ESPECIE_ANIMAL_BADGE,
  ESPECIE_ANIMAL_LABELS,
  ESPECIE_ANIMAL_OPTIONS,
  STATUS_LOTE_ANIMAL_BADGE,
  STATUS_LOTE_ANIMAL_LABELS,
  STATUS_LOTE_ANIMAL_OPTIONS,
  UNIDADE_PRODUCAO_ANIMAL_OPTIONS,
  UNIDADE_PRODUCAO_ANIMAL_SHORT,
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
} from './shared';

interface LoteFormState {
  id?: string;
  nome: string;
  fazenda_id: string;
  talhao_id: string;
  safra_id: string;
  especie: EspecieAnimal;
  raca: string;
  quantidade_cabecas: string;
  peso_medio_kg: string;
  producao_unidade: UnidadeProducaoAnimal;
  producao_acumulada: string;
  status: StatusLoteAnimal;
  observacoes: string;
}

const DEFAULT_UNIDADE_BY_ESPECIE: Record<EspecieAnimal, UnidadeProducaoAnimal> = {
  bovino_corte: 'arroba',
  bovino_leite: 'litro',
  suino: 'kg',
  aves: 'duzia',
  ovino: 'kg',
  equino: 'cabeca',
  outros: 'cabeca',
};

export function AnimaisTab() {
  const { fazendas, talhoes, safras, lotesAnimais, saveLoteAnimal, deleteLoteAnimal, addToast } =
    useErp();

  const [search, setSearch] = useState('');
  const [fazendaFilter, setFazendaFilter] = useState('all');
  const [especieFilter, setEspecieFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<LoteFormState>({
    nome: '',
    fazenda_id: '',
    talhao_id: '',
    safra_id: '',
    especie: 'bovino_corte',
    raca: '',
    quantidade_cabecas: '0',
    peso_medio_kg: '',
    producao_unidade: 'arroba',
    producao_acumulada: '0',
    status: 'ativo',
    observacoes: '',
  });
  const [errors, setErrors] = useState<Partial<Record<keyof LoteFormState, string>>>({});
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LoteAnimal | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fazMap = useMemo(() => new Map(fazendas.map((f) => [f.id, f])), [fazendas]);
  const talMap = useMemo(() => new Map(talhoes.map((t) => [t.id, t])), [talhoes]);
  const safMap = useMemo(() => new Map(safras.map((s) => [s.id, s])), [safras]);

  const talhoesDoForm = useMemo(
    () => talhoes.filter((t) => t.fazenda_id === form.fazenda_id),
    [talhoes, form.fazenda_id],
  );

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    return lotesAnimais.filter((lote) => {
      if (fazendaFilter !== 'all' && lote.fazenda_id !== fazendaFilter) return false;
      if (especieFilter !== 'all' && lote.especie !== especieFilter) return false;
      if (statusFilter !== 'all' && lote.status !== statusFilter) return false;
      if (!q) return true;
      const fazNome = fazMap.get(lote.fazenda_id)?.nome ?? '';
      const talNome = lote.talhao_id ? talMap.get(lote.talhao_id)?.nome ?? '' : '';
      return [lote.nome, lote.raca, ESPECIE_ANIMAL_LABELS[lote.especie], fazNome, talNome].some(
        (v) => normalizeText(v).includes(q),
      );
    });
  }, [lotesAnimais, search, fazendaFilter, especieFilter, statusFilter, fazMap, talMap]);

  const resumo = useMemo(() => {
    const ativos = lotesAnimais.filter((l) => l.status === 'ativo');
    const totalCabecas = ativos.reduce((acc, l) => acc + (l.quantidade_cabecas || 0), 0);
    return { lotesAtivos: ativos.length, totalCabecas };
  }, [lotesAnimais]);

  const openCreate = () => {
    if (fazendas.length === 0) {
      addToast({
        type: 'warning',
        title: 'Cadastre uma propriedade primeiro',
        description: 'Todo lote animal precisa estar vinculado a uma fazenda.',
      });
      return;
    }
    const defaultFazId = fazendas[0]?.id ?? '';
    setForm({
      nome: '',
      fazenda_id: defaultFazId,
      talhao_id: '',
      safra_id: safras.find((s) => s.ativa)?.id ?? '',
      especie: 'bovino_corte',
      raca: '',
      quantidade_cabecas: '1',
      peso_medio_kg: '',
      producao_unidade: 'arroba',
      producao_acumulada: '0',
      status: 'ativo',
      observacoes: '',
    });
    setErrors({});
    setModalOpen(true);
  };

  const openEdit = (item: LoteAnimal) => {
    setForm({
      id: item.id,
      nome: item.nome,
      fazenda_id: item.fazenda_id,
      talhao_id: item.talhao_id ?? '',
      safra_id: item.safra_id ?? '',
      especie: item.especie,
      raca: item.raca ?? '',
      quantidade_cabecas: formatNumericInput(item.quantidade_cabecas),
      peso_medio_kg: formatNumericInput(item.peso_medio_kg),
      producao_unidade: item.producao_unidade,
      producao_acumulada: formatNumericInput(item.producao_acumulada),
      status: item.status,
      observacoes: item.observacoes ?? '',
    });
    setErrors({});
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Partial<Record<keyof LoteFormState, string>> = {};
    if (!form.nome.trim()) nextErrors.nome = 'Informe o nome do lote.';
    if (!form.fazenda_id) nextErrors.fazenda_id = 'Selecione a fazenda.';

    const qtd = parseLocaleNumber(form.quantidade_cabecas);
    if (qtd === null || Number.isNaN(qtd) || qtd < 0 || !Number.isInteger(qtd)) {
      nextErrors.quantidade_cabecas = 'Informe um número inteiro (>= 0).';
    }

    const peso = parseLocaleNumber(form.peso_medio_kg);
    if (peso !== null && (Number.isNaN(peso) || peso < 0)) {
      nextErrors.peso_medio_kg = 'Informe um peso válido (>= 0).';
    }

    const prod = parseLocaleNumber(form.producao_acumulada);
    if (prod === null || Number.isNaN(prod) || prod < 0) {
      nextErrors.producao_acumulada = 'Informe um número válido (>= 0).';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      await saveLoteAnimal({
        id: form.id,
        nome: form.nome.trim(),
        fazenda_id: form.fazenda_id,
        talhao_id: form.talhao_id || null,
        safra_id: form.safra_id || null,
        especie: form.especie,
        raca: nullableString(form.raca),
        quantidade_cabecas: qtd ?? 0,
        peso_medio_kg: peso,
        producao_unidade: form.producao_unidade,
        producao_acumulada: prod ?? 0,
        status: form.status,
        observacoes: nullableString(form.observacoes),
      });
      addToast({
        type: 'success',
        title: form.id ? 'Lote atualizado' : 'Lote cadastrado',
        description: form.nome.trim(),
      });
      setModalOpen(false);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar lote animal',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteLoteAnimal(deleteTarget.id);
      addToast({
        type: 'success',
        title: 'Lote excluído',
        description: deleteTarget.nome,
      });
      setDeleteTarget(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Não foi possível excluir o lote',
        description: err instanceof Error ? err.message : 'Verifique apontamentos vinculados.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      {/* Resumo rápido */}
      <div className="mb-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Card padding="sm">
          <span className="text-xs text-slate-500">Lotes ativos</span>
          <p className="mt-0.5 text-xl font-bold text-slate-900">{resumo.lotesAtivos}</p>
        </Card>
        <Card padding="sm">
          <span className="text-xs text-slate-500">Cabeças em lotes ativos</span>
          <p className="mt-0.5 text-xl font-bold text-agro-700">
            {formatNumber(resumo.totalCabecas, 0)}
          </p>
        </Card>
        <Card padding="sm" className="col-span-2 sm:col-span-1">
          <span className="text-xs text-slate-500">Total de registros</span>
          <p className="mt-0.5 text-xl font-bold text-slate-700">{lotesAnimais.length}</p>
        </Card>
      </div>

      <SearchToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Buscar lote por nome, raça, espécie ou pasto..."
        countLabel={`${filtered.length} de ${lotesAnimais.length}`}
        actionLabel="Novo Lote"
        onAction={openCreate}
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
              value={especieFilter}
              onChange={(e) => setEspecieFilter(e.target.value)}
              aria-label="Filtrar espécie"
              className={filterSelectClass}
            >
              <option value="all">Todas espécies</option>
              {ESPECIE_ANIMAL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filtrar status"
              className={filterSelectClass}
            >
              <option value="all">Todos os status</option>
              {STATUS_LOTE_ANIMAL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Beef className="h-6 w-6" />}
          title={lotesAnimais.length === 0 ? 'Nenhum lote animal cadastrado' : 'Nenhum lote encontrado'}
          description="Cadastre lotes de bovinos, suínos, aves, ovinos ou equinos para apurar custos e produção pecuária."
          action={
            lotesAnimais.length === 0 && fazendas.length > 0 ? (
              <Button onClick={openCreate}>Cadastrar Lote</Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Cards mobile */}
          <div className="space-y-3 md:hidden">
            {filtered.map((lote) => {
              const faz = fazMap.get(lote.fazenda_id);
              const tal = lote.talhao_id ? talMap.get(lote.talhao_id) : undefined;
              const unShort = UNIDADE_PRODUCAO_ANIMAL_SHORT[lote.producao_unidade];
              return (
                <Card key={lote.id} padding="sm" className={lote.status !== 'ativo' ? 'opacity-75' : ''}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900">{lote.nome}</h3>
                      <p className="text-xs text-slate-500">
                        {faz?.nome ?? 'Fazenda'}
                        {tal ? ` • ${tal.nome}` : ''}
                      </p>
                    </div>
                    <Badge variant={STATUS_LOTE_ANIMAL_BADGE[lote.status]} dot>
                      {STATUS_LOTE_ANIMAL_LABELS[lote.status]}
                    </Badge>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge variant={ESPECIE_ANIMAL_BADGE[lote.especie]}>
                      {ESPECIE_ANIMAL_LABELS[lote.especie]}
                    </Badge>
                    {lote.raca && <Badge variant="slate">{lote.raca}</Badge>}
                  </div>

                  <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center">
                    <div>
                      <span className="block text-[10px] uppercase text-slate-500">Cabeças</span>
                      <span className="text-sm font-semibold text-slate-900">
                        {formatNumber(lote.quantidade_cabecas, 0)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase text-slate-500">Peso médio</span>
                      <span className="text-sm font-medium text-slate-700">
                        {lote.peso_medio_kg !== null ? `${formatNumber(lote.peso_medio_kg, 0)} kg` : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase text-slate-500">Produção</span>
                      <span className="text-sm font-semibold text-agro-700">
                        {formatNumber(lote.producao_acumulada, 1)} {unShort}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<Pencil className="h-3.5 w-3.5" />}
                      onClick={() => openEdit(lote)}
                    >
                      Editar
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:bg-red-50 hover:text-red-700"
                      icon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => setDeleteTarget(lote)}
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
                    <th className={tableHeadClass}>Lote / Local</th>
                    <th className={tableHeadClass}>Espécie / Raça</th>
                    <th className={`${tableHeadClass} text-right`}>Cabeças</th>
                    <th className={`${tableHeadClass} text-right`}>Peso médio</th>
                    <th className={`${tableHeadClass} text-right`}>Produção acumulada</th>
                    <th className={tableHeadClass}>Status</th>
                    <th className={`${tableHeadClass} text-right`}>Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filtered.map((lote) => {
                    const faz = fazMap.get(lote.fazenda_id);
                    const tal = lote.talhao_id ? talMap.get(lote.talhao_id) : undefined;
                    const saf = lote.safra_id ? safMap.get(lote.safra_id) : undefined;
                    const unShort = UNIDADE_PRODUCAO_ANIMAL_SHORT[lote.producao_unidade];
                    return (
                      <tr
                        key={lote.id}
                        className={`hover:bg-slate-50/70 transition-colors ${lote.status !== 'ativo' ? 'opacity-70' : ''}`}
                      >
                        <td className={tableCellClass}>
                          <div className="font-medium text-slate-900">{lote.nome}</div>
                          <div className="text-xs text-slate-500">
                            {[faz?.nome, tal?.nome, saf?.nome].filter(Boolean).join(' • ')}
                          </div>
                        </td>
                        <td className={tableCellClass}>
                          <Badge variant={ESPECIE_ANIMAL_BADGE[lote.especie]}>
                            {ESPECIE_ANIMAL_LABELS[lote.especie]}
                          </Badge>
                          {lote.raca && <div className="mt-0.5 text-xs text-slate-500">{lote.raca}</div>}
                        </td>
                        <td className={`${tableCellClass} text-right font-semibold whitespace-nowrap`}>
                          {formatNumber(lote.quantidade_cabecas, 0)} cab
                        </td>
                        <td className={`${tableCellClass} text-right whitespace-nowrap`}>
                          {lote.peso_medio_kg !== null ? `${formatNumber(lote.peso_medio_kg, 1)} kg` : '—'}
                        </td>
                        <td className={`${tableCellClass} text-right font-semibold text-agro-700 whitespace-nowrap`}>
                          {formatNumber(lote.producao_acumulada, 2)} {unShort}
                        </td>
                        <td className={tableCellClass}>
                          <Badge variant={STATUS_LOTE_ANIMAL_BADGE[lote.status]} dot>
                            {STATUS_LOTE_ANIMAL_LABELS[lote.status]}
                          </Badge>
                        </td>
                        <td className={`${tableCellClass} text-right whitespace-nowrap`}>
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={<Pencil className="h-3.5 w-3.5" />}
                              onClick={() => openEdit(lote)}
                              aria-label={`Editar ${lote.nome}`}
                            />
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-red-600 hover:bg-red-50 hover:text-red-700"
                              icon={<Trash2 className="h-3.5 w-3.5" />}
                              onClick={() => setDeleteTarget(lote)}
                              aria-label={`Excluir ${lote.nome}`}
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Editar Lote Animal' : 'Novo Lote Animal'}
        subtitle="Controle de rebanho vinculado a fazenda, pasto e safra."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" form="lote-form" loading={saving}>
              {form.id ? 'Salvar alterações' : 'Cadastrar lote'}
            </Button>
          </>
        }
      >
        <form id="lote-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <Input
            label="Nome do lote *"
            value={form.nome}
            onChange={(e) => setForm({ ...form, nome: e.target.value })}
            error={errors.nome}
            placeholder="Ex.: Lote Nelore Recria 2026"
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Select
              label="Fazenda *"
              value={form.fazenda_id}
              onChange={(e) =>
                setForm({ ...form, fazenda_id: e.target.value, talhao_id: '' })
              }
              error={errors.fazenda_id}
              options={fazendas.map((f) => ({ value: f.id, label: f.nome }))}
              required
            />
            <Select
              label="Talhão / Pasto (opcional)"
              value={form.talhao_id}
              onChange={(e) => setForm({ ...form, talhao_id: e.target.value })}
            >
              <option value="">Sem vínculo de pasto</option>
              {talhoesDoForm.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                </option>
              ))}
            </Select>
            <Select
              label="Safra (opcional)"
              value={form.safra_id}
              onChange={(e) => setForm({ ...form, safra_id: e.target.value })}
            >
              <option value="">Sem vínculo de safra</option>
              {safras.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Select
              label="Espécie *"
              value={form.especie}
              onChange={(e) => {
                const esp = e.target.value as EspecieAnimal;
                setForm({
                  ...form,
                  especie: esp,
                  producao_unidade: form.id ? form.producao_unidade : DEFAULT_UNIDADE_BY_ESPECIE[esp],
                });
              }}
              options={ESPECIE_ANIMAL_OPTIONS}
            />
            <Input
              label="Raça"
              value={form.raca}
              onChange={(e) => setForm({ ...form, raca: e.target.value })}
              placeholder="Ex.: Nelore, Girolando"
            />
            <Select
              label="Status *"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as StatusLoteAnimal })}
              options={STATUS_LOTE_ANIMAL_OPTIONS}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <Input
              label="Qtd. de cabeças *"
              inputMode="numeric"
              value={form.quantidade_cabecas}
              onChange={(e) => setForm({ ...form, quantidade_cabecas: e.target.value })}
              error={errors.quantidade_cabecas}
            />
            <Input
              label="Peso médio (kg)"
              inputMode="decimal"
              value={form.peso_medio_kg}
              onChange={(e) => setForm({ ...form, peso_medio_kg: e.target.value })}
              error={errors.peso_medio_kg}
              placeholder="Opcional"
            />
            <Select
              label="Unidade de produção *"
              value={form.producao_unidade}
              onChange={(e) =>
                setForm({ ...form, producao_unidade: e.target.value as UnidadeProducaoAnimal })
              }
              options={UNIDADE_PRODUCAO_ANIMAL_OPTIONS}
            />
            <Input
              label={`Produção acum. (${UNIDADE_PRODUCAO_ANIMAL_SHORT[form.producao_unidade]})`}
              inputMode="decimal"
              value={form.producao_acumulada}
              onChange={(e) => setForm({ ...form, producao_acumulada: e.target.value })}
              error={errors.producao_acumulada}
            />
          </div>

          <Textarea
            label="Observações"
            value={form.observacoes}
            onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
            placeholder="Manejo nutricional, vacinação, origem dos animais..."
          />
        </form>
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Excluir Lote Animal"
        itemName={deleteTarget?.nome ?? ''}
        warning="Apontamentos ou lançamentos financeiros vinculados a este lote perderão a associação."
        loading={deleting}
      />
    </div>
  );
}
