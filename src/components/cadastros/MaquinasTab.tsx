import React, { useMemo, useState } from 'react';
import { Gauge, Pencil, Tractor, Trash2 } from 'lucide-react';
import { useErp } from '../../contexts/ErpContext';
import { formatCurrencyBRL, formatNumber } from '../../lib/format';
import type { Maquina, StatusMaquina, TipoMaquina } from '../../types/erp';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from '../ui';
import {
  STATUS_MAQUINA_BADGE,
  STATUS_MAQUINA_LABELS,
  STATUS_MAQUINA_OPTIONS,
  TIPO_MAQUINA_LABELS,
  TIPO_MAQUINA_OPTIONS,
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

interface MaquinaFormState {
  id?: string;
  nome: string;
  fazenda_id: string;
  tipo: TipoMaquina;
  marca_modelo: string;
  ano: string;
  placa_serie: string;
  horimetro_atual: string;
  custo_hora_estimado: string;
  status: StatusMaquina;
}

export function MaquinasTab() {
  const { fazendas, maquinas, saveMaquina, deleteMaquina, addToast } = useErp();

  const [search, setSearch] = useState('');
  const [fazendaFilter, setFazendaFilter] = useState('all');
  const [tipoFilter, setTipoFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<MaquinaFormState>({
    nome: '',
    fazenda_id: '',
    tipo: 'trator',
    marca_modelo: '',
    ano: '',
    placa_serie: '',
    horimetro_atual: '0',
    custo_hora_estimado: '0',
    status: 'operacional',
  });
  const [errors, setErrors] = useState<Partial<Record<keyof MaquinaFormState, string>>>({});
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Maquina | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fazMap = useMemo(() => new Map(fazendas.map((f) => [f.id, f])), [fazendas]);

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    return maquinas.filter((m) => {
      if (fazendaFilter !== 'all' && m.fazenda_id !== fazendaFilter) return false;
      if (tipoFilter !== 'all' && m.tipo !== tipoFilter) return false;
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (!q) return true;
      const fazNome = m.fazenda_id ? fazMap.get(m.fazenda_id)?.nome ?? '' : '';
      return [m.nome, m.marca_modelo, m.placa_serie, TIPO_MAQUINA_LABELS[m.tipo], fazNome].some(
        (v) => normalizeText(v).includes(q),
      );
    });
  }, [maquinas, search, fazendaFilter, tipoFilter, statusFilter, fazMap]);

  const resumo = useMemo(() => {
    return {
      operacionais: maquinas.filter((m) => m.status === 'operacional').length,
      manutencao: maquinas.filter((m) => m.status === 'manutencao').length,
      inativas: maquinas.filter((m) => m.status === 'inativo').length,
    };
  }, [maquinas]);

  const openCreate = () => {
    setForm({
      nome: '',
      fazenda_id: fazendas[0]?.id ?? '',
      tipo: 'trator',
      marca_modelo: '',
      ano: '',
      placa_serie: '',
      horimetro_atual: '0',
      custo_hora_estimado: '0',
      status: 'operacional',
    });
    setErrors({});
    setModalOpen(true);
  };

  const openEdit = (item: Maquina) => {
    setForm({
      id: item.id,
      nome: item.nome,
      fazenda_id: item.fazenda_id ?? '',
      tipo: item.tipo,
      marca_modelo: item.marca_modelo ?? '',
      ano: formatNumericInput(item.ano),
      placa_serie: item.placa_serie ?? '',
      horimetro_atual: formatNumericInput(item.horimetro_atual),
      custo_hora_estimado: formatNumericInput(item.custo_hora_estimado),
      status: item.status,
    });
    setErrors({});
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Partial<Record<keyof MaquinaFormState, string>> = {};
    if (!form.nome.trim()) nextErrors.nome = 'Informe o nome da máquina ou equipamento.';

    const ano = parseLocaleNumber(form.ano);
    if (
      ano !== null &&
      (Number.isNaN(ano) || !Number.isInteger(ano) || ano < 1900 || ano > 2100)
    ) {
      nextErrors.ano = 'Informe um ano entre 1900 e 2100.';
    }

    const horimetro = parseLocaleNumber(form.horimetro_atual);
    if (horimetro === null || Number.isNaN(horimetro) || horimetro < 0) {
      nextErrors.horimetro_atual = 'Informe um horímetro válido (>= 0).';
    }

    const custoHora = parseLocaleNumber(form.custo_hora_estimado);
    if (custoHora === null || Number.isNaN(custoHora) || custoHora < 0) {
      nextErrors.custo_hora_estimado = 'Informe um custo/hora válido (>= 0).';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      await saveMaquina({
        id: form.id,
        nome: form.nome.trim(),
        fazenda_id: form.fazenda_id || null,
        tipo: form.tipo,
        marca_modelo: nullableString(form.marca_modelo),
        ano,
        placa_serie: nullableString(form.placa_serie),
        horimetro_atual: horimetro ?? 0,
        custo_hora_estimado: custoHora ?? 0,
        status: form.status,
      });
      addToast({
        type: 'success',
        title: form.id ? 'Equipamento atualizado' : 'Equipamento cadastrado',
        description: form.nome.trim(),
      });
      setModalOpen(false);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar equipamento',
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
      await deleteMaquina(deleteTarget.id);
      addToast({
        type: 'success',
        title: 'Equipamento excluído',
        description: deleteTarget.nome,
      });
      setDeleteTarget(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Não foi possível excluir o equipamento',
        description: err instanceof Error ? err.message : 'Verifique apontamentos vinculados.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      {/* Resumo de status */}
      <div className="mb-4 grid grid-cols-3 gap-3">
        <Card padding="sm">
          <span className="text-xs text-slate-500">Operacionais</span>
          <p className="mt-0.5 text-xl font-bold text-emerald-700">{resumo.operacionais}</p>
        </Card>
        <Card padding="sm">
          <span className="text-xs text-slate-500">Em manutenção</span>
          <p className="mt-0.5 text-xl font-bold text-amber-700">{resumo.manutencao}</p>
        </Card>
        <Card padding="sm">
          <span className="text-xs text-slate-500">Inativas</span>
          <p className="mt-0.5 text-xl font-bold text-slate-500">{resumo.inativas}</p>
        </Card>
      </div>

      <SearchToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Buscar por nome, marca/modelo, placa ou série..."
        countLabel={`${filtered.length} de ${maquinas.length}`}
        actionLabel="Nova Máquina"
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
              value={tipoFilter}
              onChange={(e) => setTipoFilter(e.target.value)}
              aria-label="Filtrar tipo de máquina"
              className={filterSelectClass}
            >
              <option value="all">Todos os tipos</option>
              {TIPO_MAQUINA_OPTIONS.map((opt) => (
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
              {STATUS_MAQUINA_OPTIONS.map((opt) => (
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
          icon={<Tractor className="h-6 w-6" />}
          title={maquinas.length === 0 ? 'Nenhum equipamento cadastrado' : 'Nenhum equipamento encontrado'}
          description="Cadastre tratores, pulverizadores, implementos e caminhões com horímetro e custo/hora."
          action={
            maquinas.length === 0 ? <Button onClick={openCreate}>Cadastrar Máquina</Button> : undefined
          }
        />
      ) : (
        <>
          {/* Cards mobile */}
          <div className="space-y-3 md:hidden">
            {filtered.map((m) => (
              <Card key={m.id} padding="sm" className={m.status === 'inativo' ? 'opacity-70' : ''}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900">{m.nome}</h3>
                    <p className="text-xs text-slate-500">
                      {[m.marca_modelo, m.ano ? String(m.ano) : null].filter(Boolean).join(' • ') ||
                        TIPO_MAQUINA_LABELS[m.tipo]}
                    </p>
                  </div>
                  <Badge variant={STATUS_MAQUINA_BADGE[m.status]} dot>
                    {STATUS_MAQUINA_LABELS[m.status]}
                  </Badge>
                </div>

                <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-slate-600">
                  <Badge variant="slate">{TIPO_MAQUINA_LABELS[m.tipo]}</Badge>
                  {m.placa_serie && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px]">
                      {m.placa_serie}
                    </span>
                  )}
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-center">
                  <div>
                    <span className="flex items-center justify-center gap-1 text-[10px] uppercase text-slate-500">
                      <Gauge className="h-3 w-3" />
                      Horímetro
                    </span>
                    <span className="text-sm font-semibold text-slate-900">
                      {formatNumber(m.horimetro_atual, 1)} h
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-slate-500">Custo / hora</span>
                    <span className="text-sm font-semibold text-agro-700">
                      {formatCurrencyBRL(m.custo_hora_estimado)}/h
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<Pencil className="h-3.5 w-3.5" />}
                    onClick={() => openEdit(m)}
                  >
                    Editar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-red-600 hover:bg-red-50 hover:text-red-700"
                    icon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => setDeleteTarget(m)}
                  >
                    Excluir
                  </Button>
                </div>
              </Card>
            ))}
          </div>

          {/* Tabela desktop */}
          <Card padding="none" className="hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className={tableHeadClass}>Equipamento</th>
                    <th className={tableHeadClass}>Tipo / Fazenda</th>
                    <th className={tableHeadClass}>Placa / Série</th>
                    <th className={`${tableHeadClass} text-right`}>Horímetro</th>
                    <th className={`${tableHeadClass} text-right`}>Custo/hora</th>
                    <th className={tableHeadClass}>Status</th>
                    <th className={`${tableHeadClass} text-right`}>Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filtered.map((m) => (
                    <tr
                      key={m.id}
                      className={`hover:bg-slate-50/70 transition-colors ${m.status === 'inativo' ? 'opacity-65' : ''}`}
                    >
                      <td className={tableCellClass}>
                        <div className="font-medium text-slate-900">{m.nome}</div>
                        <div className="text-xs text-slate-500">
                          {[m.marca_modelo, m.ano ? String(m.ano) : null].filter(Boolean).join(' • ') ||
                            '—'}
                        </div>
                      </td>
                      <td className={tableCellClass}>
                        <div className="text-xs font-medium text-slate-800">
                          {TIPO_MAQUINA_LABELS[m.tipo]}
                        </div>
                        <div className="text-xs text-slate-500">
                          {m.fazenda_id ? fazMap.get(m.fazenda_id)?.nome ?? '—' : 'Todas / Frota geral'}
                        </div>
                      </td>
                      <td className={`${tableCellClass} font-mono text-xs text-slate-600`}>
                        {m.placa_serie || '—'}
                      </td>
                      <td className={`${tableCellClass} text-right whitespace-nowrap font-medium`}>
                        {formatNumber(m.horimetro_atual, 1)} h
                      </td>
                      <td className={`${tableCellClass} text-right whitespace-nowrap font-semibold text-agro-700`}>
                        {formatCurrencyBRL(m.custo_hora_estimado)}/h
                      </td>
                      <td className={tableCellClass}>
                        <Badge variant={STATUS_MAQUINA_BADGE[m.status]} dot>
                          {STATUS_MAQUINA_LABELS[m.status]}
                        </Badge>
                      </td>
                      <td className={`${tableCellClass} text-right whitespace-nowrap`}>
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<Pencil className="h-3.5 w-3.5" />}
                            onClick={() => openEdit(m)}
                            aria-label={`Editar ${m.nome}`}
                          />
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            icon={<Trash2 className="h-3.5 w-3.5" />}
                            onClick={() => setDeleteTarget(m)}
                            aria-label={`Excluir ${m.nome}`}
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Editar Equipamento / Máquina' : 'Novo Equipamento / Máquina'}
        subtitle="O custo/hora estimado é usado automaticamente nos apontamentos de campo."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" form="maquina-form" loading={saving}>
              {form.id ? 'Salvar alterações' : 'Cadastrar equipamento'}
            </Button>
          </>
        }
      >
        <form id="maquina-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Nome / identificação *"
              value={form.nome}
              onChange={(e) => setForm({ ...form, nome: e.target.value })}
              error={errors.nome}
              placeholder="Ex.: Trator Massey 4292"
              required
            />
            <Select
              label="Fazenda (opcional)"
              value={form.fazenda_id}
              onChange={(e) => setForm({ ...form, fazenda_id: e.target.value })}
            >
              <option value="">Uso geral / todas fazendas</option>
              {fazendas.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Select
              label="Tipo *"
              value={form.tipo}
              onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoMaquina })}
              options={TIPO_MAQUINA_OPTIONS}
            />
            <Input
              label="Marca / Modelo"
              value={form.marca_modelo}
              onChange={(e) => setForm({ ...form, marca_modelo: e.target.value })}
              placeholder="Ex.: Massey Ferguson 4292"
            />
            <Input
              label="Ano"
              inputMode="numeric"
              value={form.ano}
              onChange={(e) => setForm({ ...form, ano: e.target.value })}
              error={errors.ano}
              placeholder="Ex.: 2021"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <Input
              label="Placa / Nº de série"
              value={form.placa_serie}
              onChange={(e) => setForm({ ...form, placa_serie: e.target.value })}
              placeholder="ABC-1D23 ou série"
            />
            <Input
              label="Horímetro atual (h) *"
              inputMode="decimal"
              value={form.horimetro_atual}
              onChange={(e) => setForm({ ...form, horimetro_atual: e.target.value })}
              error={errors.horimetro_atual}
            />
            <Input
              label="Custo/hora (R$/h) *"
              inputMode="decimal"
              value={form.custo_hora_estimado}
              onChange={(e) => setForm({ ...form, custo_hora_estimado: e.target.value })}
              error={errors.custo_hora_estimado}
              hint="Diesel + manutenção."
            />
            <Select
              label="Status *"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as StatusMaquina })}
              options={STATUS_MAQUINA_OPTIONS}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Excluir Equipamento"
        itemName={deleteTarget?.nome ?? ''}
        warning="Apontamentos ou lançamentos financeiros vinculados a este equipamento perderão a associação."
        loading={deleting}
      />
    </div>
  );
}
