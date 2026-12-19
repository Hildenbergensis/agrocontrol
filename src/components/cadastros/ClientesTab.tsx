import React, { useMemo, useState } from 'react';
import { Mail, MapPin, Pencil, Phone, Trash2, Users } from 'lucide-react';
import { useErp } from '../../contexts/ErpContext';
import type { Cliente } from '../../types/erp';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '../ui';
import { TIPO_CLIENTE_SUGESTOES, UF_OPTIONS } from './labels';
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

interface ClienteFormState {
  id?: string;
  nome_razao_social: string;
  cpf_cnpj: string;
  inscricao_estadual: string;
  email: string;
  telefone: string;
  cidade: string;
  uf: string;
  tipo: string;
  observacoes: string;
  ativo: boolean;
}

const EMPTY_FORM: ClienteFormState = {
  nome_razao_social: '',
  cpf_cnpj: '',
  inscricao_estadual: '',
  email: '',
  telefone: '',
  cidade: '',
  uf: 'SP',
  tipo: '',
  observacoes: '',
  ativo: true,
};

export function ClientesTab() {
  const { clientes, saveCliente, deleteCliente, addToast } = useErp();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ativos' | 'inativos'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ClienteFormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof ClienteFormState, string>>>({});
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Cliente | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    return clientes.filter((c) => {
      if (statusFilter === 'ativos' && !c.ativo) return false;
      if (statusFilter === 'inativos' && c.ativo) return false;
      if (!q) return true;
      return [
        c.nome_razao_social,
        c.cpf_cnpj,
        c.inscricao_estadual,
        c.email,
        c.telefone,
        c.cidade,
        c.uf,
        c.tipo,
      ].some((field) => normalizeText(field).includes(q));
    });
  }, [clientes, search, statusFilter]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setErrors({});
    setModalOpen(true);
  };

  const openEdit = (item: Cliente) => {
    setForm({
      id: item.id,
      nome_razao_social: item.nome_razao_social,
      cpf_cnpj: item.cpf_cnpj ?? '',
      inscricao_estadual: item.inscricao_estadual ?? '',
      email: item.email ?? '',
      telefone: item.telefone ?? '',
      cidade: item.cidade ?? '',
      uf: item.uf ?? '',
      tipo: item.tipo ?? '',
      observacoes: item.observacoes ?? '',
      ativo: item.ativo,
    });
    setErrors({});
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Partial<Record<keyof ClienteFormState, string>> = {};
    if (!form.nome_razao_social.trim()) {
      nextErrors.nome_razao_social = 'Informe a razão social ou nome do cliente.';
    }
    if (form.email.trim() && !isValidEmail(form.email)) {
      nextErrors.email = 'Informe um endereço de e-mail válido.';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      await saveCliente({
        id: form.id,
        nome_razao_social: form.nome_razao_social.trim(),
        cpf_cnpj: nullableString(form.cpf_cnpj),
        inscricao_estadual: nullableString(form.inscricao_estadual),
        email: nullableString(form.email),
        telefone: nullableString(form.telefone),
        cidade: nullableString(form.cidade),
        uf: nullableString(form.uf.toUpperCase()),
        tipo: nullableString(form.tipo),
        observacoes: nullableString(form.observacoes),
        ativo: form.ativo,
      });
      addToast({
        type: 'success',
        title: form.id ? 'Cliente atualizado' : 'Cliente cadastrado',
        description: form.nome_razao_social.trim(),
      });
      setModalOpen(false);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar cliente',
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
      await deleteCliente(deleteTarget.id);
      addToast({
        type: 'success',
        title: 'Cliente excluído',
        description: deleteTarget.nome_razao_social,
      });
      setDeleteTarget(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Não foi possível excluir',
        description: err instanceof Error ? err.message : 'Verifique vínculos financeiros.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <SearchToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Buscar por nome, CPF/CNPJ, IE, cidade ou tipo..."
        countLabel={`${filtered.length} de ${clientes.length}`}
        actionLabel="Novo Cliente"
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
          icon={<Users className="h-6 w-6" />}
          title={clientes.length === 0 ? 'Nenhum cliente cadastrado' : 'Nenhum resultado encontrado'}
          description={
            clientes.length === 0
              ? 'Cadastre compradores de grãos, leite, gado ou hortifruti para vincular às contas a receber e NFs emitidas.'
              : 'Tente ajustar os termos de busca ou o filtro.'
          }
          action={
            clientes.length === 0 ? <Button onClick={openCreate}>Cadastrar Cliente</Button> : undefined
          }
        />
      ) : (
        <>
          {/* Cards mobile */}
          <div className="space-y-3 md:hidden">
            {filtered.map((c) => (
              <Card key={c.id} padding="sm" className={!c.ativo ? 'opacity-70' : ''}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 truncate">
                      {c.nome_razao_social}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {[c.cpf_cnpj, c.inscricao_estadual ? `IE: ${c.inscricao_estadual}` : null]
                        .filter(Boolean)
                        .join(' • ') || 'Sem documento'}
                    </p>
                  </div>
                  <Badge variant={c.ativo ? 'green' : 'slate'} dot>
                    {c.ativo ? 'Ativo' : 'Inativo'}
                  </Badge>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
                  {c.tipo && <Badge variant="purple">{c.tipo}</Badge>}
                  {c.email && (
                    <span className="inline-flex items-center gap-1 truncate">
                      <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                      {c.email}
                    </span>
                  )}
                  {c.telefone && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                      {c.telefone}
                    </span>
                  )}
                  {(c.cidade || c.uf) && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
                      {[c.cidade, c.uf].filter(Boolean).join('/')}
                    </span>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<Pencil className="h-3.5 w-3.5" />}
                    onClick={() => openEdit(c)}
                  >
                    Editar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-red-600 hover:bg-red-50 hover:text-red-700"
                    icon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => setDeleteTarget(c)}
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
                    <th className={tableHeadClass}>Cliente / Documento</th>
                    <th className={tableHeadClass}>Contato</th>
                    <th className={tableHeadClass}>Cidade / UF</th>
                    <th className={tableHeadClass}>Tipo</th>
                    <th className={tableHeadClass}>Status</th>
                    <th className={`${tableHeadClass} text-right`}>Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filtered.map((c) => (
                    <tr
                      key={c.id}
                      className={`hover:bg-slate-50/70 transition-colors ${!c.ativo ? 'opacity-65' : ''}`}
                    >
                      <td className={tableCellClass}>
                        <div className="font-medium text-slate-900">{c.nome_razao_social}</div>
                        <div className="text-xs text-slate-500">
                          {[c.cpf_cnpj, c.inscricao_estadual ? `IE: ${c.inscricao_estadual}` : null]
                            .filter(Boolean)
                            .join(' • ') || '—'}
                        </div>
                      </td>
                      <td className={tableCellClass}>
                        <div className="text-xs text-slate-700">{c.email || '—'}</div>
                        <div className="text-xs text-slate-500">{c.telefone || '—'}</div>
                      </td>
                      <td className={tableCellClass}>
                        {[c.cidade, c.uf].filter(Boolean).join('/') || '—'}
                      </td>
                      <td className={tableCellClass}>
                        {c.tipo ? <Badge variant="purple">{c.tipo}</Badge> : '—'}
                      </td>
                      <td className={tableCellClass}>
                        <Badge variant={c.ativo ? 'green' : 'slate'} dot>
                          {c.ativo ? 'Ativo' : 'Inativo'}
                        </Badge>
                      </td>
                      <td className={`${tableCellClass} text-right whitespace-nowrap`}>
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<Pencil className="h-3.5 w-3.5" />}
                            onClick={() => openEdit(c)}
                            aria-label={`Editar ${c.nome_razao_social}`}
                          />
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            icon={<Trash2 className="h-3.5 w-3.5" />}
                            onClick={() => setDeleteTarget(c)}
                            aria-label={`Excluir ${c.nome_razao_social}`}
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
        title={form.id ? 'Editar Cliente' : 'Novo Cliente'}
        subtitle="Compradores da produção agrícola e pecuária."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" form="cliente-form" loading={saving}>
              {form.id ? 'Salvar alterações' : 'Cadastrar cliente'}
            </Button>
          </>
        }
      >
        <form id="cliente-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Input
                label="Razão Social / Nome *"
                value={form.nome_razao_social}
                onChange={(e) => setForm({ ...form, nome_razao_social: e.target.value })}
                error={errors.nome_razao_social}
                placeholder="Ex.: Cerealista São José S.A."
                required
              />
            </div>
            <Input
              label="CPF / CNPJ"
              value={form.cpf_cnpj}
              onChange={(e) => setForm({ ...form, cpf_cnpj: e.target.value })}
              placeholder="00.000.000/0001-00"
            />
            <Input
              label="Inscrição Estadual (IE)"
              value={form.inscricao_estadual}
              onChange={(e) => setForm({ ...form, inscricao_estadual: e.target.value })}
              placeholder="Ex.: 535.123.456.789"
            />
            <Input
              label="E-mail"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              error={errors.email}
              placeholder="financeiro@cliente.com.br"
            />
            <Input
              label="Telefone / WhatsApp"
              value={form.telefone}
              onChange={(e) => setForm({ ...form, telefone: e.target.value })}
              placeholder="(19) 99999-0000"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
            <div>
              <Input
                label="Tipo de cliente"
                list="tipos-cliente-list"
                value={form.tipo}
                onChange={(e) => setForm({ ...form, tipo: e.target.value })}
                placeholder="Ex.: Cooperativa"
              />
              <datalist id="tipos-cliente-list">
                {TIPO_CLIENTE_SUGESTOES.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>
          </div>

          <Textarea
            label="Observações"
            value={form.observacoes}
            onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
            placeholder="Contratos, exigências de entrega, dados bancários..."
          />

          <ToggleField
            id="cliente-ativo"
            label="Cliente ativo"
            checked={form.ativo}
            onChange={(checked) => setForm({ ...form, ativo: checked })}
          />
        </form>
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Excluir Cliente"
        itemName={deleteTarget?.nome_razao_social ?? ''}
        warning="Lançamentos financeiros vinculados a este cliente perderão a associação."
        loading={deleting}
      />
    </div>
  );
}
