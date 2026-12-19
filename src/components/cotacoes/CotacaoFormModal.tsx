import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import type { Cotacao, CotacaoItem, TipoCotacao, UnidadeInsumo } from '../../types/erp';
import { useErp } from '../../contexts/ErpContext';
import { formatCurrencyBRL, generateUuid, todayLocalISO } from '../../lib/format';
import { Button, Input, Modal, Select, Textarea } from '../ui';
import { formatCotacaoNumero, isValidEmailClient } from './cotacoesMeta';

interface DraftItem {
  key: string;
  id?: string;
  insumo_id: string;
  descricao: string;
  unidade: string;
  quantidade: string;
  valor_unitario: string;
}

const UNIDADE_OPTIONS: Array<{ value: UnidadeInsumo; label: string }> = [
  { value: 'un', label: 'un' },
  { value: 'L', label: 'L' },
  { value: 'mL', label: 'mL' },
  { value: 'kg', label: 'kg' },
  { value: 'g', label: 'g' },
  { value: 'saca', label: 'saca' },
  { value: 'ton', label: 'ton' },
  { value: 'dose', label: 'dose' },
];

function createEmptyItem(): DraftItem {
  return {
    key: generateUuid(),
    insumo_id: '',
    descricao: '',
    unidade: 'un',
    quantidade: '1',
    valor_unitario: '0',
  };
}

export interface CotacaoFormModalProps {
  open: boolean;
  onClose: () => void;
  editingCotacao?: Cotacao | null;
  editingItens?: CotacaoItem[];
  defaultTipo?: TipoCotacao;
  onSaved?: (saved: Cotacao, savedItens: CotacaoItem[]) => void;
}

export function CotacaoFormModal({
  open,
  onClose,
  editingCotacao,
  editingItens = [],
  defaultTipo = 'cotacao',
  onSaved,
}: CotacaoFormModalProps) {
  const { fazendas, fornecedores, insumos, selectedFazendaId, saveCotacaoComItens, addToast } =
    useErp();

  const [tipo, setTipo] = useState<TipoCotacao>(defaultTipo);
  const [fazendaId, setFazendaId] = useState<string>('');
  const [fornecedorId, setFornecedorId] = useState<string>('');
  const [emailDestinatario, setEmailDestinatario] = useState<string>('');
  const [dataEmissao, setDataEmissao] = useState<string>(todayLocalISO());
  const [validadeDias, setValidadeDias] = useState<string>('7');
  const [prazoEntrega, setPrazoEntrega] = useState<string>('');
  const [condicaoPagamento, setCondicaoPagamento] = useState<string>('');
  const [observacoes, setObservacoes] = useState<string>('');
  const [itens, setItens] = useState<DraftItem[]>([createEmptyItem()]);
  const [saving, setSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fornecedoresAtivos = useMemo(
    () => fornecedores.filter((f) => f.ativo || f.id === editingCotacao?.fornecedor_id),
    [fornecedores, editingCotacao?.fornecedor_id],
  );

  const fazendasAtivas = useMemo(
    () => fazendas.filter((f) => f.ativo || f.id === editingCotacao?.fazenda_id),
    [fazendas, editingCotacao?.fazenda_id],
  );

  const insumosAtivos = useMemo(() => insumos.filter((i) => i.ativo), [insumos]);

  const prevOpenRef = useRef<boolean>(false);
  const prevEditingIdRef = useRef<string | null>(null);

  useEffect(() => {
    const currentEditingId = editingCotacao?.id ?? null;
    const justOpened = open && !prevOpenRef.current;
    const switchedRecord = open && currentEditingId !== prevEditingIdRef.current;

    prevOpenRef.current = open;
    prevEditingIdRef.current = currentEditingId;

    if (!justOpened && !switchedRecord) return;
    setFormError(null);

    if (editingCotacao) {
      setTipo(editingCotacao.tipo);
      setFazendaId(editingCotacao.fazenda_id ?? '');
      setFornecedorId(editingCotacao.fornecedor_id);
      const forn = fornecedores.find((f) => f.id === editingCotacao.fornecedor_id);
      setEmailDestinatario(editingCotacao.email_destinatario ?? forn?.email ?? '');
      setDataEmissao(editingCotacao.data_emissao || todayLocalISO());
      setValidadeDias(String(editingCotacao.validade_dias || 7));
      setPrazoEntrega(editingCotacao.prazo_entrega ?? '');
      setCondicaoPagamento(editingCotacao.condicao_pagamento ?? '');
      setObservacoes(editingCotacao.observacoes ?? '');
      setItens(
        editingItens.length > 0
          ? editingItens.map((it) => ({
              key: it.id || generateUuid(),
              id: it.id,
              insumo_id: it.insumo_id ?? '',
              descricao: it.descricao,
              unidade: it.unidade,
              quantidade: String(it.quantidade),
              valor_unitario: String(it.valor_unitario),
            }))
          : [createEmptyItem()],
      );
    } else {
      setTipo(defaultTipo);
      setFazendaId(
        selectedFazendaId !== 'all'
          ? selectedFazendaId
          : fazendasAtivas.length === 1
            ? fazendasAtivas[0].id
            : '',
      );
      setFornecedorId('');
      setEmailDestinatario('');
      setDataEmissao(todayLocalISO());
      setValidadeDias('7');
      setPrazoEntrega('5 dias úteis');
      setCondicaoPagamento('30 dias no boleto');
      setObservacoes('');
      setItens([createEmptyItem()]);
    }
  }, [
    open,
    editingCotacao,
    editingItens,
    defaultTipo,
    fornecedores,
    fazendasAtivas,
    selectedFazendaId,
  ]);

  const selectedFornecedor = useMemo(
    () => fornecedores.find((f) => f.id === fornecedorId) ?? null,
    [fornecedores, fornecedorId],
  );

  const fornecedorSemEmail = Boolean(selectedFornecedor && !selectedFornecedor.email?.trim());

  const handleFornecedorChange = (nextId: string) => {
    setFornecedorId(nextId);
    const forn = fornecedores.find((f) => f.id === nextId);
    setEmailDestinatario(forn?.email?.trim() ?? '');
  };

  const handleSelectInsumo = (rowKey: string, insumoId: string) => {
    const insumo = insumos.find((i) => i.id === insumoId);
    setItens((prev) =>
      prev.map((row) => {
        if (row.key !== rowKey) return row;
        if (!insumo) {
          return { ...row, insumo_id: '' };
        }
        return {
          ...row,
          insumo_id: insumo.id,
          descricao: insumo.nome,
          unidade: insumo.unidade,
          valor_unitario:
            Number(insumo.custo_medio) > 0 ? String(Number(insumo.custo_medio).toFixed(2)) : '0',
        };
      }),
    );
  };

  const updateItemField = (
    rowKey: string,
    field: keyof Omit<DraftItem, 'key' | 'id'>,
    value: string,
  ) => {
    setItens((prev) => prev.map((row) => (row.key === rowKey ? { ...row, [field]: value } : row)));
  };

  const addItem = () => setItens((prev) => [...prev, createEmptyItem()]);

  const removeItem = (rowKey: string) => {
    setItens((prev) => (prev.length <= 1 ? prev : prev.filter((row) => row.key !== rowKey)));
  };

  const totalEstimado = useMemo(
    () =>
      itens.reduce((acc, row) => {
        const qtd = Number(row.quantidade.replace(',', '.'));
        const unit = Number(row.valor_unitario.replace(',', '.'));
        if (!Number.isFinite(qtd) || !Number.isFinite(unit)) return acc;
        return acc + Math.max(0, qtd) * Math.max(0, unit);
      }, 0),
    [itens],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!fornecedorId) {
      setFormError('Selecione um fornecedor para continuar.');
      return;
    }

    const emailTrimmed = emailDestinatario.trim();
    if (emailTrimmed && !isValidEmailClient(emailTrimmed)) {
      setFormError('O e-mail de destino informado não é válido.');
      return;
    }

    const validadeNum = parseInt(validadeDias, 10);
    if (!Number.isFinite(validadeNum) || validadeNum <= 0) {
      setFormError('A validade deve ser um número inteiro maior que zero.');
      return;
    }

    const parsedItens: Array<Partial<CotacaoItem>> = [];
    for (let i = 0; i < itens.length; i += 1) {
      const row = itens[i];
      const desc = row.descricao.trim();
      const qtd = Number(row.quantidade.replace(',', '.'));
      const unit = Number(row.valor_unitario.replace(',', '.'));

      if (!desc) {
        setFormError(`Informe a descrição do item #${i + 1}.`);
        return;
      }
      if (!Number.isFinite(qtd) || qtd <= 0) {
        setFormError(`A quantidade do item "${desc}" deve ser maior que zero.`);
        return;
      }
      if (!Number.isFinite(unit) || unit < 0) {
        setFormError(`O valor unitário do item "${desc}" não pode ser negativo.`);
        return;
      }

      parsedItens.push({
        id: row.id,
        insumo_id: row.insumo_id || null,
        descricao: desc,
        unidade: row.unidade.trim() || 'un',
        quantidade: Number(qtd.toFixed(4)),
        valor_unitario: Number(unit.toFixed(4)),
      });
    }

    setSaving(true);
    try {
      const payload: Partial<Cotacao> = {
        ...(editingCotacao ? { id: editingCotacao.id, status: editingCotacao.status } : {}),
        tipo,
        fazenda_id: fazendaId || null,
        fornecedor_id: fornecedorId,
        email_destinatario: emailTrimmed || null,
        data_emissao: dataEmissao || todayLocalISO(),
        validade_dias: validadeNum,
        prazo_entrega: prazoEntrega.trim() || null,
        condicao_pagamento: condicaoPagamento.trim() || null,
        observacoes: observacoes.trim() || null,
      };

      const res = await saveCotacaoComItens(payload, parsedItens);
      addToast({
        type: 'success',
        title: editingCotacao
          ? `${tipo === 'pedido' ? 'Pedido' : 'Cotação'} ${formatCotacaoNumero(res.cotacao.numero_sequencial)} atualizado`
          : `${tipo === 'pedido' ? 'Pedido' : 'Cotação'} ${formatCotacaoNumero(res.cotacao.numero_sequencial)} criado`,
        description: `${res.itens.length} item(ns) • Total estimado ${formatCurrencyBRL(res.cotacao.valor_total_estimado)}.`,
      });
      onSaved?.(res.cotacao, res.itens);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar cotação/pedido.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="2xl"
      title={
        editingCotacao
          ? `Editar ${editingCotacao.tipo === 'pedido' ? 'Pedido' : 'Cotação'} ${formatCotacaoNumero(editingCotacao.numero_sequencial)}`
          : tipo === 'pedido'
            ? 'Novo Pedido de Compra'
            : 'Nova Cotação de Insumos'
      }
      subtitle="Cadastre fornecedor, condições comerciais e itens vinculados ao estoque ou avulsos."
      footer={
        <>
          <div className="mr-auto text-sm font-semibold text-slate-800">
            Total estimado:{' '}
            <span className="text-agro-800">{formatCurrencyBRL(totalEstimado)}</span>
          </div>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form="cotacao-form" loading={saving}>
            {editingCotacao ? 'Salvar Alterações' : 'Salvar Rascunho'}
          </Button>
        </>
      }
    >
      <form id="cotacao-form" onSubmit={handleSubmit} className="space-y-5">
        {formError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
            <span>{formError}</span>
          </div>
        )}

        {/* Dados Gerais */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <Select
            label="Tipo de Documento"
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoCotacao)}
            options={[
              { value: 'cotacao', label: 'Cotação (solicitar preço)' },
              { value: 'pedido', label: 'Pedido de Compra' },
            ]}
          />

          <Select
            label="Fazenda (opcional)"
            value={fazendaId}
            onChange={(e) => setFazendaId(e.target.value)}
            options={[
              { value: '', label: 'Não vinculada / Geral' },
              ...fazendasAtivas.map((f) => ({ value: f.id, label: f.nome })),
            ]}
          />

          <Input
            label="Data de Emissão"
            type="date"
            value={dataEmissao}
            onChange={(e) => setDataEmissao(e.target.value)}
            required
          />
        </div>

        {/* Fornecedor & E-mail */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Select
            label="Fornecedor *"
            value={fornecedorId}
            onChange={(e) => handleFornecedorChange(e.target.value)}
            required
          >
            <option value="">Selecione um fornecedor…</option>
            {fornecedoresAtivos.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome_fantasia || f.nome_razao_social}
                {f.email ? ` (${f.email})` : ' — sem e-mail'}
              </option>
            ))}
          </Select>

          <Input
            label="E-mail de Destino"
            type="email"
            placeholder="vendas@fornecedor.com.br"
            value={emailDestinatario}
            onChange={(e) => setEmailDestinatario(e.target.value)}
            hint={
              selectedFornecedor?.email
                ? 'Preenchido automaticamente a partir do cadastro do fornecedor.'
                : 'Você pode informar o e-mail manualmente aqui.'
            }
          />
        </div>

        {fornecedorSemEmail && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs sm:text-sm text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
            <div>
              <strong>Atenção:</strong> o fornecedor{' '}
              <span className="font-semibold">
                {selectedFornecedor?.nome_fantasia || selectedFornecedor?.nome_razao_social}
              </span>{' '}
              não possui e-mail cadastrado. Preencha o campo <em>E-mail de Destino</em> acima para
              conseguir enviar a cotação diretamente.
            </div>
          </div>
        )}

        {/* Condições comerciais */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <Input
            label="Validade (dias)"
            type="number"
            min="1"
            step="1"
            value={validadeDias}
            onChange={(e) => setValidadeDias(e.target.value)}
            required
          />
          <Input
            label="Prazo de Entrega"
            placeholder="Ex: 5 dias úteis"
            value={prazoEntrega}
            onChange={(e) => setPrazoEntrega(e.target.value)}
          />
          <Input
            label="Condição de Pagamento"
            placeholder="Ex: 30/60 dias no boleto"
            value={condicaoPagamento}
            onChange={(e) => setCondicaoPagamento(e.target.value)}
          />
        </div>

        {/* Itens */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Itens ({itens.length})
              </h3>
              <p className="text-xs text-slate-500">
                Vincule a um insumo cadastrado para preencher descrição e unidade automaticamente, ou
                digite um item livre.
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" icon={<Plus className="h-4 w-4" />} onClick={addItem}>
              Adicionar Item
            </Button>
          </div>

          <div className="space-y-2.5">
            {itens.map((row, idx) => {
              const qtdNum = Number(row.quantidade.replace(',', '.'));
              const unitNum = Number(row.valor_unitario.replace(',', '.'));
              const subtotal =
                Number.isFinite(qtdNum) && Number.isFinite(unitNum)
                  ? Math.max(0, qtdNum) * Math.max(0, unitNum)
                  : 0;

              return (
                <div
                  key={row.key}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600">
                      Item #{idx + 1}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-semibold text-agro-800">
                        Subtotal: {formatCurrencyBRL(subtotal)}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeItem(row.key)}
                        disabled={itens.length <= 1}
                        aria-label={`Remover item ${idx + 1}`}
                        className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                    <div className="md:col-span-4">
                      <Select
                        label="Insumo cadastrado (opcional)"
                        value={row.insumo_id}
                        onChange={(e) => handleSelectInsumo(row.key, e.target.value)}
                      >
                        <option value="">Item livre / avulso</option>
                        {insumosAtivos.map((ins) => (
                          <option key={ins.id} value={ins.id}>
                            {ins.nome} ({ins.unidade})
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="md:col-span-4">
                      <Input
                        label="Descrição *"
                        placeholder="Ex: Fungicida Sistêmico 5L"
                        value={row.descricao}
                        onChange={(e) => updateItemField(row.key, 'descricao', e.target.value)}
                        required
                      />
                    </div>

                    <div className="grid grid-cols-3 md:col-span-4 gap-2">
                      <Select
                        label="Unid."
                        value={row.unidade}
                        onChange={(e) => updateItemField(row.key, 'unidade', e.target.value)}
                        options={UNIDADE_OPTIONS}
                      />
                      <Input
                        label="Qtd. *"
                        type="number"
                        min="0.0001"
                        step="any"
                        value={row.quantidade}
                        onChange={(e) => updateItemField(row.key, 'quantidade', e.target.value)}
                        required
                      />
                      <Input
                        label="Unit. (R$)"
                        type="number"
                        min="0"
                        step="any"
                        value={row.valor_unitario}
                        onChange={(e) => updateItemField(row.key, 'valor_unitario', e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <Textarea
          label="Observações / Instruções ao Fornecedor"
          placeholder="Ex: Favor informar disponibilidade para entrega na sede, validade dos lotes e opção de frete CIF/FOB."
          value={observacoes}
          onChange={(e) => setObservacoes(e.target.value)}
          rows={3}
        />
      </form>
    </Modal>
  );
}
