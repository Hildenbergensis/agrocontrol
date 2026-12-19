import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { FinanceiroLancamento } from '../../types/erp';
import { formatCurrencyBRL, formatDateBR, todayLocalISO } from '../../lib/format';
import { Button, Input, Modal } from '../ui';

export interface LiquidacaoModalProps {
  open: boolean;
  lancamento: FinanceiroLancamento | null;
  onClose: () => void;
  onConfirm: (id: string, dataLiquidacao: string) => Promise<void>;
}

export function LiquidacaoModal({ open, lancamento, onClose, onConfirm }: LiquidacaoModalProps) {
  const [dataLiquidacao, setDataLiquidacao] = useState<string>(todayLocalISO());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDataLiquidacao(todayLocalISO());
      setError(null);
    }
  }, [open, lancamento?.id]);

  if (!lancamento) return null;

  const isPagar = lancamento.tipo === 'pagar';
  const acaoLabel = isPagar ? 'Marcar como Pago' : 'Marcar como Recebido';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dataLiquidacao) {
      setError('Informe a data de liquidação.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onConfirm(lancamento.id, dataLiquidacao);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível liquidar o lançamento.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={acaoLabel}
      subtitle="Confirme a data efetiva da baixa financeira"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            icon={<CheckCircle2 className="h-4 w-4" />}
            loading={saving}
            onClick={handleSubmit}
          >
            Confirmar {isPagar ? 'Pagamento' : 'Recebimento'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 text-sm">
          <p className="font-semibold text-slate-900">{lancamento.descricao}</p>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>Vencimento: {formatDateBR(lancamento.data_vencimento)}</span>
            <strong className={`text-sm ${isPagar ? 'text-red-700' : 'text-emerald-700'}`}>
              {formatCurrencyBRL(lancamento.valor)}
            </strong>
          </div>
          {lancamento.nf_emitida_numero && (
            <p className="text-xs text-sky-800">
              NF Emitida: <strong>{lancamento.nf_emitida_numero}</strong>
              {lancamento.nf_emitida_serie ? ` • Série ${lancamento.nf_emitida_serie}` : ''}
            </p>
          )}
        </div>

        <Input
          label={isPagar ? 'Data do Pagamento *' : 'Data do Recebimento *'}
          type="date"
          value={dataLiquidacao}
          onChange={(e) => setDataLiquidacao(e.target.value)}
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
