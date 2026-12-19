import { describe, expect, it, beforeEach } from 'vitest';
import {
  buildEventosCalendario,
  buildQuotationEmailContent,
  calcularCustoLoteAnimal,
  calcularCustoMedioPonderado,
  calcularCustoTalhaoSafra,
  calculatePolygonAreaHa,
  escapeHtml,
  isValidCarCodeSp,
} from '../lib/calculations';
import { addDaysISO, formatDateBR, formatTimestampBR } from '../lib/format';
import { createDemoSeed } from '../data/demoSeed';
import {
  configureErpRepository,
  loadAllErpData,
  registrarApontamento,
  registrarNotaFiscalEntrada,
  resetDemoStore,
} from '../services/erpRepository';
import type {
  Atividade,
  AtividadeInsumo,
  FinanceiroLancamento,
  LoteAnimal,
  Talhao,
  TalhaoSafra,
} from '../types/erp';

describe('calcularCustoMedioPonderado', () => {
  it('calcula corretamente quando o estoque inicial é zero', () => {
    expect(calcularCustoMedioPonderado(0, 0, 10, 50)).toBe(50);
  });

  it('trata estoque anterior negativo (pós-sync offline) como zero', () => {
    expect(calcularCustoMedioPonderado(-5, 100, 10, 40)).toBe(40);
  });

  it('calcula média ponderada em entradas subsequentes', () => {
    // (10 * 100 + 20 * 130) / 30 = 3600 / 30 = 120
    expect(calcularCustoMedioPonderado(10, 100, 20, 130)).toBe(120);
  });

  it('retorna custo médio atual se quantidade de entrada for zero', () => {
    expect(calcularCustoMedioPonderado(10, 85.5, 0, 200)).toBe(85.5);
    expect(calcularCustoMedioPonderado(0, 0, 0, 200)).toBe(0);
  });
});

describe('calcularCustoTalhaoSafra', () => {
  const baseTs: TalhaoSafra = {
    id: 'ts-1',
    organizacao_id: 'org-1',
    talhao_id: 't-1',
    safra_id: 's-1',
    cultura_id: 'c-1',
    area_plantada_ha: 10,
    data_plantio: '2025-10-01',
    data_colheita_prevista: '2026-02-15',
    data_colheita_real: null,
    producao_estimada: 600,
    producao_realizada: 650,
    unidade_producao: 'saca',
    status: 'colhida',
    created_at: '',
    updated_at: '',
  };

  it('soma insumos, máquinas e despesas financeiras diretas e calcula custos/margem', () => {
    const atividades: Atividade[] = [
      {
        id: 'atv-1',
        organizacao_id: 'org-1',
        client_uuid: 'u-1',
        tipo: 'pulverizacao_defensivo',
        titulo: 'Pulverização',
        data_atividade: '2025-11-01',
        fazenda_id: 'f-1',
        talhao_id: 't-1',
        talhao_safra_id: 'ts-1',
        lote_animal_id: null,
        maquina_id: 'm-1',
        horas_maquina: 5,
        custo_maquina_estimado: 500,
        area_trabalhada_ha: 10,
        responsavel: 'João',
        clima: null,
        condicao_aplicacao: null,
        observacoes: null,
        status: 'realizada',
        sync_status: 'synced',
        created_by: null,
        created_at: '',
        updated_at: '',
      },
      {
        // Atividade cancelada NÃO deve entrar no custo
        id: 'atv-cancelada',
        organizacao_id: 'org-1',
        client_uuid: 'u-2',
        tipo: 'adubacao',
        titulo: 'Cancelada',
        data_atividade: '2025-11-02',
        fazenda_id: 'f-1',
        talhao_id: 't-1',
        talhao_safra_id: 'ts-1',
        lote_animal_id: null,
        maquina_id: null,
        horas_maquina: 0,
        custo_maquina_estimado: 9999,
        area_trabalhada_ha: 10,
        responsavel: null,
        clima: null,
        condicao_aplicacao: null,
        observacoes: null,
        status: 'cancelada',
        sync_status: 'synced',
        created_by: null,
        created_at: '',
        updated_at: '',
      },
    ];

    const atividadeInsumos: AtividadeInsumo[] = [
      {
        id: 'ai-1',
        organizacao_id: 'org-1',
        atividade_id: 'atv-1',
        insumo_id: 'ins-1',
        quantidade: 20,
        unidade: 'L',
        dose_por_ha: 2,
        custo_unitario_momento: 50,
        custo_total: 1000,
      },
      {
        id: 'ai-cancelado',
        organizacao_id: 'org-1',
        atividade_id: 'atv-cancelada',
        insumo_id: 'ins-1',
        quantidade: 100,
        unidade: 'L',
        dose_por_ha: 10,
        custo_unitario_momento: 50,
        custo_total: 5000,
      },
    ];

    const financeiroLancamentos: FinanceiroLancamento[] = [
      {
        id: 'fin-1',
        organizacao_id: 'org-1',
        tipo: 'pagar',
        descricao: 'Frete',
        categoria: 'Serviços',
        valor: 1500,
        data_emissao: '2025-11-01',
        data_vencimento: '2025-11-15',
        data_liquidacao: null,
        status: 'pendente',
        forma_pagamento: 'PIX',
        fornecedor_id: null,
        cliente_id: null,
        nota_fiscal_entrada_id: null,
        nf_emitida_numero: null,
        nf_emitida_serie: null,
        nf_emitida_chave: null,
        nf_emitida_data: null,
        quantidade_vendida: null,
        unidade_vendida: null,
        centro_custo_tipo: 'cultura_safra',
        fazenda_id: 'f-1',
        talhao_id: 't-1',
        talhao_safra_id: 'ts-1',
        lote_animal_id: null,
        maquina_id: null,
        observacoes: null,
        created_by: null,
        created_at: '',
        updated_at: '',
      },
      {
        id: 'fin-2',
        organizacao_id: 'org-1',
        tipo: 'receber',
        descricao: 'Venda Soja',
        categoria: 'Grãos',
        valor: 8000,
        data_emissao: '2026-02-20',
        data_vencimento: '2026-03-01',
        data_liquidacao: null,
        status: 'pendente',
        forma_pagamento: 'TED',
        fornecedor_id: null,
        cliente_id: 'cli-1',
        nota_fiscal_entrada_id: null,
        nf_emitida_numero: '000101',
        nf_emitida_serie: '1',
        nf_emitida_chave: null,
        nf_emitida_data: '2026-02-20',
        quantidade_vendida: 65,
        unidade_vendida: 'saca',
        centro_custo_tipo: 'cultura_safra',
        fazenda_id: 'f-1',
        talhao_id: 't-1',
        talhao_safra_id: 'ts-1',
        lote_animal_id: null,
        maquina_id: null,
        observacoes: null,
        created_by: null,
        created_at: '',
        updated_at: '',
      },
    ];

    const res = calcularCustoTalhaoSafra({
      talhaoSafra: baseTs,
      atividades,
      atividadeInsumos,
      financeiroLancamentos,
    });

    expect(res.custo_insumos).toBe(1000);
    expect(res.custo_maquinas).toBe(500);
    expect(res.custo_financeiro_direto).toBe(1500);
    expect(res.custo_total).toBe(3000);
    expect(res.custo_por_hectare).toBe(300);
    expect(res.custo_por_unidade_estimada).toBe(5);
    expect(res.custo_por_unidade_realizada).toBe(4.62);
    expect(res.receita_total).toBe(8000);
    expect(res.margem_bruta).toBe(5000);
  });

  it('protege contra divisão por zero (área 0 e produção 0) sem NaN/Infinity', () => {
    const res = calcularCustoTalhaoSafra({
      talhaoSafra: { ...baseTs, area_plantada_ha: 0, producao_estimada: 0, producao_realizada: 0 },
      atividades: [],
      atividadeInsumos: [],
      financeiroLancamentos: [],
    });

    expect(res.custo_por_hectare).toBe(0);
    expect(res.custo_por_unidade_estimada).toBe(0);
    expect(res.custo_por_unidade_realizada).toBe(0);
    expect(Number.isFinite(res.custo_por_hectare)).toBe(true);
    expect(Number.isFinite(res.custo_por_unidade_estimada)).toBe(true);
    expect(Number.isFinite(res.custo_por_unidade_realizada)).toBe(true);
  });
});

describe('calcularCustoLoteAnimal', () => {
  const baseLote: LoteAnimal = {
    id: 'lote-1',
    organizacao_id: 'org-1',
    fazenda_id: 'f-1',
    talhao_id: 't-4',
    safra_id: 's-1',
    nome: 'Nelore Teste',
    especie: 'bovino_corte',
    raca: 'Nelore',
    quantidade_cabecas: 20,
    peso_medio_kg: 400,
    producao_unidade: 'arroba',
    producao_acumulada: 100,
    status: 'ativo',
    observacoes: null,
    created_at: '',
    updated_at: '',
  };

  it('calcula custo por cabeça, custo por unidade de produção e margem', () => {
    const atividades: Atividade[] = [
      {
        id: 'atv-l1',
        organizacao_id: 'org-1',
        client_uuid: 'ul-1',
        tipo: 'manejo_animal',
        titulo: 'Ração',
        data_atividade: '2025-11-10',
        fazenda_id: 'f-1',
        talhao_id: 't-4',
        talhao_safra_id: null,
        lote_animal_id: 'lote-1',
        maquina_id: null,
        horas_maquina: 0,
        custo_maquina_estimado: 200,
        area_trabalhada_ha: null,
        responsavel: null,
        clima: null,
        condicao_aplicacao: null,
        observacoes: null,
        status: 'realizada',
        sync_status: 'synced',
        created_by: null,
        created_at: '',
        updated_at: '',
      },
    ];
    const atividadeInsumos: AtividadeInsumo[] = [
      {
        id: 'ail-1',
        organizacao_id: 'org-1',
        atividade_id: 'atv-l1',
        insumo_id: 'ins-racao',
        quantidade: 400,
        unidade: 'kg',
        dose_por_ha: null,
        custo_unitario_momento: 2,
        custo_total: 800,
      },
    ];
    const financeiroLancamentos: FinanceiroLancamento[] = [
      {
        id: 'fin-l1',
        organizacao_id: 'org-1',
        tipo: 'pagar',
        descricao: 'Veterinário',
        categoria: 'Pecuária',
        valor: 1000,
        data_emissao: '2025-11-10',
        data_vencimento: '2025-11-20',
        data_liquidacao: null,
        status: 'pendente',
        forma_pagamento: 'PIX',
        fornecedor_id: null,
        cliente_id: null,
        nota_fiscal_entrada_id: null,
        nf_emitida_numero: null,
        nf_emitida_serie: null,
        nf_emitida_chave: null,
        nf_emitida_data: null,
        quantidade_vendida: null,
        unidade_vendida: null,
        centro_custo_tipo: 'lote_animal',
        fazenda_id: 'f-1',
        talhao_id: null,
        talhao_safra_id: null,
        lote_animal_id: 'lote-1',
        maquina_id: null,
        observacoes: null,
        created_by: null,
        created_at: '',
        updated_at: '',
      },
      {
        id: 'fin-l2',
        organizacao_id: 'org-1',
        tipo: 'receber',
        descricao: 'Venda parcial',
        categoria: 'Venda de Gado',
        valor: 5000,
        data_emissao: '2025-11-15',
        data_vencimento: '2025-11-25',
        data_liquidacao: null,
        status: 'recebido',
        forma_pagamento: 'TED',
        fornecedor_id: null,
        cliente_id: null,
        nota_fiscal_entrada_id: null,
        nf_emitida_numero: '000202',
        nf_emitida_serie: '1',
        nf_emitida_chave: null,
        nf_emitida_data: '2025-11-15',
        quantidade_vendida: 20,
        unidade_vendida: 'arroba',
        centro_custo_tipo: 'lote_animal',
        fazenda_id: 'f-1',
        talhao_id: null,
        talhao_safra_id: null,
        lote_animal_id: 'lote-1',
        maquina_id: null,
        observacoes: null,
        created_by: null,
        created_at: '',
        updated_at: '',
      },
    ];

    const res = calcularCustoLoteAnimal({
      lote: baseLote,
      atividades,
      atividadeInsumos,
      financeiroLancamentos,
    });

    expect(res.custo_insumos_manejo).toBe(1000);
    expect(res.custo_financeiro_direto).toBe(1000);
    expect(res.custo_total).toBe(2000);
    expect(res.custo_por_cabeca).toBe(100);
    expect(res.custo_por_unidade_producao).toBe(20);
    expect(res.receita_total).toBe(5000);
    expect(res.margem_bruta).toBe(3000);
  });

  it('protege contra divisão por zero (0 cabeças, 0 produção)', () => {
    const res = calcularCustoLoteAnimal({
      lote: { ...baseLote, quantidade_cabecas: 0, producao_acumulada: 0 },
      atividades: [],
      atividadeInsumos: [],
      financeiroLancamentos: [],
    });
    expect(res.custo_por_cabeca).toBe(0);
    expect(res.custo_por_unidade_producao).toBe(0);
  });
});

describe('calculatePolygonAreaHa', () => {
  it('calcula área consistente em Piracicaba/SP tanto em latLng quanto em lngLat', () => {
    const ringLngLat: Array<[number, number]> = [
      [-47.6915, -22.6955],
      [-47.683, -22.6955],
      [-47.683, -22.7015],
      [-47.6915, -22.7015],
      [-47.6915, -22.6955],
    ];
    const ringLatLng: Array<[number, number]> = ringLngLat.map(([lng, lat]) => [lat, lng]);

    const areaFromLatLng = calculatePolygonAreaHa(ringLatLng, 'latLng');
    const areaFromLngLat = calculatePolygonAreaHa(ringLngLat, 'lngLat');

    expect(areaFromLatLng).toBeGreaterThan(50);
    expect(areaFromLatLng).toBeLessThan(65);
    expect(areaFromLatLng).toBeCloseTo(areaFromLngLat, 4);
  });

  it('retorna 0 para polígonos com menos de 3 vértices ou coordenadas inválidas', () => {
    expect(calculatePolygonAreaHa([])).toBe(0);
    expect(
      calculatePolygonAreaHa([
        [-22.7, -47.6],
        [-22.71, -47.61],
      ]),
    ).toBe(0);
    expect(
      calculatePolygonAreaHa([
        [-22.7, Number.NaN],
        [-22.71, -47.61],
        [-22.72, -47.62],
      ]),
    ).toBe(0);
  });
});

describe('escapeHtml e buildQuotationEmailContent', () => {
  it('escapa tags HTML e aspas corretamente', () => {
    expect(escapeHtml(`<script>alert("xss")</script> & 'ok'`)).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;ok&#39;',
    );
  });

  it('gera assunto, texto plano e HTML seguro sem scripts injetados', () => {
    const content = buildQuotationEmailContent({
      numeroSequencial: 7,
      tipo: 'cotacao',
      organizacaoNome: 'Fazenda <b>Segura</b>',
      fornecedorNome: 'Forn "X" <script>alert(1)</script>',
      dataEmissao: '2026-01-15',
      validadeDias: 7,
      observacoes: 'Linha 1\n<img src=x onerror=alert(2)>',
      itens: [
        {
          descricao: 'Adubo <script>bad()</script>',
          unidade: 'ton',
          quantidade: 2,
          valor_unitario: 3000,
        },
      ],
    });

    expect(content.assunto).toContain('#0007');
    expect(content.textoPlano).toContain('15/01/2026');
    expect(content.textoPlano).toContain('6.000,00');
    expect(content.htmlSeguro).not.toContain('<script>');
    expect(content.htmlSeguro).not.toContain('<img src=x');
    expect(content.htmlSeguro).toContain('&lt;script&gt;bad()&lt;/script&gt;');
    expect(content.htmlSeguro).toContain('&lt;img src=x onerror=alert(2)&gt;');
    expect(content.htmlSeguro).toContain('&lt;b&gt;Segura&lt;/b&gt;');
  });
});

describe('isValidCarCodeSp', () => {
  it('aceita códigos CAR-SP compactos e com pontos no hash', () => {
    expect(isValidCarCodeSp('SP-3538709-A1B2C3D4E5F678901234567890123456')).toBe(true);
    expect(isValidCarCodeSp('sp-3538709-a1b2.c3d4.e5f6.7890.1234.5678.9012.3456')).toBe(true);
  });

  it('rejeita outros estados, formatos incompletos e tentativas de CQL injection', () => {
    expect(isValidCarCodeSp('MG-3538709-A1B2C3D4E5F678901234567890123456')).toBe(false);
    expect(isValidCarCodeSp('SP-3538709-1234')).toBe(false);
    expect(isValidCarCodeSp("SP-3538709-' OR '1'='1")).toBe(false);
    expect(isValidCarCodeSp("SP-3538709-A1B2C3D4E5F678901234567890123456' OR 1=1--")).toBe(false);
    expect(isValidCarCodeSp('')).toBe(false);
  });
});

describe('formatDateBR, formatTimestampBR e addDaysISO (sem bug UTC)', () => {
  it('formata YYYY-MM-DD diretamente sem deslocamento e converte timestamps ISO para o fuso local', () => {
    expect(formatDateBR('2026-01-01')).toBe('01/01/2026');
    expect(formatDateBR('2026-12-31')).toBe('31/12/2026');
    const utcMidnight = '2026-12-31T00:00:00Z';
    const localDt = new Date(utcMidnight);
    const expectedLocal = `${String(localDt.getDate()).padStart(2, '0')}/${String(localDt.getMonth() + 1).padStart(2, '0')}/${localDt.getFullYear()}`;
    expect(formatDateBR(utcMidnight)).toBe(expectedLocal);
    expect(formatTimestampBR(utcMidnight)).toContain(expectedLocal);
    expect(formatDateBR(null)).toBe('—');
  });

  it('soma dias mantendo fuso local e virada de mês/ano', () => {
    expect(addDaysISO('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysISO('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('buildEventosCalendario', () => {
  it('combina eventos financeiros e atividades tipadas em ordem cronológica', () => {
    const seed = createDemoSeed();
    const talhoes: Talhao[] = seed.talhoes;
    const eventos = buildEventosCalendario(
      seed.financeiroLancamentos,
      seed.atividades,
      talhoes,
      seed.lotesAnimais,
    );

    const tipos = new Set(eventos.map((e) => e.tipo));
    expect(tipos.has('pagar')).toBe(true);
    expect(tipos.has('receber')).toBe(true);
    expect(tipos.has('defensivo')).toBe(true);
    expect(tipos.has('adubo')).toBe(true);
    expect(tipos.has('manejo_animal')).toBe(true);

    for (let i = 1; i < eventos.length; i++) {
      expect(eventos[i].data >= eventos[i - 1].data).toBe(true);
    }
  });
});

describe('Fluxo erpRepository em modo demo (NF Entrada + Idempotência de Apontamento)', () => {
  beforeEach(() => {
    configureErpRepository({ mode: 'demo' });
    resetDemoStore();
  });

  it('registra NF de entrada atualizando estoque, custo médio, movimentações e conta a pagar', async () => {
    const before = await loadAllErpData();
    const insumo = before.insumos[0]; // Glifosato: 140 L, R$ 36,50
    const forn = before.fornecedores[0];
    const faz = before.fazendas[0];

    const qtdEntrada = 60;
    const valorUnitEntrada = 46.5;
    const expectedCustoMedio = calcularCustoMedioPonderado(
      insumo.estoque_atual,
      insumo.custo_medio,
      qtdEntrada,
      valorUnitEntrada,
    );

    const { notaFiscal } = await registrarNotaFiscalEntrada({
      fazenda_id: faz.id,
      fornecedor_id: forn.id,
      numero: '999001',
      serie: '1',
      data_emissao: '2026-01-10',
      data_entrada: '2026-01-10',
      gerar_conta_pagar: true,
      data_vencimento_conta: '2026-02-10',
      itens: [
        {
          insumo_id: insumo.id,
          descricao: insumo.nome,
          unidade: insumo.unidade,
          quantidade: qtdEntrada,
          valor_unitario: valorUnitEntrada,
          lote_fabricante: 'LT-2026-A',
          data_validade: '2028-01-10',
        },
      ],
    });

    const after = await loadAllErpData();
    const insumoAfter = after.insumos.find((i) => i.id === insumo.id)!;

    expect(insumoAfter.estoque_atual).toBeCloseTo(insumo.estoque_atual + qtdEntrada, 4);
    expect(insumoAfter.custo_medio).toBeCloseTo(expectedCustoMedio, 4);
    expect(
      after.movimentacoesEstoque.some(
        (m) => m.tipo === 'entrada_nf' && m.insumo_id === insumo.id && m.quantidade === qtdEntrada,
      ),
    ).toBe(true);
    expect(
      after.financeiroLancamentos.some(
        (f) => f.tipo === 'pagar' && f.nota_fiscal_entrada_id === notaFiscal.id,
      ),
    ).toBe(true);
  });

  it('garante idempotência por client_uuid evitando baixa dupla de estoque no reenvio offline', async () => {
    const before = await loadAllErpData();
    const insumo = before.insumos[0];
    const faz = before.fazendas[0];
    const talhao = before.talhoes[0];
    const clientUuid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

    const first = await registrarApontamento({
      client_uuid: clientUuid,
      tipo: 'pulverizacao_defensivo',
      titulo: 'Pulverização Teste Idempotência',
      data_atividade: '2026-01-15',
      fazenda_id: faz.id,
      talhao_id: talhao.id,
      area_trabalhada_ha: 10,
      status: 'realizada',
      insumos: [
        {
          insumo_id: insumo.id,
          quantidade: 15,
          unidade: insumo.unidade,
          dose_por_ha: 1.5,
        },
      ],
    });

    // Reenvia o MESMO client_uuid (simulando retry pós-offline)
    const second = await registrarApontamento({
      client_uuid: clientUuid,
      tipo: 'pulverizacao_defensivo',
      titulo: 'Pulverização Teste Idempotência',
      data_atividade: '2026-01-15',
      fazenda_id: faz.id,
      talhao_id: talhao.id,
      area_trabalhada_ha: 10,
      status: 'realizada',
      insumos: [
        {
          insumo_id: insumo.id,
          quantidade: 15,
          unidade: insumo.unidade,
          dose_por_ha: 1.5,
        },
      ],
    });

    const after = await loadAllErpData();
    const insumoAfter = after.insumos.find((i) => i.id === insumo.id)!;

    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.atividade.id).toBe(first.atividade.id);
    // Estoque deve ter baixado APENAS 15 (e não 30)
    expect(insumoAfter.estoque_atual).toBeCloseTo(insumo.estoque_atual - 15, 4);
    expect(after.atividades.filter((a) => a.client_uuid === clientUuid)).toHaveLength(1);
  });
});
