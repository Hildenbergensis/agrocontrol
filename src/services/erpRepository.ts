import type {
  Atividade,
  AtividadeInsumo,
  CarSpResult,
  CategoriaPersonalizada,
  Cliente,
  Cotacao,
  CotacaoItem,
  Cultura,
  Fazenda,
  FazendaCar,
  FinanceiroLancamento,
  Fornecedor,
  Insumo,
  LoteAnimal,
  Maquina,
  NotaFiscalEntrada,
  NotaFiscalEntradaItem,
  Organizacao,
  RegistrarApontamentoInput,
  RegistrarNotaFiscalInput,
  Safra,
  SnapshotDadosErp,
  StatusLancamentoFinanceiro,
  Talhao,
  TalhaoSafra,
} from '../types/erp';
import { createDemoSeed, DEMO_ORG_ID, DEMO_USER_ID } from '../data/demoSeed';
import { calcularCustoMedioPonderado, isValidCarCodeSp } from '../lib/calculations';
import { addDaysISO, generateUuid, todayLocalISO } from '../lib/format';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const DEMO_STORE_KEY = 'agrocontrol_demo_store_v1';

export type ErpMode = 'supabase' | 'demo';

let currentMode: ErpMode = isSupabaseConfigured ? 'supabase' : 'demo';
let currentOrgId: string | null = currentMode === 'demo' ? DEMO_ORG_ID : null;
let currentUserId: string | null = currentMode === 'demo' ? DEMO_USER_ID : null;

let memoryDemoStore: SnapshotDadosErp | null = null;

export function configureErpRepository(opts: {
  mode: ErpMode;
  organizacaoId?: string | null;
  userId?: string | null;
}): void {
  currentMode = opts.mode;
  currentOrgId = opts.organizacaoId ?? (opts.mode === 'demo' ? DEMO_ORG_ID : null);
  currentUserId = opts.userId ?? (opts.mode === 'demo' ? DEMO_USER_ID : null);
}

export function getErpMode(): ErpMode {
  return currentMode;
}

function isDemo(): boolean {
  return currentMode === 'demo' || !supabase;
}

function requireOrgId(): string {
  if (!currentOrgId) {
    throw new Error('Organização ativa não identificada. Faça login ou entre no Modo Demonstração.');
  }
  return currentOrgId;
}

function readDemoStore(): SnapshotDadosErp {
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(DEMO_STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SnapshotDadosErp;
        if (parsed && Array.isArray(parsed.fazendas)) {
          const normalized = {
            ...parsed,
            fazendaCars: Array.isArray(parsed.fazendaCars) ? parsed.fazendaCars : [],
            categoriasPersonalizadas: Array.isArray(parsed.categoriasPersonalizadas)
              ? parsed.categoriasPersonalizadas
              : [],
          };
          memoryDemoStore = normalized;
          return normalized;
        }
      }
    } catch {
      // Fallback para seed
    }
  }
  if (!memoryDemoStore) {
    memoryDemoStore = createDemoSeed();
    writeDemoStore(memoryDemoStore);
  }
  return memoryDemoStore;
}

function writeDemoStore(store: SnapshotDadosErp): SnapshotDadosErp {
  const next: SnapshotDadosErp = { ...store, updatedAt: new Date().toISOString() };
  memoryDemoStore = next;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(next));
    } catch {
      // Ignora erro de quota
    }
  }
  return next;
}

export function resetDemoStore(): SnapshotDadosErp {
  const seed = createDemoSeed();
  return writeDemoStore(seed);
}

function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
  const idx = list.findIndex((row) => row.id === item.id);
  if (idx === -1) return [item, ...list];
  const copy = list.slice();
  copy[idx] = item;
  return copy;
}

type EntityKey =
  | 'fazendas'
  | 'fazendaCars'
  | 'categoriasPersonalizadas'
  | 'talhoes'
  | 'safras'
  | 'culturas'
  | 'talhaoSafras'
  | 'lotesAnimais'
  | 'fornecedores'
  | 'clientes'
  | 'maquinas'
  | 'insumos'
  | 'cotacoes'
  | 'cotacaoItens'
  | 'financeiroLancamentos';

const TABLE_MAP: Record<EntityKey, string> = {
  fazendas: 'fazendas',
  fazendaCars: 'fazenda_cars',
  categoriasPersonalizadas: 'categorias_personalizadas',
  talhoes: 'talhoes',
  safras: 'safras',
  culturas: 'culturas',
  talhaoSafras: 'talhao_safras',
  lotesAnimais: 'lotes_animais',
  fornecedores: 'fornecedores',
  clientes: 'clientes',
  maquinas: 'maquinas',
  insumos: 'insumos',
  cotacoes: 'cotacoes',
  cotacaoItens: 'cotacao_itens',
  financeiroLancamentos: 'financeiro_lancamentos',
};

function makeEmptySnapshot(): SnapshotDadosErp {
  return {
    organizacao: null,
    membros: [],
    fazendas: [],
    fazendaCars: [],
    categoriasPersonalizadas: [],
    talhoes: [],
    safras: [],
    culturas: [],
    talhaoSafras: [],
    lotesAnimais: [],
    fornecedores: [],
    clientes: [],
    maquinas: [],
    insumos: [],
    cotacoes: [],
    cotacaoItens: [],
    notasFiscaisEntrada: [],
    notasFiscaisEntradaItens: [],
    atividades: [],
    atividadeInsumos: [],
    movimentacoesEstoque: [],
    financeiroLancamentos: [],
    updatedAt: new Date().toISOString(),
  };
}

async function extractEdgeFunctionError(error: unknown, fallback: string): Promise<string> {
  if (error && typeof error === 'object') {
    const maybeCtx = (error as { context?: unknown }).context;
    if (maybeCtx instanceof Response) {
      try {
        const body = (await maybeCtx.clone().json()) as { error?: string; message?: string };
        if (body?.error) return body.error;
        if (body?.message) return body.message;
      } catch {
        // segue para message padrão
      }
    }
    const msg = (error as { message?: string }).message;
    if (msg) return msg;
  }
  return fallback;
}

function normalizeCarCodeForProxy(codigo: string): string {
  const upper = codigo.trim().toUpperCase();
  const match = upper.match(/^(SP-\d{7}-)(.+)$/);
  if (!match) return upper;
  return `${match[1]}${match[2].replace(/\./g, '')}`;
}

function mapAtividadeTipoToDb(tipo: Atividade['tipo']): string {
  if (tipo === 'vacinacao' || tipo === 'ordenha') return 'manejo_animal';
  if (tipo === 'irrigacao') return 'outros';
  return tipo;
}

function mapAtividadeStatusToDb(status: Atividade['status']): string {
  if (status === 'realizada') return 'concluida';
  return status;
}

function mapAtividadeStatusFromDb(status: unknown): Atividade['status'] {
  if (status === 'concluida' || status === 'em_execucao') return 'realizada';
  if (status === 'planejada' || status === 'cancelada') return status;
  return 'realizada';
}

function mapNfFromDb(row: Record<string, unknown>): NotaFiscalEntrada {
  const valorTotal = Number(row.valor_total ?? 0);
  return {
    id: String(row.id),
    organizacao_id: String(row.organizacao_id),
    fazenda_id: (row.fazenda_id as string | null) ?? null,
    fornecedor_id: String(row.fornecedor_id),
    cotacao_id: (row.cotacao_id as string | null) ?? null,
    numero: String(row.numero_nf ?? row.numero ?? ''),
    serie: (row.serie as string | null) ?? null,
    chave_acesso: (row.chave_acesso as string | null) ?? null,
    data_emissao: String(row.data_emissao ?? ''),
    data_entrada: String(row.data_entrada ?? ''),
    valor_produtos: Number(row.valor_produtos ?? valorTotal),
    valor_frete: Number(row.valor_frete ?? 0),
    valor_outros: Number(row.valor_outros ?? 0),
    valor_total: valorTotal,
    xml_referencia: (row.xml_referencia as string | null) ?? null,
    observacoes: (row.observacoes as string | null) ?? null,
    gerar_conta_pagar: Boolean(row.gerar_conta_pagar ?? false),
    created_by: (row.created_by as string | null) ?? null,
    created_at: String(row.created_at ?? ''),
  };
}

function mapNfItemFromDb(
  row: Record<string, unknown>,
  insumoMap: Map<string, Insumo>,
): NotaFiscalEntradaItem {
  const ins = insumoMap.get(String(row.insumo_id));
  return {
    id: String(row.id),
    organizacao_id: String(row.organizacao_id),
    nota_fiscal_id: String(row.nota_fiscal_id),
    insumo_id: String(row.insumo_id),
    descricao: String(row.descricao ?? ins?.nome ?? 'Insumo'),
    unidade: String(row.unidade ?? ins?.unidade ?? 'un'),
    quantidade: Number(row.quantidade ?? 0),
    valor_unitario: Number(row.valor_unitario ?? 0),
    valor_total: Number(row.valor_total ?? 0),
    lote_fabricante: (row.lote_fabricante as string | null) ?? null,
    data_validade: (row.data_validade as string | null) ?? null,
  };
}

function isRpcMissingError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === '42883' || error.code === 'PGRST202') return true;
  const msg = (error.message ?? '').toLowerCase();
  return msg.includes('could not find the function') || msg.includes('does not exist');
}

function mapAtividadeFromDb(row: Record<string, unknown>): Atividade {
  return {
    id: String(row.id),
    organizacao_id: String(row.organizacao_id),
    client_uuid: String(row.client_uuid ?? row.id),
    tipo: (row.tipo as Atividade['tipo']) ?? 'outros',
    titulo: String(row.titulo ?? ''),
    data_atividade: String(row.data_atividade ?? ''),
    fazenda_id: String(row.fazenda_id),
    talhao_id: (row.talhao_id as string | null) ?? null,
    talhao_safra_id: (row.talhao_safra_id as string | null) ?? null,
    lote_animal_id: (row.lote_animal_id as string | null) ?? null,
    maquina_id: (row.maquina_id as string | null) ?? null,
    horas_maquina: Number(row.horas_maquina ?? 0),
    custo_maquina_estimado: Number(row.custo_maquina ?? row.custo_maquina_estimado ?? 0),
    area_trabalhada_ha:
      row.area_aplicada_ha !== null && row.area_aplicada_ha !== undefined
        ? Number(row.area_aplicada_ha)
        : row.area_trabalhada_ha !== null && row.area_trabalhada_ha !== undefined
          ? Number(row.area_trabalhada_ha)
          : null,
    responsavel: (row.operador_nome as string | null) ?? (row.responsavel as string | null) ?? null,
    clima: (row.clima as string | null) ?? null,
    condicao_aplicacao: (row.condicao_aplicacao as string | null) ?? null,
    observacoes: (row.observacoes as string | null) ?? null,
    status: mapAtividadeStatusFromDb(row.status),
    // Registros já persistidos no banco Supabase estão sempre sincronizados
    sync_status: 'synced',
    created_by: (row.created_by as string | null) ?? null,
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? row.created_at ?? ''),
  };
}

function mapAtividadeInsumoFromDb(
  row: Record<string, unknown>,
  insumoMap: Map<string, Insumo>,
): AtividadeInsumo {
  const ins = insumoMap.get(String(row.insumo_id));
  return {
    id: String(row.id),
    organizacao_id: String(row.organizacao_id),
    atividade_id: String(row.atividade_id),
    insumo_id: String(row.insumo_id),
    quantidade: Number(row.quantidade_total ?? row.quantidade ?? 0),
    unidade: String(row.unidade ?? ins?.unidade ?? 'un'),
    dose_por_ha:
      row.dose_por_ha !== null && row.dose_por_ha !== undefined ? Number(row.dose_por_ha) : null,
    custo_unitario_momento: Number(row.custo_unitario_momento ?? 0),
    custo_total: Number(row.custo_total ?? 0),
  };
}

export async function loadAllErpData(): Promise<SnapshotDadosErp> {
  if (isDemo()) {
    return readDemoStore();
  }

  const orgId = requireOrgId();
  const sb = supabase!;

  const [
    orgRes,
    membrosRes,
    fazendasRes,
    fazendaCarsRes,
    categoriasPersRes,
    talhoesRes,
    safrasRes,
    culturasRes,
    talhaoSafrasRes,
    lotesRes,
    fornecedoresRes,
    clientesRes,
    maquinasRes,
    insumosRes,
    cotacoesRes,
    cotacaoItensRes,
    nfsRes,
    nfItensRes,
    atividadesRes,
    atividadeInsumosRes,
    movRes,
    finRes,
  ] = await Promise.all([
    sb.from('organizacoes').select('*').eq('id', orgId).single(),
    sb.from('membros_organizacao').select('*').eq('organizacao_id', orgId),
    sb.from('fazendas').select('*').eq('organizacao_id', orgId).order('nome'),
    sb.from('fazenda_cars').select('*').eq('organizacao_id', orgId).order('created_at', { ascending: true }),
    sb.from('categorias_personalizadas').select('*').eq('organizacao_id', orgId).order('nome'),
    sb.from('talhoes').select('*').eq('organizacao_id', orgId).order('nome'),
    sb.from('safras').select('*').eq('organizacao_id', orgId).order('data_inicio', { ascending: false }),
    sb.from('culturas').select('*').eq('organizacao_id', orgId).order('nome'),
    sb.from('talhao_safras').select('*').eq('organizacao_id', orgId),
    sb.from('lotes_animais').select('*').eq('organizacao_id', orgId).order('nome'),
    sb.from('fornecedores').select('*').eq('organizacao_id', orgId).order('nome_razao_social'),
    sb.from('clientes').select('*').eq('organizacao_id', orgId).order('nome_razao_social'),
    sb.from('maquinas').select('*').eq('organizacao_id', orgId).order('nome'),
    sb.from('insumos').select('*').eq('organizacao_id', orgId).order('nome'),
    sb.from('cotacoes').select('*').eq('organizacao_id', orgId).order('numero_sequencial', { ascending: false }),
    sb.from('cotacao_itens').select('*').eq('organizacao_id', orgId),
    sb.from('notas_fiscais_entrada').select('*').eq('organizacao_id', orgId).order('data_entrada', { ascending: false }),
    sb.from('notas_fiscais_entrada_itens').select('*').eq('organizacao_id', orgId),
    sb.from('atividades').select('*').eq('organizacao_id', orgId).order('data_atividade', { ascending: false }),
    sb.from('atividade_insumos').select('*').eq('organizacao_id', orgId),
    sb.from('movimentacoes_estoque').select('*').eq('organizacao_id', orgId).order('data_movimentacao', { ascending: false }),
    sb.from('financeiro_lancamentos').select('*').eq('organizacao_id', orgId).order('data_vencimento', { ascending: true }),
  ]);

  const firstError = [
    orgRes.error,
    membrosRes.error,
    fazendasRes.error,
    fazendaCarsRes.error,
    categoriasPersRes.error,
    talhoesRes.error,
    safrasRes.error,
    culturasRes.error,
    talhaoSafrasRes.error,
    lotesRes.error,
    fornecedoresRes.error,
    clientesRes.error,
    maquinasRes.error,
    insumosRes.error,
    cotacoesRes.error,
    cotacaoItensRes.error,
    nfsRes.error,
    nfItensRes.error,
    atividadesRes.error,
    atividadeInsumosRes.error,
    movRes.error,
    finRes.error,
  ].find(Boolean);

  if (firstError) {
    throw new Error(firstError.message);
  }

  const insumosList = (insumosRes.data as Insumo[]) ?? [];
  const insumoMap = new Map(insumosList.map((i) => [i.id, i]));

  return {
    ...makeEmptySnapshot(),
    organizacao: (orgRes.data as Organizacao) ?? null,
    membros: membrosRes.data ?? [],
    fazendas: fazendasRes.data ?? [],
    fazendaCars: (fazendaCarsRes.data as FazendaCar[]) ?? [],
    categoriasPersonalizadas: (categoriasPersRes.data as CategoriaPersonalizada[]) ?? [],
    talhoes: talhoesRes.data ?? [],
    safras: safrasRes.data ?? [],
    culturas: culturasRes.data ?? [],
    talhaoSafras: talhaoSafrasRes.data ?? [],
    lotesAnimais: lotesRes.data ?? [],
    fornecedores: fornecedoresRes.data ?? [],
    clientes: clientesRes.data ?? [],
    maquinas: maquinasRes.data ?? [],
    insumos: insumosList,
    cotacoes: cotacoesRes.data ?? [],
    cotacaoItens: cotacaoItensRes.data ?? [],
    notasFiscaisEntrada: ((nfsRes.data ?? []) as Array<Record<string, unknown>>).map(mapNfFromDb),
    notasFiscaisEntradaItens: ((nfItensRes.data ?? []) as Array<Record<string, unknown>>).map((r) =>
      mapNfItemFromDb(r, insumoMap),
    ),
    atividades: ((atividadesRes.data ?? []) as Array<Record<string, unknown>>).map(
      mapAtividadeFromDb,
    ),
    atividadeInsumos: ((atividadeInsumosRes.data ?? []) as Array<Record<string, unknown>>).map(
      (r) => mapAtividadeInsumoFromDb(r, insumoMap),
    ),
    movimentacoesEstoque: movRes.data ?? [],
    financeiroLancamentos: finRes.data ?? [],
    updatedAt: new Date().toISOString(),
  };
}

async function saveGenericEntity<T extends { id: string }>(
  key: EntityKey,
  payload: Partial<T> & { id?: string },
  options?: { omitGenerated?: string[] },
): Promise<T> {
  const now = new Date().toISOString();
  if (isDemo()) {
    const store = readDemoStore();
    const orgId = store.organizacao?.id ?? DEMO_ORG_ID;
    const isUpdate = Boolean(payload.id);
    const list = store[key] as unknown as Array<Record<string, unknown>>;
    const existing = isUpdate ? list.find((item) => item.id === payload.id) : undefined;
    const record = {
      ...(existing ?? {}),
      ...payload,
      id: payload.id ?? generateUuid(),
      organizacao_id: orgId,
      created_at: existing?.created_at ?? now,
      updated_at: now,
    } as unknown as T;

    const updatedList = upsertById(list as unknown as T[], record);
    writeDemoStore({ ...store, [key]: updatedList } as SnapshotDadosErp);
    return record;
  }

  const orgId = requireOrgId();
  const table = TABLE_MAP[key];
  const cleanPayload: Record<string, unknown> = { ...payload, organizacao_id: orgId };
  options?.omitGenerated?.forEach((col) => delete cleanPayload[col]);

  if (payload.id) {
    const { id, ...updates } = cleanPayload;
    const { data, error } = await supabase!
      .from(table)
      .update(updates)
      .eq('id', id as string)
      .eq('organizacao_id', orgId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as T;
  }

  delete cleanPayload.id;
  const { data, error } = await supabase!.from(table).insert(cleanPayload).select().single();
  if (error) throw new Error(error.message);
  return data as T;
}

async function deleteGenericEntity(key: EntityKey, id: string): Promise<void> {
  if (isDemo()) {
    const store = readDemoStore();
    const list = store[key] as unknown as Array<{ id: string }>;
    writeDemoStore({
      ...store,
      [key]: list.filter((item) => item.id !== id),
    } as SnapshotDadosErp);
    return;
  }
  const orgId = requireOrgId();
  const { error } = await supabase!
    .from(TABLE_MAP[key])
    .delete()
    .eq('id', id)
    .eq('organizacao_id', orgId);
  if (error) throw new Error(error.message);
}

// CRUDs tipados
export const saveFazenda = (data: Partial<Fazenda>) => saveGenericEntity<Fazenda>('fazendas', data);
export const deleteFazenda = (id: string) => deleteGenericEntity('fazendas', id);

export const saveFazendaCar = (data: Partial<FazendaCar>) =>
  saveGenericEntity<FazendaCar>('fazendaCars', data);
export const deleteFazendaCar = (id: string) => deleteGenericEntity('fazendaCars', id);

export const saveCategoriaPersonalizada = (data: Partial<CategoriaPersonalizada>) =>
  saveGenericEntity<CategoriaPersonalizada>('categoriasPersonalizadas', data);
export const deleteCategoriaPersonalizada = (id: string) =>
  deleteGenericEntity('categoriasPersonalizadas', id);

export const saveTalhao = (data: Partial<Talhao>) => saveGenericEntity<Talhao>('talhoes', data);
export const deleteTalhao = (id: string) => deleteGenericEntity('talhoes', id);

export const saveSafra = (data: Partial<Safra>) => saveGenericEntity<Safra>('safras', data);
export const deleteSafra = (id: string) => deleteGenericEntity('safras', id);

export const saveCultura = (data: Partial<Cultura>) => saveGenericEntity<Cultura>('culturas', data);
export const deleteCultura = (id: string) => deleteGenericEntity('culturas', id);

export const saveTalhaoSafra = (data: Partial<TalhaoSafra>) =>
  saveGenericEntity<TalhaoSafra>('talhaoSafras', data);
export const deleteTalhaoSafra = (id: string) => deleteGenericEntity('talhaoSafras', id);

export const saveLoteAnimal = (data: Partial<LoteAnimal>) =>
  saveGenericEntity<LoteAnimal>('lotesAnimais', data);
export const deleteLoteAnimal = (id: string) => deleteGenericEntity('lotesAnimais', id);

export const saveFornecedor = (data: Partial<Fornecedor>) =>
  saveGenericEntity<Fornecedor>('fornecedores', data);
export const deleteFornecedor = (id: string) => deleteGenericEntity('fornecedores', id);

export const saveCliente = (data: Partial<Cliente>) => saveGenericEntity<Cliente>('clientes', data);
export const deleteCliente = (id: string) => deleteGenericEntity('clientes', id);

export const saveMaquina = (data: Partial<Maquina>) => saveGenericEntity<Maquina>('maquinas', data);
export const deleteMaquina = (id: string) => deleteGenericEntity('maquinas', id);

export const saveInsumo = (data: Partial<Insumo>) => saveGenericEntity<Insumo>('insumos', data);
export const deleteInsumo = (id: string) => deleteGenericEntity('insumos', id);

export const saveFinanceiroLancamento = (data: Partial<FinanceiroLancamento>) =>
  saveGenericEntity<FinanceiroLancamento>('financeiroLancamentos', {
    ...data,
    created_by: data.created_by ?? currentUserId,
  });
export const deleteFinanceiroLancamento = (id: string) =>
  deleteGenericEntity('financeiroLancamentos', id);

export async function atualizarStatusFinanceiro(
  id: string,
  status: StatusLancamentoFinanceiro,
  dataLiquidacao?: string | null,
): Promise<FinanceiroLancamento> {
  const liquidacao =
    status === 'pago' || status === 'recebido'
      ? dataLiquidacao ?? todayLocalISO()
      : null;

  return saveGenericEntity<FinanceiroLancamento>('financeiroLancamentos', {
    id,
    status,
    data_liquidacao: liquidacao,
  });
}

export async function saveCotacaoComItens(
  cotacao: Partial<Cotacao>,
  itens: Array<Partial<CotacaoItem>>,
): Promise<{ cotacao: Cotacao; itens: CotacaoItem[] }> {
  const valorTotal = itens.reduce(
    (acc, item) => acc + Number(item.quantidade || 0) * Number(item.valor_unitario || 0),
    0,
  );

  if (isDemo()) {
    const store = readDemoStore();
    const orgId = store.organizacao?.id ?? DEMO_ORG_ID;
    const now = new Date().toISOString();
    const nextSeq =
      cotacao.numero_sequencial ??
      (store.cotacoes.reduce((m, c) => Math.max(m, c.numero_sequencial), 0) + 1);
    const savedCotacao: Cotacao = {
      id: cotacao.id ?? generateUuid(),
      organizacao_id: orgId,
      numero_sequencial: nextSeq,
      tipo: cotacao.tipo ?? 'cotacao',
      fazenda_id: cotacao.fazenda_id ?? null,
      fornecedor_id: cotacao.fornecedor_id ?? '',
      data_emissao: cotacao.data_emissao ?? todayLocalISO(),
      validade_dias: cotacao.validade_dias ?? 7,
      prazo_entrega: cotacao.prazo_entrega ?? null,
      condicao_pagamento: cotacao.condicao_pagamento ?? null,
      status: cotacao.status ?? 'rascunho',
      email_destinatario: cotacao.email_destinatario ?? null,
      email_enviado_em: cotacao.email_enviado_em ?? null,
      assunto_email: cotacao.assunto_email ?? null,
      corpo_email: cotacao.corpo_email ?? null,
      valor_total_estimado: Number(valorTotal.toFixed(2)),
      observacoes: cotacao.observacoes ?? null,
      created_by: cotacao.created_by ?? DEMO_USER_ID,
      created_at: cotacao.created_at ?? now,
      updated_at: now,
    };

    const savedItens: CotacaoItem[] = itens.map((it) => {
      const qtd = Number(it.quantidade || 0);
      const unit = Number(it.valor_unitario || 0);
      return {
        id: it.id ?? generateUuid(),
        organizacao_id: orgId,
        cotacao_id: savedCotacao.id,
        insumo_id: it.insumo_id ?? null,
        descricao: it.descricao ?? '',
        unidade: it.unidade ?? 'un',
        quantidade: qtd,
        valor_unitario: unit,
        valor_total: Number((qtd * unit).toFixed(2)),
      };
    });

    const otherItens = store.cotacaoItens.filter((ci) => ci.cotacao_id !== savedCotacao.id);
    writeDemoStore({
      ...store,
      cotacoes: upsertById(store.cotacoes, savedCotacao),
      cotacaoItens: [...savedItens, ...otherItens],
    });
    return { cotacao: savedCotacao, itens: savedItens };
  }

  const savedCotacao = await saveGenericEntity<Cotacao>('cotacoes', {
    ...cotacao,
    valor_total_estimado: Number(valorTotal.toFixed(2)),
    created_by: cotacao.created_by ?? currentUserId,
  });

  const orgId = requireOrgId();
  const { error: delErr } = await supabase!
    .from('cotacao_itens')
    .delete()
    .eq('cotacao_id', savedCotacao.id)
    .eq('organizacao_id', orgId);
  if (delErr) throw new Error(delErr.message);

  let savedItens: CotacaoItem[] = [];
  if (itens.length > 0) {
    const payload = itens.map((it) => ({
      organizacao_id: orgId,
      cotacao_id: savedCotacao.id,
      insumo_id: it.insumo_id ?? null,
      descricao: it.descricao ?? '',
      unidade: it.unidade ?? 'un',
      quantidade: Number(it.quantidade || 0),
      valor_unitario: Number(it.valor_unitario || 0),
    }));
    const { data, error } = await supabase!.from('cotacao_itens').insert(payload).select();
    if (error) throw new Error(error.message);
    savedItens = (data as CotacaoItem[]) ?? [];
  }

  return { cotacao: savedCotacao, itens: savedItens };
}

export const deleteCotacao = (id: string) => deleteGenericEntity('cotacoes', id);

/**
 * Registra Nota Fiscal de Entrada + itens, atualiza estoque/custo médio e gera movimentações.
 * Opcionalmente cria lançamento financeiro em Contas a Pagar.
 */
export async function registrarNotaFiscalEntrada(
  input: RegistrarNotaFiscalInput,
): Promise<{
  notaFiscal: NotaFiscalEntrada;
  itens: NotaFiscalEntradaItem[];
}> {
  const valorProdutos = input.itens.reduce(
    (acc, item) => acc + Number(item.quantidade) * Number(item.valor_unitario),
    0,
  );
  const valorFrete = Number(input.valor_frete || 0);
  const valorOutros = Number(input.valor_outros || 0);
  const valorTotal = Number((valorProdutos + valorFrete + valorOutros).toFixed(2));

  if (isDemo()) {
    const store = readDemoStore();
    const orgId = store.organizacao?.id ?? DEMO_ORG_ID;
    const now = new Date().toISOString();

    const notaFiscal: NotaFiscalEntrada = {
      id: generateUuid(),
      organizacao_id: orgId,
      fazenda_id: input.fazenda_id ?? null,
      fornecedor_id: input.fornecedor_id,
      cotacao_id: input.cotacao_id ?? null,
      numero: input.numero,
      serie: input.serie ?? '1',
      chave_acesso: input.chave_acesso ?? null,
      data_emissao: input.data_emissao,
      data_entrada: input.data_entrada,
      valor_produtos: Number(valorProdutos.toFixed(2)),
      valor_frete: valorFrete,
      valor_outros: valorOutros,
      valor_total: valorTotal,
      xml_referencia: input.xml_referencia ?? null,
      observacoes: input.observacoes ?? null,
      gerar_conta_pagar: input.gerar_conta_pagar,
      created_by: DEMO_USER_ID,
      created_at: now,
    };

    const insumos = store.insumos.slice();
    const movimentacoes = store.movimentacoesEstoque.slice();
    const itens: NotaFiscalEntradaItem[] = [];

    for (const itemInput of input.itens) {
      const qtd = Number(itemInput.quantidade);
      const valUnit = Number(itemInput.valor_unitario);
      const itemTotal = Number((qtd * valUnit).toFixed(2));
      const nfItem: NotaFiscalEntradaItem = {
        id: generateUuid(),
        organizacao_id: orgId,
        nota_fiscal_id: notaFiscal.id,
        insumo_id: itemInput.insumo_id,
        descricao: itemInput.descricao,
        unidade: itemInput.unidade,
        quantidade: qtd,
        valor_unitario: valUnit,
        valor_total: itemTotal,
        lote_fabricante: itemInput.lote_fabricante ?? null,
        data_validade: itemInput.data_validade ?? null,
      };
      itens.push(nfItem);

      const insIdx = insumos.findIndex((i) => i.id === itemInput.insumo_id);
      if (insIdx !== -1) {
        const current = insumos[insIdx];
        const novoCustoMedio = calcularCustoMedioPonderado(
          current.estoque_atual,
          current.custo_medio,
          qtd,
          valUnit,
        );
        insumos[insIdx] = {
          ...current,
          estoque_atual: Number((current.estoque_atual + qtd).toFixed(4)),
          custo_medio: novoCustoMedio,
          updated_at: now,
        };
      }

      movimentacoes.unshift({
        id: generateUuid(),
        organizacao_id: orgId,
        insumo_id: itemInput.insumo_id,
        tipo: 'entrada_nf',
        quantidade: qtd,
        custo_unitario: valUnit,
        valor_total: itemTotal,
        nota_fiscal_item_id: nfItem.id,
        atividade_insumo_id: null,
        observacao: `Entrada NF ${notaFiscal.numero}`,
        data_movimentacao: input.data_entrada,
        created_by: DEMO_USER_ID,
      });
    }

    const financeiroLancamentos = store.financeiroLancamentos.slice();
    if (input.gerar_conta_pagar && valorTotal > 0) {
      const ccTipo = input.centro_custo_tipo ?? 'fazenda';
      financeiroLancamentos.push({
        id: generateUuid(),
        organizacao_id: orgId,
        tipo: 'pagar',
        descricao: `NF Entrada ${notaFiscal.numero}${notaFiscal.serie ? `/${notaFiscal.serie}` : ''}`,
        categoria: 'Insumos Agrícolas',
        valor: valorTotal,
        data_emissao: input.data_emissao,
        data_vencimento: input.data_vencimento_conta || addDaysISO(input.data_emissao, 30),
        data_liquidacao: null,
        status: 'pendente',
        forma_pagamento: input.forma_pagamento || 'Boleto Bancário',
        fornecedor_id: input.fornecedor_id,
        cliente_id: null,
        nota_fiscal_entrada_id: notaFiscal.id,
        nf_emitida_numero: null,
        nf_emitida_serie: null,
        nf_emitida_chave: null,
        nf_emitida_data: null,
        quantidade_vendida: null,
        unidade_vendida: null,
        centro_custo_tipo: ccTipo,
        fazenda_id: input.fazenda_id ?? null,
        talhao_id: ccTipo === 'talhao' ? (input.talhao_id ?? null) : (input.talhao_id ?? null),
        talhao_safra_id: ccTipo === 'cultura_safra' ? (input.talhao_safra_id ?? null) : null,
        lote_animal_id: ccTipo === 'lote_animal' ? (input.lote_animal_id ?? null) : null,
        maquina_id: ccTipo === 'maquina' ? (input.maquina_id ?? null) : null,
        observacoes: `Gerado automaticamente pela NF ${notaFiscal.numero}.`,
        created_by: DEMO_USER_ID,
        created_at: now,
        updated_at: now,
      });
    }

    writeDemoStore({
      ...store,
      notasFiscaisEntrada: [notaFiscal, ...store.notasFiscaisEntrada],
      notasFiscaisEntradaItens: [...itens, ...store.notasFiscaisEntradaItens],
      insumos,
      movimentacoesEstoque: movimentacoes,
      financeiroLancamentos,
    });
    return { notaFiscal, itens };
  }

  // Modo Supabase: triggers do banco atualizam estoque, custo médio e movimentações automaticamente!
  const orgId = requireOrgId();
  const sb = supabase!;

  const { data: nfData, error: nfErr } = await sb
    .from('notas_fiscais_entrada')
    .insert({
      organizacao_id: orgId,
      fazenda_id: input.fazenda_id ?? null,
      fornecedor_id: input.fornecedor_id,
      cotacao_id: input.cotacao_id ?? null,
      numero_nf: input.numero,
      serie: input.serie ?? '1',
      chave_acesso: input.chave_acesso ?? null,
      data_emissao: input.data_emissao,
      data_entrada: input.data_entrada,
      valor_total: valorTotal,
      observacoes: input.observacoes ?? null,
      created_by: currentUserId,
    })
    .select()
    .single();
  if (nfErr) throw new Error(nfErr.message);
  const notaFiscal = mapNfFromDb(nfData as Record<string, unknown>);

  const itensPayload = input.itens.map((it) => ({
    organizacao_id: orgId,
    nota_fiscal_id: notaFiscal.id,
    insumo_id: it.insumo_id,
    quantidade: Number(it.quantidade),
    valor_unitario: Number(it.valor_unitario),
    lote_fabricante: it.lote_fabricante ?? null,
    data_validade: it.data_validade ?? null,
  }));
  const { data: itensData, error: itensErr } = await sb
    .from('notas_fiscais_entrada_itens')
    .insert(itensPayload)
    .select();
  if (itensErr) throw new Error(itensErr.message);

  const metaByInsumo = new Map(input.itens.map((it) => [it.insumo_id, it]));
  const mappedItens: NotaFiscalEntradaItem[] = (
    (itensData ?? []) as Array<Record<string, unknown>>
  ).map((row) => {
    const meta = metaByInsumo.get(String(row.insumo_id));
    return {
      id: String(row.id),
      organizacao_id: String(row.organizacao_id),
      nota_fiscal_id: String(row.nota_fiscal_id),
      insumo_id: String(row.insumo_id),
      descricao: meta?.descricao ?? 'Insumo',
      unidade: meta?.unidade ?? 'un',
      quantidade: Number(row.quantidade ?? 0),
      valor_unitario: Number(row.valor_unitario ?? 0),
      valor_total: Number(row.valor_total ?? 0),
      lote_fabricante: (row.lote_fabricante as string | null) ?? null,
      data_validade: (row.data_validade as string | null) ?? null,
    };
  });

  if (input.gerar_conta_pagar && valorTotal > 0) {
    const ccTipo = input.centro_custo_tipo ?? 'fazenda';
    const { error: finErr } = await sb.from('financeiro_lancamentos').insert({
      organizacao_id: orgId,
      tipo: 'pagar',
      descricao: `NF Entrada ${notaFiscal.numero}${notaFiscal.serie ? `/${notaFiscal.serie}` : ''}`,
      categoria: 'Insumos Agrícolas',
      valor: valorTotal,
      data_emissao: input.data_emissao,
      data_vencimento: input.data_vencimento_conta || addDaysISO(input.data_emissao, 30),
      status: 'pendente',
      forma_pagamento: input.forma_pagamento || 'Boleto Bancário',
      fornecedor_id: input.fornecedor_id,
      nota_fiscal_entrada_id: notaFiscal.id,
      centro_custo_tipo: ccTipo,
      fazenda_id: input.fazenda_id ?? null,
      talhao_id: ccTipo === 'talhao' ? (input.talhao_id ?? null) : (input.talhao_id ?? null),
      talhao_safra_id: ccTipo === 'cultura_safra' ? (input.talhao_safra_id ?? null) : null,
      lote_animal_id: ccTipo === 'lote_animal' ? (input.lote_animal_id ?? null) : null,
      maquina_id: ccTipo === 'maquina' ? (input.maquina_id ?? null) : null,
      observacoes: `Gerado automaticamente pela NF ${notaFiscal.numero}.`,
      created_by: currentUserId,
    });
    if (finErr) throw new Error(finErr.message);
  }

  return { notaFiscal, itens: mappedItens };
}

/**
 * Registra apontamento de campo de forma idempotente via `client_uuid`.
 * Deduz estoque e grava movimentações automaticamente (no Demo em memória, no Supabase via trigger).
 */
export async function registrarApontamento(
  input: RegistrarApontamentoInput,
): Promise<{ atividade: Atividade; insumos: AtividadeInsumo[]; deduplicated: boolean }> {
  const clientUuid = input.client_uuid || generateUuid();

  if (isDemo()) {
    const store = readDemoStore();
    const existente = store.atividades.find((a) => a.client_uuid === clientUuid);
    if (existente) {
      return {
        atividade: existente,
        insumos: store.atividadeInsumos.filter((ai) => ai.atividade_id === existente.id),
        deduplicated: true,
      };
    }

    const orgId = store.organizacao?.id ?? DEMO_ORG_ID;
    const now = new Date().toISOString();
    const maquina = input.maquina_id
      ? store.maquinas.find((m) => m.id === input.maquina_id)
      : undefined;
    const horasMaq = Number(input.horas_maquina || 0);
    const custoMaq =
      input.custo_maquina_estimado !== undefined
        ? Number(input.custo_maquina_estimado)
        : Number((horasMaq * (maquina?.custo_hora_estimado ?? 0)).toFixed(2));

    const atividade: Atividade = {
      id: generateUuid(),
      organizacao_id: orgId,
      client_uuid: clientUuid,
      tipo: input.tipo,
      titulo: input.titulo,
      data_atividade: input.data_atividade,
      fazenda_id: input.fazenda_id,
      talhao_id: input.talhao_id ?? null,
      talhao_safra_id: input.talhao_safra_id ?? null,
      lote_animal_id: input.lote_animal_id ?? null,
      maquina_id: input.maquina_id ?? null,
      horas_maquina: horasMaq,
      custo_maquina_estimado: custoMaq,
      area_trabalhada_ha: input.area_trabalhada_ha ?? null,
      responsavel: input.responsavel ?? null,
      clima: input.clima ?? null,
      condicao_aplicacao: input.condicao_aplicacao ?? null,
      observacoes: input.observacoes ?? null,
      status: input.status ?? 'realizada',
      sync_status: 'synced',
      created_by: DEMO_USER_ID,
      created_at: now,
      updated_at: now,
    };

    const insumosStore = store.insumos.slice();
    const movStore = store.movimentacoesEstoque.slice();
    const atividadeInsumos: AtividadeInsumo[] = [];

    for (const item of input.insumos) {
      const idx = insumosStore.findIndex((i) => i.id === item.insumo_id);
      const ins = idx !== -1 ? insumosStore[idx] : undefined;
      const qtd = Number(item.quantidade || 0);
      const unitCost =
        item.custo_unitario_momento && item.custo_unitario_momento > 0
          ? item.custo_unitario_momento
          : (ins?.custo_medio ?? 0);
      const totalCost = Number((qtd * unitCost).toFixed(2));

      const ai: AtividadeInsumo = {
        id: generateUuid(),
        organizacao_id: orgId,
        atividade_id: atividade.id,
        insumo_id: item.insumo_id,
        quantidade: qtd,
        unidade: item.unidade || ins?.unidade || 'un',
        dose_por_ha: item.dose_por_ha ?? null,
        custo_unitario_momento: unitCost,
        custo_total: totalCost,
      };
      atividadeInsumos.push(ai);

      if (idx !== -1 && atividade.status === 'realizada') {
        insumosStore[idx] = {
          ...insumosStore[idx],
          estoque_atual: Number((insumosStore[idx].estoque_atual - qtd).toFixed(4)),
          updated_at: now,
        };
        movStore.unshift({
          id: generateUuid(),
          organizacao_id: orgId,
          insumo_id: item.insumo_id,
          tipo: 'saida_atividade',
          quantidade: qtd,
          custo_unitario: unitCost,
          valor_total: totalCost,
          nota_fiscal_item_id: null,
          atividade_insumo_id: ai.id,
          observacao: atividade.titulo,
          data_movimentacao: atividade.data_atividade,
          created_by: DEMO_USER_ID,
        });
      }
    }

    writeDemoStore({
      ...store,
      atividades: [atividade, ...store.atividades],
      atividadeInsumos: [...atividadeInsumos, ...store.atividadeInsumos],
      insumos: insumosStore,
      movimentacoesEstoque: movStore,
    });
    return { atividade, insumos: atividadeInsumos, deduplicated: false };
  }

  const orgId = requireOrgId();
  const sb = supabase!;

  const atividadePayload = {
    organizacao_id: orgId,
    client_uuid: clientUuid,
    tipo: mapAtividadeTipoToDb(input.tipo),
    titulo: input.titulo,
    data_atividade: input.data_atividade,
    fazenda_id: input.fazenda_id,
    talhao_id: input.talhao_id ?? null,
    talhao_safra_id: input.talhao_safra_id ?? null,
    lote_animal_id: input.lote_animal_id ?? null,
    maquina_id: input.maquina_id ?? null,
    horas_maquina: Number(input.horas_maquina || 0),
    custo_maquina: Number(input.custo_maquina_estimado || 0),
    area_aplicada_ha: input.area_trabalhada_ha ?? null,
    operador_nome: input.responsavel ?? null,
    observacoes: input.observacoes ?? null,
    status: mapAtividadeStatusToDb(input.status ?? 'realizada'),
    origem_offline: Boolean(input.origem_offline),
    created_by: currentUserId,
  };

  const insumosRpcPayload = input.insumos.map((item) => ({
    insumo_id: item.insumo_id,
    quantidade_total: Number(item.quantidade || 0),
    dose_por_ha: item.dose_por_ha ?? null,
    custo_unitario_momento: Number(item.custo_unitario_momento || 0),
  }));

  // 1. Caminho preferencial: RPC atômica (atividade + insumos na mesma transação)
  const { data: rpcRes, error: rpcErr } = await sb.rpc('registrar_apontamento_completo', {
    p_atividade: atividadePayload,
    p_insumos: insumosRpcPayload,
  });

  if (!rpcErr && rpcRes) {
    const resObj = rpcRes as { id?: string; deduplicated?: boolean };
    if (resObj.id) {
      const [{ data: atvRow }, { data: insRows }] = await Promise.all([
        sb.from('atividades').select('*').eq('id', resObj.id).eq('organizacao_id', orgId).single(),
        sb.from('atividade_insumos').select('*').eq('atividade_id', resObj.id).eq('organizacao_id', orgId),
      ]);
      if (atvRow) {
        const metaMap = new Map(input.insumos.map((it) => [it.insumo_id, it]));
        const mappedInsumos: AtividadeInsumo[] = (
          (insRows ?? []) as Array<Record<string, unknown>>
        ).map((row) => ({
          id: String(row.id),
          organizacao_id: String(row.organizacao_id),
          atividade_id: String(row.atividade_id),
          insumo_id: String(row.insumo_id),
          quantidade: Number(row.quantidade_total ?? row.quantidade ?? 0),
          unidade: metaMap.get(String(row.insumo_id))?.unidade ?? 'un',
          dose_por_ha:
            row.dose_por_ha !== null && row.dose_por_ha !== undefined
              ? Number(row.dose_por_ha)
              : null,
          custo_unitario_momento: Number(row.custo_unitario_momento ?? 0),
          custo_total: Number(row.custo_total ?? 0),
        }));
        return {
          atividade: mapAtividadeFromDb(atvRow as Record<string, unknown>),
          insumos: mappedInsumos,
          deduplicated: Boolean(resObj.deduplicated),
        };
      }
    }
  } else if (rpcErr && !isRpcMissingError(rpcErr)) {
    throw new Error(rpcErr.message);
  }

  // 2. Fallback seguro caso a migration com RPC ainda não tenha sido aplicada
  const { data: existing } = await sb
    .from('atividades')
    .select('*')
    .eq('organizacao_id', orgId)
    .eq('client_uuid', clientUuid)
    .maybeSingle();

  const metaMap = new Map(input.insumos.map((it) => [it.insumo_id, it]));
  const mapInsRow = (row: Record<string, unknown>): AtividadeInsumo => ({
    id: String(row.id),
    organizacao_id: String(row.organizacao_id),
    atividade_id: String(row.atividade_id),
    insumo_id: String(row.insumo_id),
    quantidade: Number(row.quantidade_total ?? row.quantidade ?? 0),
    unidade: metaMap.get(String(row.insumo_id))?.unidade ?? 'un',
    dose_por_ha:
      row.dose_por_ha !== null && row.dose_por_ha !== undefined ? Number(row.dose_por_ha) : null,
    custo_unitario_momento: Number(row.custo_unitario_momento ?? 0),
    custo_total: Number(row.custo_total ?? 0),
  });

  if (existing) {
    const { data: existingInsumos, error: exInsErr } = await sb
      .from('atividade_insumos')
      .select('*')
      .eq('atividade_id', existing.id)
      .eq('organizacao_id', orgId);
    if (exInsErr) throw new Error(exInsErr.message);

    // Recupera insumos faltantes caso tentativa anterior tenha falhado após criar a atividade
    if ((!existingInsumos || existingInsumos.length === 0) && input.insumos.length > 0) {
      const recoveryPayload = input.insumos.map((item) => ({
        organizacao_id: orgId,
        atividade_id: existing.id,
        insumo_id: item.insumo_id,
        quantidade_total: Number(item.quantidade || 0),
        dose_por_ha: item.dose_por_ha ?? null,
        custo_unitario_momento: Number(item.custo_unitario_momento || 0),
      }));
      const { data: recData, error: recErr } = await sb
        .from('atividade_insumos')
        .insert(recoveryPayload)
        .select();
      if (recErr) throw new Error(recErr.message);
      return {
        atividade: mapAtividadeFromDb(existing as Record<string, unknown>),
        insumos: ((recData ?? []) as Array<Record<string, unknown>>).map(mapInsRow),
        deduplicated: true,
      };
    }

    return {
      atividade: mapAtividadeFromDb(existing as Record<string, unknown>),
      insumos: ((existingInsumos ?? []) as Array<Record<string, unknown>>).map(mapInsRow),
      deduplicated: true,
    };
  }

  const { data: atvData, error: atvErr } = await sb
    .from('atividades')
    .insert(atividadePayload)
    .select()
    .single();
  if (atvErr) throw new Error(atvErr.message);

  const atividade = mapAtividadeFromDb(atvData as Record<string, unknown>);
  let savedInsumos: AtividadeInsumo[] = [];

  if (input.insumos.length > 0) {
    const payload = input.insumos.map((item) => ({
      organizacao_id: orgId,
      atividade_id: atividade.id,
      insumo_id: item.insumo_id,
      quantidade_total: Number(item.quantidade || 0),
      dose_por_ha: item.dose_por_ha ?? null,
      custo_unitario_momento: Number(item.custo_unitario_momento || 0),
    }));
    const { data: insData, error: insErr } = await sb
      .from('atividade_insumos')
      .insert(payload)
      .select();
    if (insErr) throw new Error(insErr.message);
    savedInsumos = ((insData ?? []) as Array<Record<string, unknown>>).map(mapInsRow);
  }

  return { atividade, insumos: savedInsumos, deduplicated: false };
}

export async function ajustarEstoque(params: {
  insumo_id: string;
  tipo: 'ajuste_positivo' | 'ajuste_negativo' | 'devolucao';
  quantidade: number;
  custo_unitario?: number;
  observacao?: string;
}): Promise<Insumo> {
  const qtd = Math.abs(Number(params.quantidade));
  if (qtd <= 0) throw new Error('Quantidade do ajuste deve ser maior que zero.');
  const delta = params.tipo === 'ajuste_negativo' ? -qtd : qtd;

  if (isDemo()) {
    const store = readDemoStore();
    const orgId = store.organizacao?.id ?? DEMO_ORG_ID;
    const now = new Date().toISOString();
    const idx = store.insumos.findIndex((i) => i.id === params.insumo_id);
    if (idx === -1) throw new Error('Insumo não encontrado.');
    const current = store.insumos[idx];
    const custoUnit = params.custo_unitario ?? current.custo_medio;
    const updated: Insumo = {
      ...current,
      estoque_atual: Number((current.estoque_atual + delta).toFixed(4)),
      updated_at: now,
    };
    const insumos = store.insumos.slice();
    insumos[idx] = updated;
    const mov = {
      id: generateUuid(),
      organizacao_id: orgId,
      insumo_id: current.id,
      tipo: params.tipo,
      quantidade: qtd,
      custo_unitario: custoUnit,
      valor_total: Number((qtd * custoUnit).toFixed(2)),
      nota_fiscal_item_id: null,
      atividade_insumo_id: null,
      observacao: params.observacao ?? 'Ajuste manual de estoque',
      data_movimentacao: todayLocalISO(),
      created_by: DEMO_USER_ID,
    };
    writeDemoStore({
      ...store,
      insumos,
      movimentacoesEstoque: [mov, ...store.movimentacoesEstoque],
    });
    return updated;
  }

  const orgId = requireOrgId();
  const sb = supabase!;

  // 1. Caminho preferencial: RPC atômica com lock FOR UPDATE e now()
  const { error: rpcErr } = await sb.rpc('ajustar_estoque_atomico', {
    p_insumo_id: params.insumo_id,
    p_tipo: params.tipo,
    p_quantidade: qtd,
    p_custo_unitario: params.custo_unitario ?? null,
    p_observacao: params.observacao ?? 'Ajuste manual de estoque',
  });

  if (!rpcErr) {
    const { data: refreshed, error: refErr } = await sb
      .from('insumos')
      .select('*')
      .eq('id', params.insumo_id)
      .eq('organizacao_id', orgId)
      .single();
    if (refErr || !refreshed) {
      throw new Error(refErr?.message ?? 'Insumo não encontrado após ajuste.');
    }
    return refreshed as Insumo;
  }

  if (!isRpcMissingError(rpcErr)) {
    throw new Error(rpcErr.message);
  }

  // 2. Fallback caso RPC ainda não exista no banco (verifica movErr e usa timestamp ISO completo)
  const { data: current, error: getErr } = await sb
    .from('insumos')
    .select('*')
    .eq('id', params.insumo_id)
    .eq('organizacao_id', orgId)
    .single();
  if (getErr || !current) throw new Error(getErr?.message ?? 'Insumo não encontrado.');

  const custoUnit = params.custo_unitario ?? Number(current.custo_medio || 0);
  const { data: updated, error: updErr } = await sb
    .from('insumos')
    .update({ estoque_atual: Number((Number(current.estoque_atual) + delta).toFixed(4)) })
    .eq('id', params.insumo_id)
    .eq('organizacao_id', orgId)
    .select()
    .single();
  if (updErr) throw new Error(updErr.message);

  const { error: movErr } = await sb.from('movimentacoes_estoque').insert({
    organizacao_id: orgId,
    insumo_id: params.insumo_id,
    tipo: params.tipo,
    quantidade: qtd,
    custo_unitario: custoUnit,
    valor_total: Number((qtd * custoUnit).toFixed(2)),
    observacao: params.observacao ?? 'Ajuste manual de estoque',
    data_movimentacao: new Date().toISOString(),
    created_by: currentUserId,
  });
  if (movErr) throw new Error(movErr.message);

  return updated as Insumo;
}

export async function enviarEmailCotacao(params: {
  cotacao_id: string;
  destinatario: string;
  assunto: string;
  html: string;
  texto: string;
  nota_complementar?: string;
  replyTo?: string;
}): Promise<{ ok: boolean; modo: 'enviado' | 'simulado'; mensagem: string }> {
  if (isDemo()) {
    const store = readDemoStore();
    const now = new Date().toISOString();
    const cotacoes = store.cotacoes.map((c) =>
      c.id === params.cotacao_id
        ? {
            ...c,
            status: c.tipo === 'pedido' ? ('pedido_emitido' as const) : ('enviada' as const),
            email_destinatario: params.destinatario,
            email_enviado_em: now,
            assunto_email: params.assunto,
            corpo_email: params.texto,
            updated_at: now,
          }
        : c,
    );
    writeDemoStore({ ...store, cotacoes });
    return {
      ok: true,
      modo: 'simulado',
      mensagem: `Envio simulado em Modo Demonstração para ${params.destinatario}.`,
    };
  }

  const body: Record<string, unknown> = {
    cotacao_id: params.cotacao_id,
    to: params.destinatario,
    subject: params.assunto,
  };
  if (params.nota_complementar?.trim()) {
    body.nota_complementar = params.nota_complementar.trim();
  }
  if (params.replyTo?.trim()) {
    body.replyTo = params.replyTo.trim();
  }

  const { data, error } = await supabase!.functions.invoke('send-quotation-email', {
    body,
  });

  if (error) {
    throw new Error(
      await extractEdgeFunctionError(error, 'Falha ao enviar e-mail pela Edge Function.'),
    );
  }

  const parsed = data as { ok?: boolean; error?: string; message?: string } | null;
  if (parsed && parsed.ok === false) {
    throw new Error(parsed.error || 'O servidor recusou o envio do e-mail.');
  }

  return {
    ok: true,
    modo: 'enviado',
    mensagem: parsed?.message || `E-mail enviado para ${params.destinatario}.`,
  };
}

async function consultarCarSpViaLocalProxy(codigoCar: string): Promise<CarSpResult> {
  const params = new URLSearchParams({
    service: 'WFS',
    version: '1.0.0',
    request: 'GetFeature',
    typeName: 'sicar:sicar_imoveis_sp',
    outputFormat: 'application/json',
    srsName: 'EPSG:4326',
    maxFeatures: '1',
    cql_filter: `cod_imovel='${codigoCar}'`,
  });

  const res = await fetch(`/api/sicar-wfs?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    throw new Error(`SICAR-SP retornou HTTP ${res.status}.`);
  }

  const data = (await res.json()) as {
    features?: Array<{
      geometry?: CarSpResult['poligono_geojson'];
      properties?: Record<string, unknown>;
    }>;
  };

  const feature = Array.isArray(data?.features) ? data.features[0] : undefined;
  if (!feature || !feature.geometry) {
    throw new Error(
      'Imóvel não encontrado na camada pública do SICAR-SP para o código informado.',
    );
  }

  const props = feature.properties ?? {};
  const areaRaw = Number(props.num_area ?? props.area_ha ?? props.area);
  const municipio = String(
    props.nom_municipio ?? props.municipio ?? props.nm_municip ?? '',
  ).trim();
  const uf = String(props.cod_estado ?? props.uf ?? 'SP')
    .trim()
    .slice(0, 2)
    .toUpperCase();
  const situacao = String(
    props.ind_status ?? props.des_condic ?? props.situacao ?? '',
  ).trim();

  return {
    codigo_car: codigoCar,
    municipio: municipio || undefined,
    uf: uf || 'SP',
    area_ha: Number.isFinite(areaRaw) && areaRaw > 0 ? Number(areaRaw.toFixed(4)) : undefined,
    situacao: situacao || undefined,
    fonte: 'SICAR Nacional WFS (proxy local)',
    poligono_geojson: feature.geometry,
  };
}

export async function consultarCarSp(codigoCar: string): Promise<CarSpResult> {
  const cleaned = codigoCar.trim().toUpperCase();
  if (!isValidCarCodeSp(cleaned)) {
    throw new Error(
      'Código CAR SP inválido. Use o padrão SP-XXXXXXX-XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX.',
    );
  }

  const normalized = normalizeCarCodeForProxy(cleaned);

  if (isDemo()) {
    return {
      codigo_car: normalized,
      municipio: 'Piracicaba',
      uf: 'SP',
      area_ha: 98.5,
      situacao: 'Ativo (Demonstração)',
      fonte: 'Base simulada local',
      poligono_geojson: {
        type: 'Polygon',
        coordinates: [
          [
            [-47.692, -22.695],
            [-47.674, -22.695],
            [-47.674, -22.711],
            [-47.692, -22.711],
            [-47.692, -22.695],
          ],
        ],
      },
      aviso:
        'Consulta simulada no Modo Demo. Conecte o Supabase com a Edge Function car-sp-proxy para buscar na base oficial do Estado de São Paulo (SICAR/DataGEO).',
    };
  }

  const { data, error } = await supabase!.functions.invoke('car-sp-proxy', {
    body: { codigo_car: normalized },
  });

  if (error) {
    if (import.meta.env.DEV) {
      try {
        return await consultarCarSpViaLocalProxy(normalized);
      } catch {
        // Fallback falhou — retorna o erro original da Edge Function
      }
    }
    throw new Error(
      await extractEdgeFunctionError(error, 'Não foi possível consultar o CAR SP.'),
    );
  }

  return data as CarSpResult;
}
