import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Info, Save } from 'lucide-react';
import type {
  CentroCustoTipo,
  FinanceiroLancamento,
  StatusLancamentoFinanceiro,
  TipoLancamentoFinanceiro,
} from '../../types/erp';
import { useErp } from '../../contexts/ErpContext';
import { todayLocalISO } from '../../lib/format';
import { Button, Input, Modal, Select, Textarea } from '../ui';
import {
  CATEGORIAS_PAGAR,
  CATEGORIAS_RECEBER,
  CENTRO_CUSTO_OPTIONS,
  FORMAS_PAGAMENTO,
  UNIDADES_VENDA,
} from './financeiroUtils';

export interface LancamentoModalProps {
  open: boolean;
  tipo: TipoLancamentoFinanceiro;
  editing: FinanceiroLancamento | null;
  defaultDate?: string;
  onClose: () => void;
  onSave: (data: Partial<FinanceiroLancamento>) => Promise<void>;
}

interface FormState {
  descricao: string;
  categoria: string;
  valor: string;
  data_emissao: string;
  data_vencimento: string;
  data_liquidacao: string;
  status: StatusLancamentoFinanceiro;
  forma_pagamento: string;
  fornecedor_id: string;
  cliente_id: string;
  centro_custo_tipo: CentroCustoTipo;
  fazenda_id: string;
  talhao_id: string;
  talhao_safra_id: string;
  lote_animal_id: string;
  maquina_id: string;
  nf_emitida_numero: string;
  nf_emitida_serie: string;
  nf_emitida_chave: string;
  nf_emitida_data: string;
  quantidade_vendida: string;
  unidade_vendida: string;
  observacoes: string;
}

function buildInitialState(
  tipo: TipoLancamentoFinanceiro,
  editing: FinanceiroLancamento | null,
  defaultDate: string | undefined,
  defaultFazendaId: string,
): FormState {
  const hoje = todayLocalISO();
  const baseDate = defaultDate && /^\d{4}-\d{2}-\d{2}$/.test(defaultDate) ? defaultDate : hoje;

  if (editing) {
    return {
      descricao: editing.descricao ?? '',
      categoria:
        editing.categoria ??
        (tipo === 'pagar' ? CATEGORIAS_PAGAR[0] : CATEGORIAS_RECEBER[0]),
      valor: editing.valor ? String(editing.valor) : '',
      data_emissao: editing.data_emissao ? editing.data_emissao.slice(0, 10) : hoje,
      data_vencimento: editing.data_vencimento ? editing.data_vencimento.slice(0, 10) : baseDate,
      data_liquidacao: editing.data_liquidacao ? editing.data_liquidacao.slice(0, 10) : '',
      status: editing.status ?? 'pendente',
      forma_pagamento: editing.forma_pagamento ?? 'PIX',
      fornecedor_id: editing.fornecedor_id ?? '',
      cliente_id: editing.cliente_id ?? '',
      centro_custo_tipo: editing.centro_custo_tipo ?? 'cultura_safra',
      fazenda_id: editing.fazenda_id ?? defaultFazendaId,
      talhao_id: editing.talhao_id ?? '',
      talhao_safra_id: editing.talhao_safra_id ?? '',
      lote_animal_id: editing.lote_animal_id ?? '',
      maquina_id: editing.maquina_id ?? '',
      nf_emitida_numero: editing.nf_emitida_numero ?? '',
      nf_emitida_serie: editing.nf_emitida_serie ?? '',
      nf_emitida_chave: editing.nf_emitida_chave ?? '',
      nf_emitida_data: editing.nf_emitida_data ? editing.nf_emitida_data.slice(0, 10) : '',
      quantidade_vendida:
        editing.quantidade_vendida !== null && editing.quantidade_vendida !== undefined
          ? String(editing.quantidade_vendida)
          : '',
      unidade_vendida: editing.unidade_vendida ?? 'saca',
      observacoes: editing.observacoes ?? '',
    };
  }

  return {
    descricao: '',
    categoria: tipo === 'pagar' ? CATEGORIAS_PAGAR[0] : CATEGORIAS_RECEBER[0],
    valor: '',
    data_emissao: hoje,
    data_vencimento: baseDate,
    data_liquidacao: '',
    status: 'pendente',
    forma_pagamento: 'PIX',
    fornecedor_id: '',
    cliente_id: '',
    centro_custo_tipo: 'cultura_safra',
    fazenda_id: defaultFazendaId,
    talhao_id: '',
    talhao_safra_id: '',
    lote_animal_id: '',
    maquina_id: '',
    nf_emitida_numero: '',
    nf_emitida_serie: '1',
    nf_emitida_chave: '',
    nf_emitida_data: tipo === 'receber' ? hoje : '',
    quantidade_vendida: '',
    unidade_vendida: 'saca',
    observacoes: '',
  };
}

export function LancamentoModal({
  open,
  tipo,
  editing,
  defaultDate,
  onClose,
  onSave,
}: LancamentoModalProps) {
  const {
    fazendas,
    talhoes,
    safras,
    culturas,
    talhaoSafras,
    lotesAnimais,
    maquinas,
    fornecedores,
    clientes,
    categoriasPersonalizadas,
    selectedFazendaId,
  } = useErp();

  const defaultFazendaId = useMemo(() => {
    if (selectedFazendaId !== 'all') return selectedFazendaId;
    return fazendas[0]?.id ?? '';
  }, [selectedFazendaId, fazendas]);

  const [form, setForm] = useState<FormState>(() =>
    buildInitialState(tipo, editing, defaultDate, defaultFazendaId),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setForm(buildInitialState(tipo, editing, defaultDate, defaultFazendaId));
      setError(null);
    }
  }, [open, tipo, editing, defaultDate, defaultFazendaId]);

  const isPagar = tipo === 'pagar';
  const baseCategorias = isPagar ? CATEGORIAS_PAGAR : CATEGORIAS_RECEBER;

  const categoriaOptions = useMemo(() => {
    const targetTipo = isPagar ? 'despesa' : 'receita';
    const activeCustom = categoriasPersonalizadas.filter(
      (c) => c.ativo && c.tipo === targetTipo,
    );
    const parentMap = new Map(
      activeCustom.filter((c) => !c.parent_id).map((c) => [c.id, c]),
    );

    const customLabels: string[] = [];
    const sortedParents = Array.from(parentMap.values()).sort((a, b) =>
      a.nome.localeCompare(b.nome, 'pt-BR'),
    );
    for (const parent of sortedParents) {
      const subs = activeCustom
        .filter((c) => c.parent_id === parent.id)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      if (subs.length > 0) {
        for (const sub of subs) {
          customLabels.push(`${parent.nome} › ${sub.nome}`);
        }
      } else {
        customLabels.push(parent.nome);
      }
    }

    const seen = new Set<string>();
    const opts: Array<{ value: string; label: string }> = [];
    for (const label of [...customLabels, ...baseCategorias]) {
      if (seen.has(label)) continue;
      seen.add(label);
      opts.push({ value: label, label });
    }

    const current = editing?.categoria || form.categoria;
    if (current && !seen.has(current)) {
      opts.unshift({ value: current, label: `${current} (atual)` });
    }
    return opts;
  }, [isPagar, categoriasPersonalizadas, baseCategorias, editing?.categoria, form.categoria]);

  const formaPagamentoOptions = useMemo(() => {
    const opts = [
      { value: '', label: 'Não informada' },
      ...FORMAS_PAGAMENTO.map((f) => ({ value: f, label: f })),
    ];
    const current = editing?.forma_pagamento || form.forma_pagamento;
    if (current && !FORMAS_PAGAMENTO.includes(current)) {
      opts.push({ value: current, label: `${current} (atual)` });
    }
    return opts;
  }, [editing?.forma_pagamento, form.forma_pagamento]);

  const unidadeVendaOptions = useMemo(() => {
    const opts = UNIDADES_VENDA.slice();
    const current = form.unidade_vendida;
    if (current && !opts.some((u) => u.value === current)) {
      opts.push({ value: current, label: `${current} (atual)` });
    }
    return opts;
  }, [form.unidade_vendida]);

  const talhaoSafraOptions = useMemo(() => {
    return talhaoSafras.map((ts) => {
      const talhao = talhoes.find((t) => t.id === ts.talhao_id);
      const cultura = culturas.find((c) => c.id === ts.cultura_id);
      const safra = safras.find((s) => s.id === ts.safra_id);
      return {
        value: ts.id,
        label: `${talhao?.nome ?? 'Talhão'} — ${cultura?.nome ?? 'Cultura'} (${safra?.nome ?? 'Safra'})`,
        talhao_id: ts.talhao_id,
        fazenda_id: talhao?.fazenda_id ?? '',
        unidade: ts.unidade_producao,
      };
    });
  }, [talhaoSafras, talhoes, culturas, safras]);

  const statusOptions = useMemo(() => {
    if (isPagar) {
      return [
        { value: 'pendente', label: 'Pendente' },
        { value: 'pago', label: 'Pago' },
        { value: 'atrasado', label: 'Atrasado' },
        { value: 'cancelado', label: 'Cancelado' },
      ];
    }
    return [
      { value: 'pendente', label: 'Pendente' },
      { value: 'recebido', label: 'Recebido' },
      { value: 'atrasado', label: 'Atrasado' },
      { value: 'cancelado', label: 'Cancelado' },
    ];
  }, [isPagar]);

  const updateField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleCentroCustoChange = (nextTipo: CentroCustoTipo) => {
    setForm((prev) => ({
      ...prev,
      centro_custo_tipo: nextTipo,
      talhao_safra_id: nextTipo === 'cultura_safra' ? prev.talhao_safra_id : '',
      lote_animal_id: nextTipo === 'lote_animal' ? prev.lote_animal_id : '',
      talhao_id: nextTipo === 'talhao' ? prev.talhao_id : '',
      maquina_id: nextTipo === 'maquina' ? prev.maquina_id : '',
    }));
  };

  const handleTalhaoSafraSelect = (tsId: string) => {
    const found = talhaoSafraOptions.find((o) => o.value === tsId);
    setForm((prev) => ({
      ...prev,
      talhao_safra_id: tsId,
      talhao_id: found?.talhao_id ?? prev.talhao_id,
      fazenda_id: found?.fazenda_id || prev.fazenda_id,
      unidade_vendida: !isPagar && found?.unidade ? found.unidade : prev.unidade_vendida,
    }));
  };

  const handleLoteSelect = (loteId: string) => {
    const lote = lotesAnimais.find((l) => l.id === loteId);
    setForm((prev) => ({
      ...prev,
      lote_animal_id: loteId,
      fazenda_id: lote?.fazenda_id || prev.fazenda_id,
      unidade_vendida:
        !isPagar && lote?.producao_unidade
          ? lote.producao_unidade === 'arroba'
            ? '@'
            : lote.producao_unidade === 'litro'
              ? 'L'
              : lote.producao_unidade
          : prev.unidade_vendida,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const valorNum = Number(form.valor.replace(',', '.'));
    if (!form.descricao.trim()) {
      setError('Informe a descrição do lançamento.');
      return;
    }
    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      setError('Informe um valor válido maior que zero.');
      return;
    }
    if (!form.data_vencimento) {
      setError('Informe a data de vencimento.');
      return;
    }

    // Validação obrigatória de Centro de Custo
    if (!form.centro_custo_tipo) {
      setError('Selecione o centro de custo.');
      return;
    }
    if (form.centro_custo_tipo === 'cultura_safra' && !form.talhao_safra_id) {
      setError('Selecione o Talhão / Cultura / Safra do centro de custo.');
      return;
    }
    if (form.centro_custo_tipo === 'lote_animal' && !form.lote_animal_id) {
      setError('Selecione o Lote Animal do centro de custo.');
      return;
    }
    if (form.centro_custo_tipo === 'talhao' && !form.talhao_id) {
      setError('Selecione o Talhão do centro de custo.');
      return;
    }
    if (form.centro_custo_tipo === 'maquina' && !form.maquina_id) {
      setError('Selecione a Máquina / Implemento do centro de custo.');
      return;
    }
    if (form.centro_custo_tipo === 'fazenda' && !form.fazenda_id) {
      setError('Selecione a Fazenda do centro de custo.');
      return;
    }

    const isSettled = form.status === 'pago' || form.status === 'recebido';
    const chaveLimpa = form.nf_emitida_chave.replace(/\D/g, '');
    if (!isPagar && chaveLimpa && chaveLimpa.length !== 44) {
      setError('A chave de acesso da NF-e deve conter exatamente 44 dígitos (ou deixe em branco).');
      return;
    }

    const qtdVendidaRaw = form.quantidade_vendida.trim();
    const qtdVendidaNum = qtdVendidaRaw ? Number(qtdVendidaRaw.replace(',', '.')) : null;
    if (!isPagar && qtdVendidaNum !== null && (!Number.isFinite(qtdVendidaNum) || qtdVendidaNum < 0)) {
      setError('Quantidade vendida inválida.');
      return;
    }

    // Resolver vínculos coerentes com o centro de custo escolhido
    const tsOpt =
      form.centro_custo_tipo === 'cultura_safra'
        ? talhaoSafraOptions.find((o) => o.value === form.talhao_safra_id)
        : undefined;
    const talhaoSel =
      form.centro_custo_tipo === 'talhao'
        ? talhoes.find((t) => t.id === form.talhao_id)
        : undefined;
    const loteSel =
      form.centro_custo_tipo === 'lote_animal'
        ? lotesAnimais.find((l) => l.id === form.lote_animal_id)
        : undefined;
    const maqSel =
      form.centro_custo_tipo === 'maquina'
        ? maquinas.find((m) => m.id === form.maquina_id)
        : undefined;

    const payload: Partial<FinanceiroLancamento> = {
      ...(editing ? { id: editing.id } : {}),
      tipo,
      descricao: form.descricao.trim(),
      categoria: form.categoria || (isPagar ? CATEGORIAS_PAGAR[0] : CATEGORIAS_RECEBER[0]),
      valor: Number(valorNum.toFixed(2)),
      data_emissao: form.data_emissao || todayLocalISO(),
      data_vencimento: form.data_vencimento,
      data_liquidacao: isSettled ? form.data_liquidacao || todayLocalISO() : null,
      status: form.status,
      forma_pagamento: form.forma_pagamento || null,
      fornecedor_id: isPagar ? form.fornecedor_id || null : null,
      cliente_id: !isPagar ? form.cliente_id || null : null,
      centro_custo_tipo: form.centro_custo_tipo,
      fazenda_id:
        tsOpt?.fazenda_id ||
        talhaoSel?.fazenda_id ||
        loteSel?.fazenda_id ||
        maqSel?.fazenda_id ||
        form.fazenda_id ||
        null,
      talhao_id:
        form.centro_custo_tipo === 'talhao'
          ? form.talhao_id || null
          : form.centro_custo_tipo === 'cultura_safra'
            ? tsOpt?.talhao_id || null
            : null,
      talhao_safra_id: form.centro_custo_tipo === 'cultura_safra' ? form.talhao_safra_id || null : null,
      lote_animal_id: form.centro_custo_tipo === 'lote_animal' ? form.lote_animal_id || null : null,
      maquina_id: form.centro_custo_tipo === 'maquina' ? form.maquina_id || null : null,
      nf_emitida_numero: !isPagar ? form.nf_emitida_numero.trim() || null : null,
      nf_emitida_serie: !isPagar && form.nf_emitida_numero.trim() ? form.nf_emitida_serie.trim() || null : null,
      nf_emitida_chave: !isPagar ? chaveLimpa || null : null,
      nf_emitida_data: !isPagar && (form.nf_emitida_data || form.nf_emitida_numero.trim()) ? form.nf_emitida_data || form.data_emissao : null,
      quantidade_vendida: !isPagar ? qtdVendidaNum : null,
      unidade_vendida: !isPagar && qtdVendidaNum !== null ? form.unidade_vendida || null : null,
      observacoes: form.observacoes.trim() || null,
    };

    setSaving(true);
    try {
      await onSave(payload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar lançamento financeiro.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={
        editing
          ? isPagar
            ? 'Editar Conta a Pagar'
            : 'Editar Recebimento / NF Emitida'
          : isPagar
            ? 'Novo Lançamento a Pagar'
            : 'Novo Recebimento / NF Emitida'
      }
      subtitle={
        isPagar
          ? 'Vincule obrigatoriamente a um centro de custo para apuração real da safra ou rebanho.'
          : 'Registre a venda e informe os dados da NF emitida pelo escritório contábil.'
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            icon={<Save className="h-4 w-4" />}
            loading={saving}
            onClick={handleSubmit}
          >
            {editing ? 'Salvar Alterações' : isPagar ? 'Cadastrar Conta a Pagar' : 'Cadastrar Recebimento'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Dados principais */}
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Input
              label="Descrição *"
              placeholder={
                isPagar
                  ? 'Ex.: Parcela adubo NPK, Diesel trator, Arrendamento…'
                  : 'Ex.: Venda de 200 sacas de soja, Entrega de leite…'
              }
              value={form.descricao}
              onChange={(e) => updateField('descricao', e.target.value)}
              required
            />
          </div>

          <Select
            label="Categoria *"
            value={form.categoria}
            onChange={(e) => updateField('categoria', e.target.value)}
            options={categoriaOptions}
          />

          <Input
            label="Valor (R$) *"
            type="number"
            step="0.01"
            min="0.01"
            placeholder="0,00"
            value={form.valor}
            onChange={(e) => updateField('valor', e.target.value)}
            required
          />

          <Input
            label="Data de Emissão *"
            type="date"
            value={form.data_emissao}
            onChange={(e) => updateField('data_emissao', e.target.value)}
            required
          />

          <Input
            label="Data de Vencimento *"
            type="date"
            value={form.data_vencimento}
            onChange={(e) => updateField('data_vencimento', e.target.value)}
            required
          />

          <Select
            label="Status"
            value={form.status}
            onChange={(e) => updateField('status', e.target.value as StatusLancamentoFinanceiro)}
            options={statusOptions}
          />

          <Select
            label="Forma de Pagamento"
            value={form.forma_pagamento}
            onChange={(e) => updateField('forma_pagamento', e.target.value)}
            options={formaPagamentoOptions}
          />

          {(form.status === 'pago' || form.status === 'recebido') && (
            <Input
              label={isPagar ? 'Data do Pagamento' : 'Data do Recebimento'}
              type="date"
              value={form.data_liquidacao || todayLocalISO()}
              onChange={(e) => updateField('data_liquidacao', e.target.value)}
            />
          )}

          {isPagar ? (
            <Select
              label="Fornecedor"
              value={form.fornecedor_id}
              onChange={(e) => updateField('fornecedor_id', e.target.value)}
              options={[
                { value: '', label: 'Selecione (opcional)' },
                ...fornecedores.map((f) => ({
                  value: f.id,
                  label: f.nome_fantasia || f.nome_razao_social,
                })),
              ]}
            />
          ) : (
            <Select
              label="Cliente / Comprador"
              value={form.cliente_id}
              onChange={(e) => updateField('cliente_id', e.target.value)}
              options={[
                { value: '', label: 'Selecione o cliente (opcional)' },
                ...clientes.map((c) => ({ value: c.id, label: c.nome_razao_social })),
              ]}
            />
          )}
        </div>

        {/* Centro de Custo obrigatório */}
        <div className="rounded-xl border border-agro-200 bg-agro-50/50 p-4 space-y-3">
          <div className="flex items-start gap-2">
            <Info className="h-4 w-4 text-agro-700 mt-0.5 shrink-0" />
            <div>
              <h4 className="text-sm font-semibold text-agro-900">
                Centro de Custo (Obrigatório)
              </h4>
              <p className="text-xs text-agro-800/80">
                {isPagar
                  ? 'Define onde esta despesa entra na apuração de R$/ha, R$/saca ou R$/cabeça.'
                  : 'Vincule a um Talhão/Safra ou Lote Animal para compor a receita e a margem bruta.'}
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Tipo de Centro de Custo *"
              value={form.centro_custo_tipo}
              onChange={(e) => handleCentroCustoChange(e.target.value as CentroCustoTipo)}
              options={CENTRO_CUSTO_OPTIONS}
            />

            {form.centro_custo_tipo === 'cultura_safra' && (
              <Select
                label="Talhão / Cultura / Safra *"
                value={form.talhao_safra_id}
                onChange={(e) => handleTalhaoSafraSelect(e.target.value)}
                options={[
                  { value: '', label: 'Selecione a cultura/safra…' },
                  ...talhaoSafraOptions.map((o) => ({ value: o.value, label: o.label })),
                ]}
              />
            )}

            {form.centro_custo_tipo === 'lote_animal' && (
              <Select
                label="Lote Animal *"
                value={form.lote_animal_id}
                onChange={(e) => handleLoteSelect(e.target.value)}
                options={[
                  { value: '', label: 'Selecione o lote animal…' },
                  ...lotesAnimais.map((l) => ({
                    value: l.id,
                    label: `${l.nome} (${l.quantidade_cabecas} cab.)`,
                  })),
                ]}
              />
            )}

            {form.centro_custo_tipo === 'talhao' && (
              <Select
                label="Talhão *"
                value={form.talhao_id}
                onChange={(e) => updateField('talhao_id', e.target.value)}
                options={[
                  { value: '', label: 'Selecione o talhão…' },
                  ...talhoes.map((t) => ({ value: t.id, label: `${t.nome} (${t.area_ha} ha)` })),
                ]}
              />
            )}

            {form.centro_custo_tipo === 'maquina' && (
              <Select
                label="Máquina / Implemento *"
                value={form.maquina_id}
                onChange={(e) => updateField('maquina_id', e.target.value)}
                options={[
                  { value: '', label: 'Selecione a máquina…' },
                  ...maquinas.map((m) => ({ value: m.id, label: m.nome })),
                ]}
              />
            )}

            {(form.centro_custo_tipo === 'fazenda' || form.centro_custo_tipo === 'administrativo') && (
              <Select
                label={form.centro_custo_tipo === 'fazenda' ? 'Fazenda *' : 'Fazenda (opcional)'}
                value={form.fazenda_id}
                onChange={(e) => updateField('fazenda_id', e.target.value)}
                options={[
                  { value: '', label: 'Selecione a fazenda…' },
                  ...fazendas.map((f) => ({ value: f.id, label: f.nome })),
                ]}
              />
            )}
          </div>
        </div>

        {/* Seção destacada de NF Emitida para Contas a Receber */}
        {!isPagar && (
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 space-y-3">
            <div className="flex items-start gap-2">
              <FileText className="h-4 w-4 text-sky-700 mt-0.5 shrink-0" />
              <div>
                <h4 className="text-sm font-semibold text-sky-900">
                  Nota Fiscal Emitida (Contabilidade Externa)
                </h4>
                <p className="text-xs text-sky-800/80">
                  Registro informativo da NF/NFP-e já emitida pelo escritório contábil (sem emissão fiscal automática).
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label="Número da NF"
                placeholder="Ex.: 001245"
                value={form.nf_emitida_numero}
                onChange={(e) => updateField('nf_emitida_numero', e.target.value)}
              />
              <Input
                label="Série"
                placeholder="Ex.: 1"
                value={form.nf_emitida_serie}
                onChange={(e) => updateField('nf_emitida_serie', e.target.value)}
              />
              <Input
                label="Data de Emissão da NF"
                type="date"
                value={form.nf_emitida_data}
                onChange={(e) => updateField('nf_emitida_data', e.target.value)}
              />
              <div className="sm:col-span-3">
                <Input
                  label="Chave de Acesso NF-e (44 dígitos)"
                  placeholder="Opcional — apenas números"
                  maxLength={54}
                  value={form.nf_emitida_chave}
                  onChange={(e) => updateField('nf_emitida_chave', e.target.value)}
                />
              </div>
              <Input
                label="Quantidade Vendida"
                type="number"
                step="0.01"
                min="0"
                placeholder="Ex.: 300"
                value={form.quantidade_vendida}
                onChange={(e) => updateField('quantidade_vendida', e.target.value)}
              />
              <Select
                label="Unidade Vendida"
                value={form.unidade_vendida}
                onChange={(e) => updateField('unidade_vendida', e.target.value)}
                options={unidadeVendaOptions}
              />
              <div className="flex items-end">
                <div className="w-full rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs text-slate-600">
                  <span className="block text-[11px] text-slate-500">Preço médio unit.</span>
                  <strong className="text-slate-900">
                    {(() => {
                      const val = Number(form.valor.replace(',', '.'));
                      const qtd = Number(form.quantidade_vendida.replace(',', '.'));
                      if (Number.isFinite(val) && val > 0 && Number.isFinite(qtd) && qtd > 0) {
                        return (val / qtd).toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        });
                      }
                      return '—';
                    })()}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        )}

        <Textarea
          label="Observações"
          placeholder="Detalhes adicionais, número de parcela, contrato, observação contábil…"
          value={form.observacoes}
          onChange={(e) => updateField('observacoes', e.target.value)}
          rows={2}
        />

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}
