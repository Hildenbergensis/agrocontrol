import type {
  CentroCustoTipo,
  Cultura,
  EspecieAnimal,
  Fazenda,
  FinanceiroLancamento,
  LoteAnimal,
  Maquina,
  Safra,
  StatusLancamentoFinanceiro,
  Talhao,
  TalhaoSafra,
  TipoLancamentoFinanceiro,
} from '../../types/erp';
import type { BadgeVariant } from '../ui';

export const CENTRO_CUSTO_LABELS: Record<CentroCustoTipo, string> = {
  fazenda: 'Fazenda (Geral)',
  talhao: 'Talhão',
  cultura_safra: 'Cultura / Safra',
  lote_animal: 'Lote Animal',
  maquina: 'Máquina / Implemento',
  administrativo: 'Administrativo',
};

export const CENTRO_CUSTO_OPTIONS: Array<{ value: CentroCustoTipo; label: string }> = [
  { value: 'cultura_safra', label: 'Cultura / Safra' },
  { value: 'lote_animal', label: 'Lote Animal' },
  { value: 'talhao', label: 'Talhão' },
  { value: 'maquina', label: 'Máquina / Implemento' },
  { value: 'fazenda', label: 'Fazenda (Geral)' },
  { value: 'administrativo', label: 'Administrativo' },
];

export const CATEGORIAS_PAGAR = [
  'Insumos Agrícolas',
  'Sementes e Mudas',
  'Fertilizantes / Adubos',
  'Defensivos',
  'Ração e Nutrição Animal',
  'Medicamentos Veterinários',
  'Combustível e Lubrificantes',
  'Manutenção de Máquinas',
  'Arrendamento / Terra',
  'Frete e Logística',
  'Energia e Água',
  'Serviços Terceirizados',
  'Contabilidade / Escritório',
  'Taxas e Impostos Rurais',
  'Outras Despesas',
];

export const CATEGORIAS_RECEBER = [
  'Venda de Grãos',
  'Venda de Café / Perene',
  'Venda de Hortifruti',
  'Venda de Gado / Arroba',
  'Venda de Leite',
  'Venda de Outros Produtos',
  'Subvenção / Seguro Rural',
  'Outras Receitas',
];

export const FORMAS_PAGAMENTO = [
  'PIX',
  'Transferência / TED',
  'Boleto Bancário',
  'Dinheiro',
  'Cheque',
  'Cartão / Financiamento',
  'Prazo / Safra (Barter)',
];

export const UNIDADES_VENDA = [
  { value: 'saca', label: 'Saca (sc)' },
  { value: 'ton', label: 'Tonelada (t)' },
  { value: '@', label: 'Arroba (@)' },
  { value: 'L', label: 'Litro (L)' },
  { value: 'kg', label: 'Quilograma (kg)' },
  { value: 'caixa', label: 'Caixa (cx)' },
  { value: 'cabeca', label: 'Cabeça (cab.)' },
  { value: 'un', label: 'Unidade (un)' },
];

export const ESPECIE_ANIMAL_LABELS: Record<EspecieAnimal, string> = {
  bovino_corte: 'Bovino de Corte',
  bovino_leite: 'Bovino de Leite',
  suino: 'Suíno',
  aves: 'Aves',
  ovino: 'Ovino',
  equino: 'Equino',
  outros: 'Outros',
};

export function getStatusLabel(status: StatusLancamentoFinanceiro): string {
  switch (status) {
    case 'pendente':
      return 'Pendente';
    case 'pago':
      return 'Pago';
    case 'recebido':
      return 'Recebido';
    case 'atrasado':
      return 'Atrasado';
    case 'cancelado':
      return 'Cancelado';
    default:
      return status;
  }
}

export function getStatusBadgeVariant(status: StatusLancamentoFinanceiro): BadgeVariant {
  switch (status) {
    case 'pago':
    case 'recebido':
      return 'green';
    case 'pendente':
      return 'amber';
    case 'atrasado':
      return 'red';
    case 'cancelado':
      return 'slate';
    default:
      return 'slate';
  }
}

export function getEffectiveStatus(
  lancamento: FinanceiroLancamento,
  hojeISO: string,
): StatusLancamentoFinanceiro {
  if (
    lancamento.status === 'pendente' &&
    lancamento.data_vencimento &&
    lancamento.data_vencimento.slice(0, 10) < hojeISO
  ) {
    return 'atrasado';
  }
  return lancamento.status;
}

export function isOpenLancamento(status: StatusLancamentoFinanceiro): boolean {
  return status === 'pendente' || status === 'atrasado';
}

export function getSettledStatus(tipo: TipoLancamentoFinanceiro): StatusLancamentoFinanceiro {
  return tipo === 'pagar' ? 'pago' : 'recebido';
}

export interface CentroCustoLookup {
  fazendas: Fazenda[];
  talhoes: Talhao[];
  safras: Safra[];
  culturas: Cultura[];
  talhaoSafras: TalhaoSafra[];
  lotesAnimais: LoteAnimal[];
  maquinas: Maquina[];
}

export function resolveCentroCustoDetalhe(
  lancamento: FinanceiroLancamento,
  lookup: CentroCustoLookup,
): { tipoLabel: string; detalhe: string } {
  const tipoLabel = CENTRO_CUSTO_LABELS[lancamento.centro_custo_tipo] ?? lancamento.centro_custo_tipo;

  if (lancamento.centro_custo_tipo === 'cultura_safra' && lancamento.talhao_safra_id) {
    const ts = lookup.talhaoSafras.find((item) => item.id === lancamento.talhao_safra_id);
    if (ts) {
      const talhao = lookup.talhoes.find((t) => t.id === ts.talhao_id);
      const cultura = lookup.culturas.find((c) => c.id === ts.cultura_id);
      const safra = lookup.safras.find((s) => s.id === ts.safra_id);
      return {
        tipoLabel,
        detalhe: `${talhao?.nome ?? 'Talhão'} • ${cultura?.nome ?? 'Cultura'} (${safra?.nome ?? 'Safra'})`,
      };
    }
  }

  if (lancamento.centro_custo_tipo === 'lote_animal' && lancamento.lote_animal_id) {
    const lote = lookup.lotesAnimais.find((l) => l.id === lancamento.lote_animal_id);
    if (lote) {
      return { tipoLabel, detalhe: lote.nome };
    }
  }

  if (lancamento.centro_custo_tipo === 'talhao' && lancamento.talhao_id) {
    const talhao = lookup.talhoes.find((t) => t.id === lancamento.talhao_id);
    if (talhao) {
      return { tipoLabel, detalhe: talhao.nome };
    }
  }

  if (lancamento.centro_custo_tipo === 'maquina' && lancamento.maquina_id) {
    const maquina = lookup.maquinas.find((m) => m.id === lancamento.maquina_id);
    if (maquina) {
      return { tipoLabel, detalhe: maquina.nome };
    }
  }

  if (lancamento.centro_custo_tipo === 'fazenda' && lancamento.fazenda_id) {
    const fazenda = lookup.fazendas.find((f) => f.id === lancamento.fazenda_id);
    if (fazenda) {
      return { tipoLabel, detalhe: fazenda.nome };
    }
  }

  if (lancamento.centro_custo_tipo === 'administrativo') {
    const fazenda = lancamento.fazenda_id
      ? lookup.fazendas.find((f) => f.id === lancamento.fazenda_id)
      : undefined;
    return { tipoLabel, detalhe: fazenda ? `Geral — ${fazenda.nome}` : 'Despesa / Receita geral' };
  }

  return { tipoLabel, detalhe: '—' };
}

/**
 * Escapa uma célula CSV prevenindo CSV Formula Injection (DDE / Excel / Calc)
 * e seguindo RFC 4180 para aspas, vírgulas, ponto-e-vírgula e quebras de linha.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);

  // Previne formula injection prefixando qualquer valor que comece com =, +, -, @ (mesmo após espaços) ou \t, \r, \n
  if (/^\s*[=+\-@]|^[\t\r\n]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",;\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
  separator = ';',
): string {
  const headerLine = headers.map(escapeCsvCell).join(separator);
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(separator));
  return `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}`;
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): void {
  const content = buildCsvContent(headers, rows, ';');
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
