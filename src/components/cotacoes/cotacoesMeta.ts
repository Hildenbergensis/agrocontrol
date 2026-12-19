import type { BadgeVariant } from '../ui';
import type { StatusCotacao, TipoCotacao } from '../../types/erp';

export const STATUS_COTACAO_META: Record<
  StatusCotacao,
  {
    label: string;
    shortLabel: string;
    variant: BadgeVariant;
    stepOrder: number;
  }
> = {
  rascunho: { label: 'Rascunho', shortLabel: 'Rascunho', variant: 'slate', stepOrder: 1 },
  enviada: { label: 'Enviada', shortLabel: 'Enviada', variant: 'blue', stepOrder: 2 },
  respondida: { label: 'Respondida', shortLabel: 'Respondida', variant: 'purple', stepOrder: 3 },
  aprovada: { label: 'Aprovada', shortLabel: 'Aprovada', variant: 'amber', stepOrder: 4 },
  pedido_emitido: {
    label: 'Pedido Emitido',
    shortLabel: 'Pedido Emitido',
    variant: 'green',
    stepOrder: 5,
  },
  recebida: { label: 'Recebida', shortLabel: 'Recebida', variant: 'green', stepOrder: 6 },
  cancelada: { label: 'Cancelada', shortLabel: 'Cancelada', variant: 'red', stepOrder: 0 },
};

export const STATUS_FLUXO_ORDEM: StatusCotacao[] = [
  'rascunho',
  'enviada',
  'respondida',
  'aprovada',
  'pedido_emitido',
  'recebida',
];

export const STATUS_OPTIONS_FILTER: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'Todos os status' },
  { value: 'rascunho', label: 'Rascunho' },
  { value: 'enviada', label: 'Enviada (Aguardando resposta)' },
  { value: 'respondida', label: 'Respondida' },
  { value: 'aprovada', label: 'Aprovada' },
  { value: 'pedido_emitido', label: 'Pedido Emitido' },
  { value: 'recebida', label: 'Recebida' },
  { value: 'cancelada', label: 'Cancelada' },
];

export const TIPO_COTACAO_LABEL: Record<TipoCotacao, string> = {
  cotacao: 'Cotação',
  pedido: 'Pedido de Compra',
};

export function formatCotacaoNumero(numero: number): string {
  return `#${String(numero || 0).padStart(4, '0')}`;
}

export function isValidEmailClient(email: string): boolean {
  if (!email) return false;
  const trimmed = email.trim();
  if (/[\r\n\0]/.test(trimmed)) return false;
  return /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/.test(
    trimmed,
  );
}
