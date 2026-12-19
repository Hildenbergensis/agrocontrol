import type {
  Atividade,
  AtividadeInsumo,
  Cultura,
  CustoLoteAnimal,
  CustoTalhaoSafra,
  EventoCalendario,
  Fazenda,
  FinanceiroLancamento,
  LoteAnimal,
  Safra,
  Talhao,
  TalhaoSafra,
  TipoEventoCalendario,
} from '../types/erp';
import { escapeHtml, formatCurrencyBRL, formatDateBR, formatNumber } from './format';

export { escapeHtml };

function safeNum(v: number | null | undefined): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function safeDiv(num: number, den: number): number {
  const n = safeNum(num);
  const d = safeNum(den);
  if (d <= 0) return 0;
  const r = n / d;
  return Number.isFinite(r) ? r : 0;
}

/**
 * Calcula o custo médio ponderado na entrada de estoque.
 * Estoque negativo anterior é tratado como 0 para evitar distorção negativa no preço médio.
 */
export function calcularCustoMedioPonderado(
  estoqueAtual: number,
  custoMedioAtual: number,
  qtdEntrada: number,
  valorUnitarioEntrada: number,
): number {
  const est = Math.max(0, safeNum(estoqueAtual));
  const cm = Math.max(0, safeNum(custoMedioAtual));
  const qtd = Math.max(0, safeNum(qtdEntrada));
  const valUnit = Math.max(0, safeNum(valorUnitarioEntrada));

  const novoEstoque = est + qtd;
  if (novoEstoque <= 0) return cm;
  const total = est * cm + qtd * valUnit;
  const result = total / novoEstoque;
  return Number.isFinite(result) ? Number(result.toFixed(4)) : 0;
}

export interface CalcularCustoTalhaoSafraParams {
  talhaoSafra: TalhaoSafra;
  talhao?: Talhao;
  fazenda?: Fazenda;
  safra?: Safra;
  cultura?: Cultura;
  atividades: Atividade[];
  atividadeInsumos: AtividadeInsumo[];
  financeiroLancamentos: FinanceiroLancamento[];
}

export function calcularCustoTalhaoSafra(params: CalcularCustoTalhaoSafraParams): CustoTalhaoSafra {
  const {
    talhaoSafra,
    talhao,
    fazenda,
    safra,
    cultura,
    atividades,
    atividadeInsumos,
    financeiroLancamentos,
  } = params;

  const tsId = talhaoSafra.id;
  const atividadesValidas = atividades.filter(
    (a) => a.talhao_safra_id === tsId && a.status !== 'cancelada',
  );
  const atividadeIds = new Set(atividadesValidas.map((a) => a.id));

  const custoInsumos = atividadeInsumos
    .filter((ai) => atividadeIds.has(ai.atividade_id))
    .reduce((acc, ai) => acc + safeNum(ai.custo_total), 0);

  const custoMaquinas = atividadesValidas.reduce(
    (acc, a) => acc + safeNum(a.custo_maquina_estimado),
    0,
  );

  const lancamentosDiretos = financeiroLancamentos.filter(
    (f) => f.talhao_safra_id === tsId && f.status !== 'cancelado',
  );

  const custoFinanceiroDireto = lancamentosDiretos
    .filter((f) => f.tipo === 'pagar')
    .reduce((acc, f) => acc + safeNum(f.valor), 0);

  const receitaTotal = lancamentosDiretos
    .filter((f) => f.tipo === 'receber')
    .reduce((acc, f) => acc + safeNum(f.valor), 0);

  const custoTotal = custoInsumos + custoMaquinas + custoFinanceiroDireto;
  const areaHa = safeNum(talhaoSafra.area_plantada_ha);
  const prodEst = safeNum(talhaoSafra.producao_estimada);
  const prodReal = safeNum(talhaoSafra.producao_realizada);

  return {
    talhao_safra_id: tsId,
    fazenda_id: talhao?.fazenda_id ?? fazenda?.id ?? '',
    fazenda_nome: fazenda?.nome ?? 'Fazenda não informada',
    talhao_id: talhaoSafra.talhao_id,
    talhao_nome: talhao?.nome ?? 'Talhão',
    safra_id: talhaoSafra.safra_id,
    safra_nome: safra?.nome ?? 'Safra',
    cultura_id: talhaoSafra.cultura_id,
    cultura_nome: cultura?.nome ?? 'Cultura',
    unidade_producao: talhaoSafra.unidade_producao,
    area_plantada_ha: areaHa,
    producao_estimada: prodEst,
    producao_realizada: prodReal,
    custo_insumos: Number(custoInsumos.toFixed(2)),
    custo_maquinas: Number(custoMaquinas.toFixed(2)),
    custo_financeiro_direto: Number(custoFinanceiroDireto.toFixed(2)),
    custo_total: Number(custoTotal.toFixed(2)),
    custo_por_hectare: Number(safeDiv(custoTotal, areaHa).toFixed(2)),
    custo_por_unidade_estimada: Number(safeDiv(custoTotal, prodEst).toFixed(2)),
    custo_por_unidade_realizada: Number(safeDiv(custoTotal, prodReal).toFixed(2)),
    receita_total: Number(receitaTotal.toFixed(2)),
    margem_bruta: Number((receitaTotal - custoTotal).toFixed(2)),
  };
}

export interface CalcularCustoLoteAnimalParams {
  lote: LoteAnimal;
  fazenda?: Fazenda;
  atividades: Atividade[];
  atividadeInsumos: AtividadeInsumo[];
  financeiroLancamentos: FinanceiroLancamento[];
}

export function calcularCustoLoteAnimal(params: CalcularCustoLoteAnimalParams): CustoLoteAnimal {
  const { lote, fazenda, atividades, atividadeInsumos, financeiroLancamentos } = params;

  const atividadesLote = atividades.filter(
    (a) => a.lote_animal_id === lote.id && a.status !== 'cancelada',
  );
  const atividadeIds = new Set(atividadesLote.map((a) => a.id));

  const custoInsumosManejo =
    atividadeInsumos
      .filter((ai) => atividadeIds.has(ai.atividade_id))
      .reduce((acc, ai) => acc + safeNum(ai.custo_total), 0) +
    atividadesLote.reduce((acc, a) => acc + safeNum(a.custo_maquina_estimado), 0);

  const lancamentosLote = financeiroLancamentos.filter(
    (f) => f.lote_animal_id === lote.id && f.status !== 'cancelado',
  );

  const custoFinanceiroDireto = lancamentosLote
    .filter((f) => f.tipo === 'pagar')
    .reduce((acc, f) => acc + safeNum(f.valor), 0);

  const receitaTotal = lancamentosLote
    .filter((f) => f.tipo === 'receber')
    .reduce((acc, f) => acc + safeNum(f.valor), 0);

  const custoTotal = custoInsumosManejo + custoFinanceiroDireto;
  const cabecas = safeNum(lote.quantidade_cabecas);
  const prodAcum = safeNum(lote.producao_acumulada);

  return {
    lote_animal_id: lote.id,
    fazenda_id: lote.fazenda_id,
    fazenda_nome: fazenda?.nome ?? 'Fazenda não informada',
    lote_nome: lote.nome,
    especie: lote.especie,
    quantidade_cabecas: cabecas,
    producao_unidade: lote.producao_unidade,
    producao_acumulada: prodAcum,
    custo_insumos_manejo: Number(custoInsumosManejo.toFixed(2)),
    custo_financeiro_direto: Number(custoFinanceiroDireto.toFixed(2)),
    custo_total: Number(custoTotal.toFixed(2)),
    custo_por_cabeca: Number(safeDiv(custoTotal, cabecas).toFixed(2)),
    custo_por_unidade_producao: Number(safeDiv(custoTotal, prodAcum).toFixed(2)),
    receita_total: Number(receitaTotal.toFixed(2)),
    margem_bruta: Number((receitaTotal - custoTotal).toFixed(2)),
  };
}

/**
 * Calcula a área geodésica aproximada (esfera WGS84 R = 6.378.137 m) de um polígono em hectares.
 *
 * CONVENÇÃO PADRÃO: `coords` deve ser um array de pontos `[lat, lng]` em graus decimais (formato Leaflet).
 * Se seus dados estiverem em GeoJSON `[lng, lat]`, passe `order = 'lngLat'`.
 */
export function calculatePolygonAreaHa(
  coords: Array<[number, number]>,
  order: 'latLng' | 'lngLat' = 'latLng',
): number {
  if (!Array.isArray(coords) || coords.length < 3) return 0;

  const R = 6378137; // Raio equatorial médio em metros (WGS84)
  const rad = Math.PI / 180;

  const getLatLng = (pt: [number, number]): [number, number] =>
    order === 'latLng' ? [pt[0], pt[1]] : [pt[1], pt[0]];

  let areaSum = 0;
  const n = coords.length;
  for (let i = 0; i < n; i++) {
    const p1 = getLatLng(coords[i]);
    const p2 = getLatLng(coords[(i + 1) % n]);
    if (
      !Number.isFinite(p1[0]) ||
      !Number.isFinite(p1[1]) ||
      !Number.isFinite(p2[0]) ||
      !Number.isFinite(p2[1])
    ) {
      return 0;
    }
    const lat1 = p1[0] * rad;
    const lng1 = p1[1] * rad;
    const lat2 = p2[0] * rad;
    const lng2 = p2[1] * rad;
    areaSum += (lng2 - lng1) * (2 + Math.sin(lat1) + Math.sin(lat2));
  }

  const areaM2 = Math.abs((areaSum * R * R) / 2);
  const ha = areaM2 / 10000;
  return Number.isFinite(ha) ? Number(ha.toFixed(4)) : 0;
}

export interface QuotationEmailItemInput {
  descricao: string;
  unidade: string;
  quantidade: number;
  valor_unitario?: number;
}

export interface BuildQuotationEmailInput {
  numeroSequencial: number;
  tipo: 'cotacao' | 'pedido';
  organizacaoNome: string;
  fazendaNome?: string | null;
  fornecedorNome: string;
  dataEmissao: string;
  validadeDias?: number;
  prazoEntrega?: string | null;
  condicaoPagamento?: string | null;
  observacoes?: string | null;
  contatoEmail?: string | null;
  contatoTelefone?: string | null;
  itens: QuotationEmailItemInput[];
}

export interface QuotationEmailContent {
  assunto: string;
  textoPlano: string;
  htmlSeguro: string;
}

/**
 * Monta assunto, corpo em texto plano e HTML seguro (com escapeHtml obrigatório em todos os campos).
 */
export function buildQuotationEmailContent(input: BuildQuotationEmailInput): QuotationEmailContent {
  const docLabel = input.tipo === 'pedido' ? 'Pedido de Compra' : 'Solicitação de Cotação';
  const numFmt = String(input.numeroSequencial).padStart(4, '0');
  const assunto = `${docLabel} #${numFmt} — ${input.organizacaoNome}`;

  const total = input.itens.reduce(
    (acc, item) => acc + safeNum(item.quantidade) * safeNum(item.valor_unitario),
    0,
  );
  const showPrices = input.itens.some((i) => safeNum(i.valor_unitario) > 0);

  const linhasTexto = input.itens
    .map((item, idx) => {
      const qtd = formatNumber(item.quantidade, 2);
      const pricePart = showPrices
        ? ` | Unit.: ${formatCurrencyBRL(item.valor_unitario)} | Subtotal: ${formatCurrencyBRL(safeNum(item.quantidade) * safeNum(item.valor_unitario))}`
        : '';
      return `${idx + 1}. ${item.descricao} — ${qtd} ${item.unidade}${pricePart}`;
    })
    .join('\n');

  const textoPlano = [
    `Olá, ${input.fornecedorNome}.`,
    ``,
    `Segue ${docLabel.toLowerCase()} #${numFmt} emitida por ${input.organizacaoNome}${input.fazendaNome ? ` (${input.fazendaNome})` : ''}.`,
    `Data de emissão: ${formatDateBR(input.dataEmissao)}`,
    input.validadeDias ? `Validade: ${input.validadeDias} dia(s)` : null,
    input.prazoEntrega ? `Prazo de entrega desejado: ${input.prazoEntrega}` : null,
    input.condicaoPagamento ? `Condição de pagamento: ${input.condicaoPagamento}` : null,
    ``,
    `ITENS:`,
    linhasTexto || '(Nenhum item informado)',
    showPrices ? `\nTotal estimado: ${formatCurrencyBRL(total)}` : null,
    input.observacoes ? `\nObservações:\n${input.observacoes}` : null,
    ``,
    `Agradecemos o retorno.`,
    `${input.organizacaoNome}`,
    input.contatoTelefone ? `Telefone: ${input.contatoTelefone}` : null,
    input.contatoEmail ? `E-mail: ${input.contatoEmail}` : null,
  ]
    .filter((line) => line !== null)
    .join('\n');

  const rowsHtml = input.itens
    .map((item) => {
      const subtotal = safeNum(item.quantidade) * safeNum(item.valor_unitario);
      return `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#0f172a;">${escapeHtml(item.descricao)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;color:#334155;">${escapeHtml(formatNumber(item.quantidade, 2))} ${escapeHtml(item.unidade)}</td>
          ${
            showPrices
              ? `<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;color:#334155;">${escapeHtml(formatCurrencyBRL(item.valor_unitario))}</td>
                 <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;color:#0f172a;">${escapeHtml(formatCurrencyBRL(subtotal))}</td>`
              : ''
          }
        </tr>`;
    })
    .join('');

  const htmlSeguro = `
<div style="font-family:Inter,Arial,sans-serif;max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
  <div style="background:#15803d;color:#ffffff;padding:20px 24px;">
    <h1 style="margin:0;font-size:20px;font-weight:700;">${escapeHtml(docLabel)} #${escapeHtml(numFmt)}</h1>
    <p style="margin:4px 0 0;font-size:13px;opacity:0.9;">${escapeHtml(input.organizacaoNome)}${input.fazendaNome ? ` • ${escapeHtml(input.fazendaNome)}` : ''}</p>
  </div>
  <div style="padding:20px 24px;color:#334155;font-size:14px;line-height:1.5;">
    <p style="margin:0 0 12px;">Olá, <strong>${escapeHtml(input.fornecedorNome)}</strong>.</p>
    <p style="margin:0 0 16px;">Encaminhamos os itens para ${escapeHtml(docLabel.toLowerCase())}:</p>
    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;margin-bottom:16px;font-size:13px;">
      <div><strong>Emissão:</strong> ${escapeHtml(formatDateBR(input.dataEmissao))}</div>
      ${input.validadeDias ? `<div><strong>Validade:</strong> ${escapeHtml(String(input.validadeDias))} dia(s)</div>` : ''}
      ${input.prazoEntrega ? `<div><strong>Prazo de entrega:</strong> ${escapeHtml(input.prazoEntrega)}</div>` : ''}
      ${input.condicaoPagamento ? `<div><strong>Condição de pagamento:</strong> ${escapeHtml(input.condicaoPagamento)}</div>` : ''}
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px;">
      <thead>
        <tr style="background:#f0fdf4;color:#14532d;">
          <th style="padding:8px 10px;text-align:left;border-bottom:2px solid #bbf7d0;">Item</th>
          <th style="padding:8px 10px;text-align:right;border-bottom:2px solid #bbf7d0;">Qtd.</th>
          ${
            showPrices
              ? `<th style="padding:8px 10px;text-align:right;border-bottom:2px solid #bbf7d0;">Unitário</th>
                 <th style="padding:8px 10px;text-align:right;border-bottom:2px solid #bbf7d0;">Subtotal</th>`
              : ''
          }
        </tr>
      </thead>
      <tbody>
        ${rowsHtml || '<tr><td colspan="4" style="padding:12px;text-align:center;color:#64748b;">Nenhum item listado</td></tr>'}
      </tbody>
    </table>
    ${showPrices ? `<p style="text-align:right;font-size:15px;font-weight:700;color:#14532d;margin:0 0 16px;">Total estimado: ${escapeHtml(formatCurrencyBRL(total))}</p>` : ''}
    ${input.observacoes ? `<div style="background:#fdf8f3;border:1px solid #faeedf;border-radius:8px;padding:12px;margin-bottom:16px;"><strong>Observações:</strong><br/>${escapeHtml(input.observacoes).replace(/\n/g, '<br/>')}</div>` : ''}
    <p style="margin:16px 0 0;font-size:13px;color:#475569;">
      Atenciosamente,<br/>
      <strong>${escapeHtml(input.organizacaoNome)}</strong>
      ${input.contatoTelefone ? `<br/>Tel.: ${escapeHtml(input.contatoTelefone)}` : ''}
      ${input.contatoEmail ? `<br/>E-mail: ${escapeHtml(input.contatoEmail)}` : ''}
    </p>
  </div>
</div>`.trim();

  return { assunto, textoPlano, htmlSeguro };
}

/**
 * Valida código CAR do Estado de São Paulo (formato oficial: SP-XXXXXXX-XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX).
 * Exemplo válido: SP-3538709-A1B2C3D4E5F678901234567890123456 (aceita com ou sem pontos a cada 4 chars no hash).
 */
export function isValidCarCodeSp(codigo: string): boolean {
  if (!codigo) return false;
  const cleaned = codigo.trim().toUpperCase();
  const compactRegex = /^SP-\d{7}-[A-F0-9]{32}$/;
  const dottedRegex = /^SP-\d{7}-(?:[A-F0-9]{4}\.){7}[A-F0-9]{4}$/;
  return compactRegex.test(cleaned) || dottedRegex.test(cleaned);
}

/**
 * Constrói a lista consolidada de eventos para o calendário operacional/financeiro.
 */
export function buildEventosCalendario(
  lancamentos: FinanceiroLancamento[],
  atividades: Atividade[],
  talhoes: Talhao[],
  lotes: LoteAnimal[],
): EventoCalendario[] {
  const talhaoMap = new Map(talhoes.map((t) => [t.id, t.nome]));
  const loteMap = new Map(lotes.map((l) => [l.id, l.nome]));

  const eventosFinanceiros: EventoCalendario[] = lancamentos
    .filter((f) => f.status !== 'cancelado')
    .map((f) => ({
      id: `fin-${f.id}`,
      data: f.data_vencimento,
      titulo: f.descricao,
      subtitulo:
        f.tipo === 'pagar'
          ? `Conta a pagar • ${f.categoria}`
          : `Conta a receber${f.nf_emitida_numero ? ` • NF ${f.nf_emitida_numero}` : ''}`,
      tipo: f.tipo === 'pagar' ? 'pagar' : 'receber',
      valor: f.valor,
      status: f.status,
      origemId: f.id,
      origemTipo: 'financeiro',
    }));

  const mapTipoAtividade = (tipo: Atividade['tipo']): TipoEventoCalendario => {
    if (tipo === 'pulverizacao_defensivo') return 'defensivo';
    if (tipo === 'adubacao') return 'adubo';
    if (tipo === 'manejo_animal' || tipo === 'vacinacao' || tipo === 'ordenha') {
      return 'manejo_animal';
    }
    return 'outra_atividade';
  };

  const eventosAtividades: EventoCalendario[] = atividades
    .filter((a) => a.status !== 'cancelada')
    .map((a) => {
      const local = a.talhao_id
        ? talhaoMap.get(a.talhao_id) ?? 'Talhão'
        : a.lote_animal_id
          ? loteMap.get(a.lote_animal_id) ?? 'Lote animal'
          : 'Atividade geral';
      return {
        id: `atv-${a.id}`,
        data: a.data_atividade,
        titulo: a.titulo,
        subtitulo: `${local}${a.responsavel ? ` • ${a.responsavel}` : ''}`,
        tipo: mapTipoAtividade(a.tipo),
        status: a.status,
        origemId: a.id,
        origemTipo: 'atividade',
      };
    });

  return [...eventosFinanceiros, ...eventosAtividades].sort((a, b) => a.data.localeCompare(b.data));
}
