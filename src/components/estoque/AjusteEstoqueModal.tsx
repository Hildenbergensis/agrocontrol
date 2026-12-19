import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownCircle, ArrowUpCircle, RotateCcw } from 'lucide-react';
import type { Insumo } from '../../types/erp';
import { useErp } from '../../contexts/ErpContext';
import { formatCurrencyBRL, formatNumber } from '../../lib/format';
import { Badge, Button, Input, Modal, Textarea } from '../ui';

export type TipoAjusteManual = 'ajuste_positivo' | 'ajuste_negativo' | 'devolucao';

interface AjusteEstoqueModalProps {
  open: boolean;
  insumo: Insumo | null;
  onClose: () => void;
}

const AJUSTE_OPTIONS: Array<{
  value: TipoAjusteManual;
  label: string;
  desc: string;
  sign: '+' | '-';
  icon: React.ReactNode;
}> = [
  {
    value: 'ajuste_positivo',
    label: 'Entrada (Ajuste +)',
    desc: 'Sobra de inventário ou correção para mais',
    sign: '+',
    icon: <ArrowUpCircle className="h-5 w-5 text-emerald-600" />,
  },
  {
    value: 'ajuste_negativo',
    label: 'Saída (Ajuste -)',
    desc: 'Perda, quebra, vencimento ou correção para menos',
    sign: '-',
    icon: <ArrowDownCircle className="h-5 w-5 text-red-600" />,
  },
  {
    value: 'devolucao',
    label: 'Devolução (+)',
    desc: 'Retorno de insumo não utilizado no campo',
    sign: '+',
    icon: <RotateCcw className="h-5 w-5 text-sky-600" />,
  },
];

export function AjusteEstoqueModal({ open, insumo, onClose }: AjusteEstoqueModalProps) {
  const { ajustarEstoque, addToast } = useErp();

  const [tipo, setTipo] = useState<TipoAjusteManual>('ajuste_positivo');
  const [quantidade, setQuantidade] = useState('');
  const [custoUnitario, setCustoUnitario] = useState('');
  const [observacao, setObservacao] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && insumo) {
      setTipo('ajuste_positivo');
      setQuantidade('');
      setCustoUnitario(insumo.custo_medio > 0 ? String(insumo.custo_medio) : '');
      setObservacao('');
      setError(null);
    }
  }, [open, insumo]);

  const parsedQtd = Number(quantidade.replace(',', '.'));
  const parsedCusto = custoUnitario.trim() === '' ? undefined : Number(custoUnitario.replace(',', '.'));

  const saldoProjetado = useMemo(() => {
    if (!insumo) return 0;
    if (!Number.isFinite(parsedQtd) || parsedQtd <= 0) return insumo.estoque_atual;
    const delta = tipo === 'ajuste_negativo' ? -parsedQtd : parsedQtd;
    return Number((insumo.estoque_atual + delta).toFixed(4));
  }, [insumo, parsedQtd, tipo]);

  if (!insumo) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!Number.isFinite(parsedQtd) || parsedQtd <= 0) {
      setError('Informe uma quantidade maior que zero.');
      return;
    }
    if (parsedCusto !== undefined && (!Number.isFinite(parsedCusto) || parsedCusto < 0)) {
      setError('O custo unitário deve ser zero ou positivo.');
      return;
    }
    if (!observacao.trim()) {
      setError('A observação/justificativa do ajuste é obrigatória.');
      return;
    }

    setSaving(true);
    try {
      await ajustarEstoque({
        insumo_id: insumo.id,
        tipo,
        quantidade: parsedQtd,
        custo_unitario: parsedCusto,
        observacao: observacao.trim(),
      });
      addToast({
        type: 'success',
        title: 'Estoque ajustado com sucesso',
        description: `${insumo.nome}: novo saldo ${formatNumber(saldoProjetado, 2)} ${insumo.unidade}.`,
      });
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível ajustar o estoque.';
      setError(msg);
      addToast({ type: 'error', title: 'Erro ao ajustar estoque', description: msg });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Ajuste Manual de Estoque"
      subtitle={`${insumo.nome} (${insumo.unidade})`}
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="ajuste-estoque-form"
            loading={saving}
            variant={tipo === 'ajuste_negativo' ? 'danger' : 'primary'}
          >
            Confirmar Ajuste
          </Button>
        </>
      }
    >
      <form id="ajuste-estoque-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500">Saldo Atual</p>
            <p className="text-lg font-bold text-slate-900">
              {formatNumber(insumo.estoque_atual, 2)} {insumo.unidade}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-medium text-slate-500">Custo Médio Atual</p>
            <p className="text-sm font-semibold text-slate-800">
              {formatCurrencyBRL(insumo.custo_medio)} / {insumo.unidade}
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-2">
            Tipo de movimentação
          </label>
          <div className="grid grid-cols-1 gap-2">
            {AJUSTE_OPTIONS.map((opt) => {
              const selected = tipo === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTipo(opt.value)}
                  className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors min-h-[52px] ${
                    selected
                      ? 'border-agro-600 bg-agro-50 ring-1 ring-agro-600'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="shrink-0">{opt.icon}</div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900">{opt.label}</p>
                    <p className="text-xs text-slate-500">{opt.desc}</p>
                  </div>
                  {selected && (
                    <Badge variant={opt.sign === '-' ? 'red' : 'green'}>Selecionado</Badge>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label={`Quantidade (${insumo.unidade}) *`}
            type="number"
            min="0.0001"
            step="any"
            inputMode="decimal"
            placeholder="Ex.: 10"
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            required
          />
          <Input
            label={`Custo unitário (R$ / ${insumo.unidade})`}
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder={String(insumo.custo_medio || 0)}
            value={custoUnitario}
            onChange={(e) => setCustoUnitario(e.target.value)}
            hint="Opcional — padrão: custo médio atual"
          />
        </div>

        {Number.isFinite(parsedQtd) && parsedQtd > 0 && (
          <div
            className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${
              saldoProjetado < 0
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <div className="flex items-center gap-2 text-xs sm:text-sm font-medium">
              {saldoProjetado < 0 && <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />}
              <span>
                Saldo projetado após ajuste:{' '}
                <strong>
                  {formatNumber(saldoProjetado, 2)} {insumo.unidade}
                </strong>
              </span>
            </div>
            {saldoProjetado < 0 && <Badge variant="red">Ficará negativo</Badge>}
          </div>
        )}

        <Textarea
          label="Observação / Justificativa *"
          placeholder="Ex.: Contagem física do galpão em 19/12, embalagem avariada, retorno da aplicação no Talhão 2…"
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          rows={3}
          required
        />

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}
