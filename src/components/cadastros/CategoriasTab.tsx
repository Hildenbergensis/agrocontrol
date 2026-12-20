import React, { useMemo, useState } from 'react';
import {
  CornerDownRight,
  FolderTree,
  Pencil,
  Plus,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { useErp } from '../../contexts/ErpContext';
import type { CategoriaPersonalizada, TipoCategoriaPersonalizada } from '../../types/erp';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from '../ui';
import { ConfirmDeleteModal, normalizeText, nullableString, SearchToolbar, ToggleField } from './shared';

interface CategoriaFormState {
  id?: string;
  nome: string;
  tipo: TipoCategoriaPersonalizada;
  parent_id: string;
  descricao: string;
  ativo: boolean;
}

const EMPTY_FORM: CategoriaFormState = {
  nome: '',
  tipo: 'insumo',
  parent_id: '',
  descricao: '',
  ativo: true,
};

const TIPO_LABELS: Record<TipoCategoriaPersonalizada, string> = {
  insumo: 'Insumos / Estoque',
  despesa: 'Despesas / Contas a Pagar',
  receita: 'Receitas / Contas a Receber',
};

const TIPO_BADGE: Record<TipoCategoriaPersonalizada, 'green' | 'amber' | 'blue'> = {
  insumo: 'green',
  despesa: 'amber',
  receita: 'blue',
};

const TIPO_OPTIONS: Array<{ value: TipoCategoriaPersonalizada; label: string }> = [
  { value: 'insumo', label: 'Insumos / Estoque' },
  { value: 'despesa', label: 'Despesas / Contas a Pagar' },
  { value: 'receita', label: 'Receitas / Contas a Receber' },
];

const MODELO_RURAL_PADRAO: Array<{
  tipo: TipoCategoriaPersonalizada;
  nome: string;
  subcategorias: string[];
}> = [
  {
    tipo: 'insumo',
    nome: 'Insumos Agrícolas',
    subcategorias: ['Adubos e Fertilizantes', 'Defensivos', 'Sementes e Mudas', 'Foliares e Micros'],
  },
  {
    tipo: 'insumo',
    nome: 'Pecuária',
    subcategorias: ['Ração e Suplementos', 'Medicamentos Veterinários'],
  },
  {
    tipo: 'insumo',
    nome: 'Combustível e Peças',
    subcategorias: ['Diesel / Combustível', 'Lubrificantes', 'Peças de Reposição'],
  },
  {
    tipo: 'despesa',
    nome: 'Mão de Obra',
    subcategorias: ['Diaristas', 'Colheita Terceirizada', 'Serviços Terceirizados', 'Tratorista / Operador'],
  },
  {
    tipo: 'despesa',
    nome: 'Máquinas e Logística',
    subcategorias: ['Manutenção de Máquinas', 'Frete e Transporte'],
  },
  {
    tipo: 'despesa',
    nome: 'Operacional e Administrativo',
    subcategorias: ['Energia e Água', 'Arrendamento / Terra', 'Contabilidade / Escritório', 'Taxas e Impostos Rurais'],
  },
  {
    tipo: 'receita',
    nome: 'Vendas da Produção',
    subcategorias: ['Frutas / Hortifruti', 'Grãos', 'Café / Perenes', 'Gado / Leite'],
  },
];

export function CategoriasTab() {
  const {
    categoriasPersonalizadas,
    saveCategoriaPersonalizada,
    deleteCategoriaPersonalizada,
    addToast,
  } = useErp();

  const [search, setSearch] = useState('');
  const [tipoFilter, setTipoFilter] = useState<'all' | TipoCategoriaPersonalizada>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<CategoriaFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CategoriaPersonalizada | null>(null);
  const [deleting, setDeleting] = useState(false);

  const childrenByParent = useMemo(() => {
    const map = new Map<string, CategoriaPersonalizada[]>();
    for (const c of categoriasPersonalizadas) {
      if (!c.parent_id) continue;
      const list = map.get(c.parent_id) ?? [];
      list.push(c);
      map.set(c.parent_id, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    }
    return map;
  }, [categoriasPersonalizadas]);

  const parents = useMemo(() => {
    const q = normalizeText(search);
    return categoriasPersonalizadas
      .filter((c) => !c.parent_id)
      .filter((c) => tipoFilter === 'all' || c.tipo === tipoFilter)
      .filter((c) => {
        if (!q) return true;
        const subs = childrenByParent.get(c.id) ?? [];
        return (
          normalizeText(c.nome).includes(q) ||
          normalizeText(c.descricao).includes(q) ||
          subs.some((s) => normalizeText(s.nome).includes(q))
        );
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [categoriasPersonalizadas, tipoFilter, search, childrenByParent]);

  const availableParentsForModal = useMemo(
    () =>
      categoriasPersonalizadas
        .filter((c) => !c.parent_id && c.tipo === form.tipo && c.id !== form.id)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [categoriasPersonalizadas, form.tipo, form.id],
  );

  const openCreateCategoria = (presetTipo?: TipoCategoriaPersonalizada, presetParentId?: string) => {
    setForm({
      ...EMPTY_FORM,
      tipo: presetTipo ?? (tipoFilter === 'all' ? 'insumo' : tipoFilter),
      parent_id: presetParentId ?? '',
    });
    setModalOpen(true);
  };

  const openEditCategoria = (item: CategoriaPersonalizada) => {
    setForm({
      id: item.id,
      nome: item.nome,
      tipo: item.tipo,
      parent_id: item.parent_id ?? '',
      descricao: item.descricao ?? '',
      ativo: item.ativo,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nome.trim()) {
      addToast({ type: 'error', title: 'Informe o nome da categoria.' });
      return;
    }

    setSaving(true);
    try {
      await saveCategoriaPersonalizada({
        id: form.id,
        nome: form.nome.trim(),
        tipo: form.tipo,
        parent_id: form.parent_id || null,
        descricao: nullableString(form.descricao),
        ativo: form.ativo,
      });
      addToast({
        type: 'success',
        title: form.id
          ? 'Categoria atualizada'
          : form.parent_id
            ? 'Subcategoria cadastrada'
            : 'Categoria cadastrada',
        description: form.nome.trim(),
      });
      setModalOpen(false);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar categoria',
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
      await deleteCategoriaPersonalizada(deleteTarget.id);
      addToast({
        type: 'success',
        title: 'Categoria excluída',
        description: deleteTarget.nome,
      });
      setDeleteTarget(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Não foi possível excluir',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleLoadModeloPadrao = async () => {
    setSeeding(true);
    try {
      let createdCount = 0;
      for (const group of MODELO_RURAL_PADRAO) {
        const existingParent = categoriasPersonalizadas.find(
          (c) => !c.parent_id && c.tipo === group.tipo && normalizeText(c.nome) === normalizeText(group.nome),
        );
        const parent =
          existingParent ??
          (await saveCategoriaPersonalizada({
            nome: group.nome,
            tipo: group.tipo,
            parent_id: null,
            ativo: true,
          }));
        if (!existingParent) createdCount += 1;

        const existingSubs = categoriasPersonalizadas.filter((c) => c.parent_id === parent.id);
        for (const subName of group.subcategorias) {
          const exists = existingSubs.some((s) => normalizeText(s.nome) === normalizeText(subName));
          if (!exists) {
            await saveCategoriaPersonalizada({
              nome: subName,
              tipo: group.tipo,
              parent_id: parent.id,
              ativo: true,
            });
            createdCount += 1;
          }
        }
      }
      addToast({
        type: 'success',
        title: 'Modelo rural carregado',
        description: `${createdCount} categoria(s)/subcategoria(s) criada(s). Você pode editar ou adicionar mais quando quiser.`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao carregar modelo padrão',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filtros por tipo */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1 gap-1">
          {(
            [
              { id: 'all', label: `Todas (${categoriasPersonalizadas.length})` },
              {
                id: 'insumo',
                label: `Insumos (${categoriasPersonalizadas.filter((c) => c.tipo === 'insumo').length})`,
              },
              {
                id: 'despesa',
                label: `Despesas (${categoriasPersonalizadas.filter((c) => c.tipo === 'despesa').length})`,
              },
              {
                id: 'receita',
                label: `Receitas (${categoriasPersonalizadas.filter((c) => c.tipo === 'receita').length})`,
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTipoFilter(item.id)}
              className={`rounded-lg px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors ${
                tipoFilter === item.id
                  ? 'bg-white text-agro-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={seeding}
          icon={<Sparkles className="h-3.5 w-3.5 text-agro-700" />}
          onClick={() => void handleLoadModeloPadrao()}
        >
          Carregar modelo rural padrão
        </Button>
      </div>

      <SearchToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Buscar categoria ou subcategoria (ex.: Adubos, Diaristas, Mão de Obra)..."
        countLabel={`${parents.length} grupo(s)`}
        actionLabel="Nova Categoria"
        onAction={() => openCreateCategoria()}
      />

      {parents.length === 0 ? (
        <EmptyState
          icon={<FolderTree className="h-6 w-6" />}
          title={
            categoriasPersonalizadas.length === 0
              ? 'Nenhuma categoria personalizada cadastrada'
              : 'Nenhuma categoria encontrada'
          }
          description="Organize seus insumos, mão de obra, serviços e receitas em categorias e subcategorias (ex.: Insumos › Adubos, Mão de Obra › Diaristas)."
          action={
            categoriasPersonalizadas.length === 0 ? (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  variant="outline"
                  loading={seeding}
                  icon={<Sparkles className="h-4 w-4" />}
                  onClick={() => void handleLoadModeloPadrao()}
                >
                  Carregar modelo rural padrão
                </Button>
                <Button icon={<Plus className="h-4 w-4" />} onClick={() => openCreateCategoria()}>
                  Criar categoria manualmente
                </Button>
              </div>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {parents.map((cat) => {
            const subs = childrenByParent.get(cat.id) ?? [];
            return (
              <Card key={cat.id} padding="md" className={!cat.ativo ? 'opacity-65' : ''}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Tag className="h-4 w-4 text-agro-700 shrink-0" />
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900">
                        {cat.nome}
                      </h3>
                      <Badge variant={TIPO_BADGE[cat.tipo]}>{TIPO_LABELS[cat.tipo]}</Badge>
                      {!cat.ativo && <Badge variant="slate">Inativa</Badge>}
                    </div>
                    {cat.descricao && (
                      <p className="mt-1 text-xs text-slate-500">{cat.descricao}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Pencil className="h-3.5 w-3.5" />}
                      onClick={() => openEditCategoria(cat)}
                      aria-label={`Editar ${cat.nome}`}
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:bg-red-50 hover:text-red-700"
                      icon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => setDeleteTarget(cat)}
                      aria-label={`Excluir ${cat.nome}`}
                    />
                  </div>
                </div>

                {/* Subcategorias */}
                <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Subcategorias ({subs.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => openCreateCategoria(cat.tipo, cat.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-agro-50 border border-agro-200 px-2 py-0.5 text-[11px] font-semibold text-agro-800 hover:bg-agro-100 transition-colors"
                    >
                      <Plus className="h-3 w-3" />
                      Subcategoria
                    </button>
                  </div>

                  {subs.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">
                      Nenhuma subcategoria vinculada ainda.
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {subs.map((sub) => (
                        <li
                          key={sub.id}
                          className={`flex items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-100 px-2.5 py-1.5 text-xs ${
                            !sub.ativo ? 'opacity-60' : ''
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <CornerDownRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span className="font-medium text-slate-800 truncate">{sub.nome}</span>
                            {!sub.ativo && <Badge variant="slate">Inativa</Badge>}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditCategoria(sub)}
                              title={`Editar ${sub.nome}`}
                              className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(sub)}
                              title={`Excluir ${sub.nome}`}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Criar / Editar Categoria ou Subcategoria */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          form.id
            ? 'Editar Categoria'
            : form.parent_id
              ? 'Nova Subcategoria'
              : 'Nova Categoria'
        }
        subtitle="Use categorias e subcategorias para organizar insumos, mão de obra, serviços e finanças."
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" form="categoria-form" loading={saving}>
              {form.id ? 'Salvar alterações' : 'Cadastrar'}
            </Button>
          </>
        }
      >
        <form id="categoria-form" onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <Select
            label="Onde será usada *"
            value={form.tipo}
            onChange={(e) =>
              setForm({
                ...form,
                tipo: e.target.value as TipoCategoriaPersonalizada,
                parent_id: '',
              })
            }
            options={TIPO_OPTIONS}
          />

          <Select
            label="Categoria pai (opcional — preencha para criar subcategoria)"
            value={form.parent_id}
            onChange={(e) => setForm({ ...form, parent_id: e.target.value })}
            options={[
              { value: '', label: 'Nenhuma (esta é uma Categoria Principal)' },
              ...availableParentsForModal.map((p) => ({
                value: p.id,
                label: p.nome,
              })),
            ]}
          />

          <Input
            label={form.parent_id ? 'Nome da subcategoria *' : 'Nome da categoria *'}
            value={form.nome}
            onChange={(e) => setForm({ ...form, nome: e.target.value })}
            placeholder={
              form.parent_id
                ? 'Ex.: Adubos, Diaristas, Colheita Terceirizada'
                : 'Ex.: Insumos Agrícolas, Mão de Obra'
            }
            required
          />

          <Input
            label="Descrição (opcional)"
            value={form.descricao}
            onChange={(e) => setForm({ ...form, descricao: e.target.value })}
            placeholder="Breve observação de uso..."
          />

          <ToggleField
            id="categoria-ativa"
            label="Categoria ativa"
            checked={form.ativo}
            onChange={(checked) => setForm({ ...form, ativo: checked })}
          />
        </form>
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="Excluir categoria"
        itemName={deleteTarget?.nome ?? ''}
        warning={
          deleteTarget && !deleteTarget.parent_id
            ? 'Todas as subcategorias dentro desta categoria também serão removidas.'
            : undefined
        }
        loading={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
