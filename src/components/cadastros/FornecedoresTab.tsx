import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Copy,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Trash2,
  Truck,
} from 'lucide-react';
import { useErp } from '../../contexts/ErpContext';
import type { Fornecedor } from '../../types/erp';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '../ui';
import { CATEGORIA_FORNECEDOR_SUGESTOES, UF_OPTIONS } from './labels';
import {
  ConfirmDeleteModal,
  filterSelectClass,
  isValidEmail,
  normalizeText,
  nullableString,
  SearchToolbar,
  tableCellClass,
  tableHeadClass,
  ToggleField,
} from './shared';

interface FornecedorFormState {
  id?: string;
  nome_razao_social: string;
  nome_fantasia: string;
  cpf_cnpj: string;
  email: string;
  telefone: string;
  cidade: string;
  uf: string;
  categoria: string;
  observacoes: string;
  ativo: boolean;
}

const EMPTY_FORM: FornecedorFormState = {
  nome_razao_social: '',
  nome_fantasia: '',
  cpf_cnpj: '',
  email: '',
  telefone: '',
  cidade: '',
  uf: 'SP',
  categoria: '',
  observacoes: '',
  ativo: true,
};

export function FornecedoresTab() {
  const { fornecedores, saveFornecedor, deleteFornecedor, addToast } = useErp();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ativos' | 'inativos'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FornecedorFormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof FornecedorFormState, string>>>({});
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Fornecedor | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    return fornecedores.filter((f) => {
      if (statusFilter === 'ativos' && !f.ativo) return false;
      if (statusFilter === 'inativos' && f.ativo) return false;
      if (!q) return true;
      return [
        f.nome_razao_social,
        f.nome_fantasia,
        f.cpf_cnpj,
        f.email,
        f.telefone,
        f.cidade,
        f.uf,
        f.categoria,
      ].some((field) => normalizeText(field).includes(q));
    });
  }, [fornecedores, search, statusFilter]);

  const semEmailCount = useMemo(
    () => fornecedores.filter((f) => f.ativo && !f.email).length,
    [fornecedores],
  );

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setErrors({});
    setModalOpen(true);
  };

  const openEdit = (item: Fornecedor) => {
    setForm({
      id: item.id,
      nome_razao_social: item.nome_razao_social,
      nome_fantasia: item.nome_fantasia ?? '',
      cpf_cnpj: item.cpf_cnpj ?? '',
      email: item.email ?? '',
      telefone: item.telefone ?? '',
      cidade: item.cidade ?? '',
      uf: item.uf ?? '',
      categoria: item.categoria ?? '',
      observacoes: item.observacoes ?? '',
      ativo: item.ativo,
    });
    setErrors({});
    setModalOpen(true);
  };

  const copyEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      addToast({ type: 'info', title: 'E-mail copiado', description: email });
    } catch {
      addToast({ type: 'warning', title: 'Não foi possível copiar o e-mail' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Partial<Record<keyof FornecedorFormState, string>> = {};
    if (!form.nome_razao_social.trim()) {
      nextErrors.nome_razao_social = 'Informe a razão social ou nome do fornecedor.';
    }
    if (form.email.trim() && !isValidEmail(form.email)) {
      nextErrors.email = 'Informe um endereço de e-mail válido.';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      await saveFornecedor({
        id: form.id,
        nome_razao_social: form.nome_razao_social.trim(),
        nome_fantasia: nullableString(form.nome_fantasia),
        cpf_cnpj: nullableString(form.cpf_cnpj),
        email: nullableString(form.email),
        telefone: nullableString(form.telefone),
        cidade: nullableString(form.cidade),
        uf: nullableString(form.uf.toUpperCase()),
        categoria: nullableString(form.categoria),
        observacoes: nullableString(form.observacoes),
        ativo: form.ativo,
      });
      addToast({
        type: 'success',
        title: form.id ? 'Fornecedor atualizado' : 'Fornecedor cadastrado',
        description: form.nome_razao_social.trim(),
      });
      setModalOpen(false);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar fornecedor',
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
      await deleteFornecedor(deleteTarget.id);
      addToast({
        type: 'success',
        title: 'Fornecedor excluído',
        description: deleteTarget.nome_razao_social,
      });
      setDeleteTarget(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Não foi possível excluir',
        description:
          err instanceof Error
            ? err.message
            : 'Verifique se existem cotações, NFs ou lançamentos vinculados.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      {semEmailCount > 0 && (
        <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs sm:text-sm text-amber-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            <strong>{semEmailCount}</strong> fornecedor(es) ativo(s) sem e-mail cadastrado. O e-mail
            é utilizado para envio direto de cotações e pedidos de compra.
          </span>
        </div>
      )}

      <SearchToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Buscar por nome, e-mail, CNPJ, cidade ou categoria..."
        countLabel={`${filtered.length} de ${fornecedores.length}`}
        actionLabel="Novo Fornecedor"
        onAction={openCreate}
        filters={
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'ativos' | 'inativos')}
            aria-label="Filtrar status"
            className={filterSelectClass}
          >
            <option value="all">Todos os status</option>
            <option value="ativos">Ativos</option>
            <option value="inativos">Inativos</option>
          </select>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Truck className="h-6 w-6" />}
          title={fornecedores.length === 0 ? 'Nenhum fornecedor cadastrado' : 'Nenhum resultado encontrado'}
          description={
            fornecedores.length === 0
              ? 'Cadastre cooperativas, revendas e prestadores com e-mail para enviar cotações e pedidos.'
              : 'Tente ajustar os termos de busca ou o filtro de status.'
          }
          action={
            fornecedores.length === 0 ? (
              <Button onClick={openCreate}>Cadastrar Fornecedor</Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Cards mobile */}
          <div className="space-y-3 md:hidden">
            {filtered.map((f) => (
              <Card key={f.id} padding="sm" className={!f.ativo ? 'opacity-70' : ''}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 truncate">
                      {f.nome_razao_social}
                    </h3>
                    {f.nome_fantasia && (
                      <p className="text-xs text-slate-500 truncate">{f.nome_fantasia}</p>
                    )}
                  </div>
                  <Badge variant={f.ativo ? 'green' : 'slate'} dot>
                    {f.ativo ? 'Ativo' : 'Inativo'}
                  </Badge>
                </div>

                {/* E-mail em destaque para cotações/pedidos */}
                <div className="mt-2.5">
                  {f.email ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-agro-200 bg-agro-50 px-3 py-2">
                      <a
                        href={`mailto:${f.email}`}
                        className="flex items-center gap-2 text-xs font-medium text-agro-800 min-w-0 truncate hover:underline"
                      >
                        <Mail className="h-3.5 w-3.5 shrink-0 text-agro-700" />
                        <span className="truncate">{f.email}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => void copyEmail(f.email!)}
                        aria-label="Copiar e-mail"
                        className="rounded p-1 text-agro-700 hover:bg-agro-100"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Sem e-mail para cotações</span>
                    </div>
                  )}
                </div>

                <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                  {f.categoria && <Badge variant="blue">{f.categoria}</Badge>}
                  {f.telefone && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3 w-3 text-slate-400" />
                      {f.telefone}
                    </span>
                  )}
                  {(f.cidade || f.uf) && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-slate-400" />
                      {[f.cidade, f.uf].filter(Boolean).join('/')}
                    </span>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<Pencil className="h-3.5 w-3.5" />}
                    onClick={() => openEdit(f)}
                  >
                    Editar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-red-600 hover:bg-red-50 hover:text-red-700"
                    icon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => setDeleteTarget(f)}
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
                    <th className={tableHeadClass}>Fornecedor</th>
                    <th className={tableHeadClass}>E-mail (Cotações)</th>
                    <th className={tableHeadClass}>Contato / Local</th>
                    <th className={tableHeadClass}>Categoria</th>
                    <th className={tableHeadClass}>Status</th>
                    <th className={`${tableHeadClass} text-right`}>Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filtered.map((f) => (
                    <tr
                      key={f.id}
                      className={`hover:bg-slate-50/70 transition-colors ${!f.ativo ? 'opacity-65' : ''}`}
                    >
                      <td className={tableCellClass}>
                        <div className="font-medium text-slate-900">{f.nome_razao_social}</div>
                        <div className="text-xs text-slate-500">
                          {[f.nome_fantasia, f.cpf_cnpj].filter(Boolean).join(' • ') || '—'}
                        </div>
                      </td>
                      <td className={tableCellClass}>
                        {f.email ? (
                          <div className="inline-flex items-center gap-1.5 rounded-lg border border-agro-200 bg-agro-50 px-2.5 py-1 text-xs font-medium text-agro-800 max-w-[260px]">
                            <Mail className="h-3.5 w-3.5 shrink-0 text-agro-700" />
                            <a href={`mailto:${f.email}`} className="truncate hover:underline">
                              {f.email}
                            </a>
                            <button
                              type="button"
                              onClick={() => void copyEmail(f.email!)}
                              title="Copiar e-mail"
                              className="rounded p-0.5 text-agro-700 hover:bg-agro-100 shrink-0"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                          </div>
                        ) : (
                          <Badge variant="amber">
                            <AlertCircle className="h-3 w-3" />
                            Sem e-mail
                          </Badge>
                        )}
                      </td>
                      <td className={tableCellClass}>
                        <div className="text-xs text-slate-700">{f.telefone || '—'}</div>
                        <div className="text-xs text-slate-500">
                          {[f.cidade, f.uf].filter(Boolean).join('/') || '—'}
                        </div>
                      </td>
                      <td className={tableCellClass}>
                        {f.categoria ? <Badge variant="blue">{f.categoria}</Badge> : '—'}
                      </td>
                      <td className={tableCellClass}>
                        <Badge variant={f.ativo ? 'green' : 'slate'} dot>
                          {f.ativo ? 'Ativo' : 'Inativo'}
                        </Badge>
                      </td>
                      <td className={`${tableCellClass} text-right whitespace-nowrap`}>
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<Pencil className="h-3.5 w-3.5" />}
                            onClick={() => openEdit(f)}
                            aria-label={`Editar ${f.nome_razao_social}`}
                          />
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            icon={<Trash2 className="h-3.5 w-3.5" />}
                            onClick={() => setDeleteTarget(f)}
                            aria-label={`Excluir ${f.nome_razao_social}`}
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
        title={form.id ? 'Editar Fornecedor' : 'Novo Fornecedor'}
        subtitle="Cadastre o e-mail comercial para envio direto de cotações e pedidos."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" form="fornecedor-form" loading={saving}>
              {form.id ? 'Salvar alterações' : 'Cadastrar fornecedor'}
            </Button>
          </>
        }
      >
        <form id="fornecedor-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Input
                label="Razão Social / Nome *"
                value={form.nome_razao_social}
                onChange={(e) => setForm({ ...form, nome_razao_social: e.target.value })}
                error={errors.nome_razao_social}
                placeholder="Ex.: Cooperativa Agrícola Vale do Rio Ltda"
                required
              />
            </div>
            <Input
              label="Nome Fantasia"
              value={form.nome_fantasia}
              onChange={(e) => setForm({ ...form, nome_fantasia: e.target.value })}
              placeholder="Ex.: CoopVale"
            />
            <Input
              label="CPF / CNPJ"
              value={form.cpf_cnpj}
              onChange={(e) => setForm({ ...form, cpf_cnpj: e.target.value })}
              placeholder="00.000.000/0001-00"
            />
          </div>

          <div className="rounded-xl border border-agro-200 bg-agro-50/70 p-3.5">
            <Input
              label="E-mail comercial (usado nas cotações e pedidos)"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              error={errors.email}
              placeholder="vendas@fornecedor.com.br"
              hint="Este endereço será preenchido automaticamente ao enviar cotações/pedidos."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Telefone / WhatsApp"
              value={form.telefone}
              onChange={(e) => setForm({ ...form, telefone: e.target.value })}
              placeholder="(19) 99999-0000"
            />
            <Input
              label="Cidade"
              value={form.cidade}
              onChange={(e) => setForm({ ...form, cidade: e.target.value })}
              placeholder="Piracicaba"
            />
            <Select
              label="UF"
              value={form.uf}
              onChange={(e) => setForm({ ...form, uf: e.target.value })}
            >
              <option value="">Selecione</option>
              {UF_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Input
              label="Categoria"
              list="categorias-fornecedor-list"
              value={form.categoria}
              onChange={(e) => setForm({ ...form, categoria: e.target.value })}
              placeholder="Ex.: Insumos Agrícolas"
            />
            <datalist id="categorias-fornecedor-list">
              {CATEGORIA_FORNECEDOR_SUGESTOES.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>

          <Textarea
            label="Observações"
            value={form.observacoes}
            onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
            placeholder="Prazo de entrega, vendedor responsável, condições de pagamento..."
          />

          <ToggleField
            id="fornecedor-ativo"
            label="Fornecedor ativo"
            description="Fornecedores inativos não aparecem em destaque nas novas compras."
            checked={form.ativo}
            onChange={(checked) => setForm({ ...form, ativo: checked })}
          />
        </form>
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Excluir Fornecedor"
        itemName={deleteTarget?.nome_razao_social ?? ''}
        warning="Se houver cotações ou notas fiscais vinculadas a este fornecedor, a exclusão poderá ser bloqueada."
        loading={deleting}
      />
    </div>
  );
}
