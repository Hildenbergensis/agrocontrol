import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  FlaskConical,
  Package,
  Pencil,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useErp } from '../../contexts/ErpContext';
import { formatCurrencyBRL, formatNumber } from '../../lib/format';
import type { CategoriaInsumo, Insumo, UnidadeInsumo } from '../../types/erp';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from '../ui';
import {
  CATEGORIA_INSUMO_BADGE,
  CATEGORIA_INSUMO_LABELS,
  CATEGORIA_INSUMO_OPTIONS,
  UNIDADE_INSUMO_LABELS,
  UNIDADE_INSUMO_OPTIONS,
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

interface InsumoFormState {
  id?: string;
  nome: string;
  codigo_interno: string;
  categoria: CategoriaInsumo;
  subcategoria_id: string;
  unidade: UnidadeInsumo;
  estoque_atual: string;
  estoque_minimo: string;
  custo_medio: string;
  principio_ativo: string;
  carencia_dias: string;
  ativo: boolean;
}

const EMPTY_FORM: InsumoFormState = {
  nome: '',
  codigo_interno: '',
  categoria: 'defensivo',
  subcategoria_id: '',
  unidade: 'L',
  estoque_atual: '0',
  estoque_minimo: '0',
  custo_medio: '0',
  principio_ativo: '',
  carencia_dias: '0',
  ativo: true,
};

function getStockStatus(insumo: Insumo): {
  level: 'critico' | 'baixo' | 'ok';
  label: string;
  variant: 'red' | 'amber' | 'green';
} {
  if (insumo.estoque_atual <= 0 || (insumo.estoque_minimo > 0 && insumo.estoque_atual < insumo.estoque_minimo * 0.5)) {
    return { level: 'critico', label: 'Estoque crítico', variant: 'red' };
  }
  if (insumo.estoque_atual <= insumo.estoque_minimo) {
    return { level: 'baixo', label: 'Estoque baixo', variant: 'amber' };
  }
  return { level: 'ok', label: 'Normal', variant: 'green' };
}

export function InsumosTab() {
  const { insumos, categoriasPersonalizadas, saveInsumo, deleteInsumo, addToast } = useErp();

  const subcategoriaInsumoOptions = useMemo(() => {
    const active = categoriasPersonalizadas.filter((c) => c.ativo && c.tipo === 'insumo');
    const parents = active
      .filter((c) => !c.parent_id)
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    const opts: Array<{ value: string; label: string }> = [
      { value: '', label: 'Sem subcategoria personalizada' },
    ];
    for (const p of parents) {
      const subs = active
        .filter((c) => c.parent_id === p.id)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      if (subs.length > 0) {
        for (const s of subs) {
          opts.push({ value: s.id, label: `${p.nome} › ${s.nome}` });
        }
      } else {
        opts.push({ value: p.id, label: p.nome });
      }
    }
    return opts;
  }, [categoriasPersonalizadas]);
  const subcategoriaLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    const byId = new Map(categoriasPersonalizadas.map((c) => [c.id, c]));
    for (const c of categoriasPersonalizadas) {
      if (c.parent_id) {
        const parent = byId.get(c.parent_id);
        map.set(c.id, parent ? `${parent.nome} › ${c.nome}` : c.nome);
      } else {
        map.set(c.id, c.nome);
      }
    }
    return map;
  }, [categoriasPersonalizadas]);

  const [search, setSearch] = useState('');
  const [categoriaFilter, setCategoriaFilter] = useState<string>('all');
  const [subcategoriaFilter, setSubcategoriaFilter] = useState<string>('all');
  const [estoqueFilter, setEstoqueFilter] = useState<'all' | 'criticos' | 'ok'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<InsumoFormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof InsumoFormState, string>>>({});
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Insumo | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    return insumos.filter((item) => {
      if (categoriaFilter !== 'all' && item.categoria !== categoriaFilter) return false;
      if (subcategoriaFilter !== 'all' && (item.subcategoria_id ?? '') !== subcategoriaFilter) {
        return false;
      }
      const status = getStockStatus(item);
      if (estoqueFilter === 'criticos' && status.level === 'ok') return false;
      if (estoqueFilter === 'ok' && status.level !== 'ok') return false;
      if (!q) return true;
      return [
        item.nome,
        item.codigo_interno,
        item.principio_ativo,
        CATEGORIA_INSUMO_LABELS[item.categoria],
        item.subcategoria_id ? subcategoriaLabelMap.get(item.subcategoria_id) : '',
        item.unidade,
      ].some((f) => normalizeText(f).includes(q));
    });
  }, [insumos, search, categoriaFilter, subcategoriaFilter, estoqueFilter, subcategoriaLabelMap]);

  const criticosCount = useMemo(
    () => insumos.filter((i) => i.ativo && i.estoque_atual <= i.estoque_minimo).length,
    [insumos],
  );

  const showAgronomicFields =
    form.categoria === 'defensivo' ||
    form.categoria === 'medicamento_vet' ||
    Boolean(form.principio_ativo.trim()) ||
    Number(form.carencia_dias) > 0;

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setErrors({});
    setModalOpen(true);
  };

  const openEdit = (item: Insumo) => {
    setForm({
      id: item.id,
      nome: item.nome,
      codigo_interno: item.codigo_interno ?? '',
      categoria: item.categoria,
      subcategoria_id: item.subcategoria_id ?? '',
      unidade: item.unidade,
      estoque_atual: formatNumericInput(item.estoque_atual),
      estoque_minimo: formatNumericInput(item.estoque_minimo),
      custo_medio: formatNumericInput(item.custo_medio),
      principio_ativo: item.principio_ativo ?? '',
      carencia_dias: formatNumericInput(item.carencia_dias),
      ativo: item.ativo,
    });
    setErrors({});
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Partial<Record<keyof InsumoFormState, string>> = {};
    if (!form.nome.trim()) nextErrors.nome = 'Informe o nome do produto ou insumo.';

    const estMin = parseLocaleNumber(form.estoque_minimo);
    if (estMin === null || Number.isNaN(estMin) || estMin < 0) {
      nextErrors.estoque_minimo = 'Informe um número maior ou igual a zero.';
    }

    const custoMedio = parseLocaleNumber(form.custo_medio);
    if (!form.id && (custoMedio === null || Number.isNaN(custoMedio) || custoMedio < 0)) {
      nextErrors.custo_medio = 'Informe um custo inicial válido (>= 0).';
    }

    const estAtual = parseLocaleNumber(form.estoque_atual);
    if (!form.id && (estAtual === null || Number.isNaN(estAtual))) {
      nextErrors.estoque_atual = 'Informe um número válido.';
    }

    const carencia = parseLocaleNumber(form.carencia_dias);
    if (
      carencia === null ||
      Number.isNaN(carencia) ||
      carencia < 0 ||
      !Number.isInteger(carencia)
    ) {
      nextErrors.carencia_dias = 'Informe dias inteiros (>= 0).';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      const payload: Partial<Insumo> = {
        id: form.id,
        nome: form.nome.trim(),
        codigo_interno: nullableString(form.codigo_interno),
        categoria: form.categoria,
        subcategoria_id: form.subcategoria_id || null,
        unidade: form.unidade,
        estoque_minimo: estMin ?? 0,
        principio_ativo: nullableString(form.principio_ativo),
        carencia_dias: carencia ?? 0,
        ativo: form.ativo,
      };
      if (!form.id) {
        payload.estoque_atual = estAtual ?? 0;
        payload.custo_medio = custoMedio ?? 0;
      }

      await saveInsumo(payload);
      addToast({
        type: 'success',
        title: form.id ? 'Produto atualizado' : 'Produto cadastrado',
        description: form.nome.trim(),
      });
      setModalOpen(false);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar produto/insumo',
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
      await deleteInsumo(deleteTarget.id);
      addToast({
        type: 'success',
        title: 'Produto excluído',
        description: deleteTarget.nome,
      });
      setDeleteTarget(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Não foi possível excluir',
        description:
          err instanceof Error
            ? err.message
            : 'Verifique se o item já foi movimentado em notas ou apontamentos.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      {criticosCount > 0 && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs sm:text-sm text-amber-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>{criticosCount}</strong> item(ns) ativo(s) com estoque baixo ou crítico.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setEstoqueFilter(estoqueFilter === 'criticos' ? 'all' : 'criticos')}
            className="text-xs font-semibold text-amber-900 underline shrink-0"
          >
            {estoqueFilter === 'criticos' ? 'Mostrar todos' : 'Ver críticos'}
          </button>
        </div>
      )}

      <SearchToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Buscar por nome, código ou princípio ativo..."
        countLabel={`${filtered.length} de ${insumos.length}`}
        actionLabel="Novo Produto"
        onAction={openCreate}
        filters={
          <>
            <select
              value={categoriaFilter}
              onChange={(e) => setCategoriaFilter(e.target.value)}
              aria-label="Filtrar tipo de insumo"
              className={filterSelectClass}
            >
              <option value="all">Todos os tipos</option>
              {CATEGORIA_INSUMO_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {subcategoriaInsumoOptions.length > 1 && (
              <select
                value={subcategoriaFilter}
                onChange={(e) => setSubcategoriaFilter(e.target.value)}
                aria-label="Filtrar subcategoria personalizada"
                className={filterSelectClass}
              >
                <option value="all">Todas subcategorias</option>
                {subcategoriaInsumoOptions
                  .filter((o) => o.value)
                  .map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
              </select>
            )}
            <select
              value={estoqueFilter}
              onChange={(e) => setEstoqueFilter(e.target.value as 'all' | 'criticos' | 'ok')}
              aria-label="Filtrar nível de estoque"
              className={filterSelectClass}
            >
              <option value="all">Todo o estoque</option>
              <option value="criticos">Baixo / Crítico</option>
              <option value="ok">Estoque normal</option>
            </select>
          </>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Package className="h-6 w-6" />}
          title={insumos.length === 0 ? 'Nenhum produto ou insumo cadastrado' : 'Nenhum resultado encontrado'}
          description={
            insumos.length === 0
              ? 'Cadastre defensivos, adubos, sementes, rações, medicamentos e combustíveis com estoque mínimo.'
              : 'Ajuste os filtros ou a busca textual.'
          }
          action={
            insumos.length === 0 ? <Button onClick={openCreate}>Cadastrar Produto</Button> : undefined
          }
        />
      ) : (
        <>
          {/* Cards mobile */}
          <div className="space-y-3 md:hidden">
            {filtered.map((item) => {
              const stock = getStockStatus(item);
              const unit = UNIDADE_INSUMO_LABELS[item.unidade];
              return (
                <Card key={item.id} padding="sm" className={!item.ativo ? 'opacity-70' : ''}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900">{item.nome}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge variant={CATEGORIA_INSUMO_BADGE[item.categoria]}>
                          {CATEGORIA_INSUMO_LABELS[item.categoria]}
                        </Badge>
                        {item.codigo_interno && (
                          <span className="text-[11px] font-mono text-slate-500">
                            {item.codigo_interno}
                          </span>
                        )}
                      </div>
                    </div>
                    <Badge variant={stock.variant} dot>
                      {stock.label}
                    </Badge>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center">
                    <div>
                      <span className="block text-[10px] uppercase tracking-wide text-slate-500">
                        Saldo
                      </span>
                      <span
                        className={`text-sm font-semibold ${
                          stock.level === 'critico'
                            ? 'text-red-700'
                            : stock.level === 'baixo'
                              ? 'text-amber-700'
                              : 'text-slate-900'
                        }`}
                      >
                        {formatNumber(item.estoque_atual, item.estoque_atual % 1 === 0 ? 0 : 2)} {unit}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase tracking-wide text-slate-500">
                        Mínimo
                      </span>
                      <span className="text-sm font-medium text-slate-700">
                        {formatNumber(item.estoque_minimo, item.estoque_minimo % 1 === 0 ? 0 : 2)} {unit}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase tracking-wide text-slate-500">
                        Custo médio
                      </span>
                      <span className="text-sm font-medium text-slate-700">
                        {formatCurrencyBRL(item.custo_medio)}
                      </span>
                    </div>
                  </div>

                  {(item.principio_ativo || item.carencia_dias > 0) && (
                    <div className="mt-2.5 flex flex-wrap gap-2 text-xs text-slate-600">
                      {item.principio_ativo && (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5">
                          <FlaskConical className="h-3 w-3 text-slate-500" />
                          {item.principio_ativo}
                        </span>
                      )}
                      {item.carencia_dias > 0 && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-amber-800">
                          <ShieldAlert className="h-3 w-3" />
                          Carência: {item.carencia_dias} dia(s)
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<Pencil className="h-3.5 w-3.5" />}
                      onClick={() => openEdit(item)}
                    >
                      Editar
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:bg-red-50 hover:text-red-700"
                      icon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => setDeleteTarget(item)}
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
                    <th className={tableHeadClass}>Produto / Insumo</th>
                    <th className={tableHeadClass}>Categoria</th>
                    <th className={tableHeadClass}>Princípio ativo / Carência</th>
                    <th className={`${tableHeadClass} text-right`}>Saldo / Mín.</th>
                    <th className={`${tableHeadClass} text-right`}>Custo médio</th>
                    <th className={tableHeadClass}>Situação</th>
                    <th className={`${tableHeadClass} text-right`}>Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filtered.map((item) => {
                    const stock = getStockStatus(item);
                    const unit = UNIDADE_INSUMO_LABELS[item.unidade];
                    return (
                      <tr
                        key={item.id}
                        className={`hover:bg-slate-50/70 transition-colors ${!item.ativo ? 'opacity-65' : ''}`}
                      >
                        <td className={tableCellClass}>
                          <div className="font-medium text-slate-900">{item.nome}</div>
                          <div className="text-xs text-slate-500">
                            {item.codigo_interno ? `Cód.: ${item.codigo_interno} • ` : ''}
                            Unid.: {unit}
                          </div>
                        </td>
                        <td className={tableCellClass}>
                          <div className="space-y-1">
                            <Badge variant={CATEGORIA_INSUMO_BADGE[item.categoria]}>
                              {CATEGORIA_INSUMO_LABELS[item.categoria]}
                            </Badge>
                            {item.subcategoria_id && subcategoriaLabelMap.get(item.subcategoria_id) && (
                              <div className="text-[11px] text-slate-500">
                                {subcategoriaLabelMap.get(item.subcategoria_id)}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className={tableCellClass}>
                          {item.principio_ativo || item.carencia_dias > 0 ? (
                            <div className="space-y-0.5 text-xs">
                              {item.principio_ativo && (
                                <div className="text-slate-700">{item.principio_ativo}</div>
                              )}
                              {item.carencia_dias > 0 && (
                                <div className="inline-flex items-center gap-1 text-amber-700 font-medium">
                                  <ShieldAlert className="h-3 w-3" />
                                  Carência {item.carencia_dias}d
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className={`${tableCellClass} text-right whitespace-nowrap`}>
                          <div
                            className={`font-semibold ${
                              stock.level === 'critico'
                                ? 'text-red-700'
                                : stock.level === 'baixo'
                                  ? 'text-amber-700'
                                  : 'text-slate-900'
                            }`}
                          >
                            {formatNumber(item.estoque_atual, item.estoque_atual % 1 === 0 ? 0 : 2)}{' '}
                            {unit}
                          </div>
                          <div className="text-xs text-slate-500">
                            Mín.: {formatNumber(item.estoque_minimo, item.estoque_minimo % 1 === 0 ? 0 : 2)}{' '}
                            {unit}
                          </div>
                        </td>
                        <td className={`${tableCellClass} text-right whitespace-nowrap font-medium`}>
                          {formatCurrencyBRL(item.custo_medio)}
                          <span className="text-xs font-normal text-slate-400">/{unit}</span>
                        </td>
                        <td className={tableCellClass}>
                          <div className="flex flex-col gap-1 items-start">
                            <Badge variant={stock.variant} dot>
                              {stock.label}
                            </Badge>
                            {!item.ativo && <Badge variant="slate">Inativo</Badge>}
                          </div>
                        </td>
                        <td className={`${tableCellClass} text-right whitespace-nowrap`}>
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={<Pencil className="h-3.5 w-3.5" />}
                              onClick={() => openEdit(item)}
                              aria-label={`Editar ${item.nome}`}
                            />
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-red-600 hover:bg-red-50 hover:text-red-700"
                              icon={<Trash2 className="h-3.5 w-3.5" />}
                              onClick={() => setDeleteTarget(item)}
                              aria-label={`Excluir ${item.nome}`}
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
        title={form.id ? 'Editar Produto / Insumo' : 'Novo Produto / Insumo'}
        subtitle={
          form.id
            ? 'O custo médio ponderado e saldo são atualizados automaticamente por NF-e e apontamentos.'
            : 'Defina unidade, estoque mínimo e informações técnicas do produto.'
        }
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" form="insumo-form" loading={saving}>
              {form.id ? 'Salvar alterações' : 'Cadastrar produto'}
            </Button>
          </>
        }
      >
        <form id="insumo-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <Input
                label="Nome do produto / insumo *"
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
                error={errors.nome}
                placeholder="Ex.: Glifosato 480 g/L"
                required
              />
            </div>
            <Input
              label="Código interno"
              value={form.codigo_interno}
              onChange={(e) => setForm({ ...form, codigo_interno: e.target.value })}
              placeholder="Ex.: DEF-001"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Categoria *"
              value={form.categoria}
              onChange={(e) => setForm({ ...form, categoria: e.target.value as CategoriaInsumo })}
              options={CATEGORIA_INSUMO_OPTIONS}
            />
            <Select
              label="Unidade de medida *"
              value={form.unidade}
              onChange={(e) => setForm({ ...form, unidade: e.target.value as UnidadeInsumo })}
              options={UNIDADE_INSUMO_OPTIONS}
            />
          </div>

          <Select
            label="Subcategoria / Grupo personalizado (opcional)"
            value={form.subcategoria_id}
            onChange={(e) => setForm({ ...form, subcategoria_id: e.target.value })}
            options={subcategoriaInsumoOptions}
            hint={
              subcategoriaInsumoOptions.length <= 1
                ? 'Cadastre grupos e subcategorias na aba Cadastros → Categorias.'
                : 'Agrupamento criado na aba Cadastros → Categorias.'
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Estoque mínimo *"
              inputMode="decimal"
              value={form.estoque_minimo}
              onChange={(e) => setForm({ ...form, estoque_minimo: e.target.value })}
              error={errors.estoque_minimo}
              hint="Alerta visual abaixo deste nível."
            />
            <Input
              label={form.id ? 'Saldo atual (somente leitura)' : 'Saldo inicial'}
              inputMode="decimal"
              value={form.estoque_atual}
              onChange={(e) => setForm({ ...form, estoque_atual: e.target.value })}
              error={errors.estoque_atual}
              disabled={Boolean(form.id)}
              hint={form.id ? 'Ajuste no módulo de Estoque.' : 'Opcional (padrão: 0).'}
            />
            <Input
              label={form.id ? 'Custo médio (somente leitura)' : 'Custo médio inicial (R$)'}
              inputMode="decimal"
              value={form.custo_medio}
              onChange={(e) => setForm({ ...form, custo_medio: e.target.value })}
              error={errors.custo_medio}
              disabled={Boolean(form.id)}
              hint={form.id ? 'Recalculado na entrada de NF.' : 'Valor unitário inicial.'}
            />
          </div>

          <div
            className={`rounded-xl border p-3.5 space-y-3 ${
              showAgronomicFields
                ? 'border-amber-200 bg-amber-50/50'
                : 'border-slate-200 bg-slate-50/50'
            }`}
          >
            <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <FlaskConical className="h-3.5 w-3.5 text-agro-700" />
              Informações técnicas
              {(form.categoria === 'defensivo' || form.categoria === 'medicamento_vet') && (
                <Badge variant="amber">Recomendado</Badge>
              )}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <Input
                  label="Princípio ativo"
                  value={form.principio_ativo}
                  onChange={(e) => setForm({ ...form, principio_ativo: e.target.value })}
                  placeholder="Ex.: Glifosato, Ivermectina 1%..."
                />
              </div>
              <Input
                label="Carência (dias)"
                inputMode="numeric"
                value={form.carencia_dias}
                onChange={(e) => setForm({ ...form, carencia_dias: e.target.value })}
                error={errors.carencia_dias}
                hint="Intervalo de segurança."
              />
            </div>
          </div>

          <ToggleField
            id="insumo-ativo"
            label="Produto ativo"
            description="Produtos inativos não geram alerta de estoque crítico."
            checked={form.ativo}
            onChange={(checked) => setForm({ ...form, ativo: checked })}
          />
        </form>
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Excluir Produto / Insumo"
        itemName={deleteTarget?.nome ?? ''}
        warning="Se houver movimentações de estoque, notas fiscais ou apontamentos vinculados, a exclusão poderá ser bloqueada."
        loading={deleting}
      />
    </div>
  );
}
