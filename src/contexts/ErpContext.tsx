import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Atividade,
  AtividadeInsumo,
  CarSpResult,
  CategoriaPersonalizada,
  Cliente,
  Cotacao,
  CotacaoItem,
  Cultura,
  CustoLoteAnimal,
  CustoTalhaoSafra,
  EventoCalendario,
  Fazenda,
  FazendaCar,
  FinanceiroLancamento,
  Fornecedor,
  Insumo,
  LoteAnimal,
  Maquina,
  MembroOrganizacao,
  MovimentacaoEstoque,
  NotaFiscalEntrada,
  NotaFiscalEntradaItem,
  Organizacao,
  PendingOfflineApontamento,
  RegistrarApontamentoInput,
  RegistrarNotaFiscalInput,
  Safra,
  SnapshotDadosErp,
  StatusLancamentoFinanceiro,
  Talhao,
  TalhaoSafra,
} from '../types/erp';
import {
  buildEventosCalendario,
  calcularCustoLoteAnimal,
  calcularCustoTalhaoSafra,
} from '../lib/calculations';
import { generateUuid } from '../lib/format';
import {
  enqueueApontamento,
  listPendingApontamentos,
  loadReferenceSnapshot,
  removePendingApontamento,
  saveReferenceSnapshot,
  updatePendingError,
} from '../lib/offlineQueue';
import * as repo from '../services/erpRepository';
import { useAuth } from './AuthContext';
import { ToastProvider, useToastActions, type ToastMessage, type ToastType } from './ToastContext';

export type { ToastType, ToastMessage };

function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('fetch failed')
  );
}

const EMPTY_SNAPSHOT: SnapshotDadosErp = {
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
  updatedAt: '',
};

const EMPTY_TOASTS: ToastMessage[] = [];

export interface ErpContextValue {
  // Dados
  snapshot: SnapshotDadosErp;
  organizacao: Organizacao | null;
  membros: MembroOrganizacao[];
  fazendas: Fazenda[];
  fazendaCars: FazendaCar[];
  categoriasPersonalizadas: CategoriaPersonalizada[];
  talhoes: Talhao[];
  safras: Safra[];
  culturas: Cultura[];
  talhaoSafras: TalhaoSafra[];
  lotesAnimais: LoteAnimal[];
  fornecedores: Fornecedor[];
  clientes: Cliente[];
  maquinas: Maquina[];
  insumos: Insumo[];
  cotacoes: Cotacao[];
  cotacaoItens: CotacaoItem[];
  notasFiscaisEntrada: NotaFiscalEntrada[];
  notasFiscaisEntradaItens: NotaFiscalEntradaItem[];
  atividades: Atividade[];
  atividadeInsumos: AtividadeInsumo[];
  movimentacoesEstoque: MovimentacaoEstoque[];
  financeiroLancamentos: FinanceiroLancamento[];

  // Analíticos derivados
  custosTalhaoSafra: CustoTalhaoSafra[];
  custosLoteAnimal: CustoLoteAnimal[];
  eventosCalendario: EventoCalendario[];
  insumosCriticos: Insumo[];

  // Filtros globais
  selectedFazendaId: string;
  setSelectedFazendaId: (id: string) => void;
  selectedSafraId: string;
  setSelectedSafraId: (id: string) => void;

  // Status
  isDemoMode: boolean;
  isOnline: boolean;
  loading: boolean;
  error: string | null;
  pendingApontamentos: PendingOfflineApontamento[];
  syncing: boolean;

  // Ações de sistema
  refreshData: () => Promise<void>;
  resetDemoData: () => Promise<void>;
  syncOfflineQueue: () => Promise<number>;
  discardPendingApontamento: (clientUuid: string) => Promise<void>;

  // Toasts (isolados em ToastContext para não re-renderizar o app inteiro ao expirar)
  toasts: ToastMessage[];
  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  removeToast: (id: string) => void;

  // Mutações CRUD
  saveFazenda: (data: Partial<Fazenda>) => Promise<Fazenda>;
  deleteFazenda: (id: string) => Promise<void>;
  saveFazendaCar: (data: Partial<FazendaCar>) => Promise<FazendaCar>;
  deleteFazendaCar: (id: string) => Promise<void>;
  saveCategoriaPersonalizada: (
    data: Partial<CategoriaPersonalizada>,
  ) => Promise<CategoriaPersonalizada>;
  deleteCategoriaPersonalizada: (id: string) => Promise<void>;
  saveTalhao: (data: Partial<Talhao>) => Promise<Talhao>;
  deleteTalhao: (id: string) => Promise<void>;
  saveSafra: (data: Partial<Safra>) => Promise<Safra>;
  deleteSafra: (id: string) => Promise<void>;
  saveCultura: (data: Partial<Cultura>) => Promise<Cultura>;
  deleteCultura: (id: string) => Promise<void>;
  saveTalhaoSafra: (data: Partial<TalhaoSafra>) => Promise<TalhaoSafra>;
  deleteTalhaoSafra: (id: string) => Promise<void>;
  saveLoteAnimal: (data: Partial<LoteAnimal>) => Promise<LoteAnimal>;
  deleteLoteAnimal: (id: string) => Promise<void>;
  saveFornecedor: (data: Partial<Fornecedor>) => Promise<Fornecedor>;
  deleteFornecedor: (id: string) => Promise<void>;
  saveCliente: (data: Partial<Cliente>) => Promise<Cliente>;
  deleteCliente: (id: string) => Promise<void>;
  saveMaquina: (data: Partial<Maquina>) => Promise<Maquina>;
  deleteMaquina: (id: string) => Promise<void>;
  saveInsumo: (data: Partial<Insumo>) => Promise<Insumo>;
  deleteInsumo: (id: string) => Promise<void>;
  saveCotacaoComItens: (
    cotacao: Partial<Cotacao>,
    itens: Array<Partial<CotacaoItem>>,
  ) => Promise<{ cotacao: Cotacao; itens: CotacaoItem[] }>;
  deleteCotacao: (id: string) => Promise<void>;
  registrarNotaFiscalEntrada: (
    input: RegistrarNotaFiscalInput,
  ) => Promise<{ notaFiscal: NotaFiscalEntrada; itens: NotaFiscalEntradaItem[] }>;
  registrarApontamento: (
    input: RegistrarApontamentoInput,
  ) => Promise<{ synced: boolean; offlineQueued: boolean; deduplicated?: boolean }>;
  ajustarEstoque: (params: {
    insumo_id: string;
    tipo: 'ajuste_positivo' | 'ajuste_negativo' | 'devolucao';
    quantidade: number;
    custo_unitario?: number;
    observacao?: string;
  }) => Promise<Insumo>;
  saveFinanceiroLancamento: (data: Partial<FinanceiroLancamento>) => Promise<FinanceiroLancamento>;
  deleteFinanceiroLancamento: (id: string) => Promise<void>;
  atualizarStatusFinanceiro: (
    id: string,
    status: StatusLancamentoFinanceiro,
    dataLiquidacao?: string | null,
  ) => Promise<FinanceiroLancamento>;
  enviarEmailCotacao: (params: {
    cotacao_id: string;
    destinatario: string;
    assunto: string;
    html: string;
    texto: string;
    nota_complementar?: string;
    replyTo?: string;
  }) => Promise<{ ok: boolean; modo: 'enviado' | 'simulado'; mensagem: string }>;
  consultarCarSp: (codigoCar: string) => Promise<CarSpResult>;
}

const ErpContext = createContext<ErpContextValue | null>(null);

function ErpProviderInner({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isDemoMode, organizacaoId } = useAuth();
  const { addToast, removeToast } = useToastActions();

  const [snapshot, setSnapshot] = useState<SnapshotDadosErp>(EMPTY_SNAPSHOT);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedFazendaId, setSelectedFazendaId] = useState<string>('all');
  const [selectedSafraId, setSelectedSafraId] = useState<string>('all');
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingApontamentos, setPendingApontamentos] = useState<PendingOfflineApontamento[]>([]);
  const [syncing, setSyncing] = useState<boolean>(false);
  const syncingRef = useRef<boolean>(false);

  const loadPending = useCallback(async () => {
    if (!organizacaoId || isDemoMode) {
      setPendingApontamentos([]);
      return [];
    }
    const items = await listPendingApontamentos(organizacaoId);
    setPendingApontamentos(items);
    return items;
  }, [organizacaoId, isDemoMode]);

  const refreshData = useCallback(async () => {
    if (!isAuthenticated || !organizacaoId) {
      setSnapshot(EMPTY_SNAPSHOT);
      setPendingApontamentos([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const next = await repo.loadAllErpData();
      setSnapshot(next);
      await saveReferenceSnapshot(organizacaoId, next);

      setSelectedSafraId((prev) => {
        if (prev !== 'all' && next.safras.some((s) => s.id === prev)) return prev;
        const ativa = next.safras.find((s) => s.ativa);
        return ativa ? ativa.id : 'all';
      });
      setSelectedFazendaId((prev) => {
        if (prev !== 'all' && next.fazendas.some((f) => f.id === prev)) return prev;
        return next.fazendas.length === 1 ? next.fazendas[0].id : 'all';
      });
    } catch (err) {
      const cached = await loadReferenceSnapshot(organizacaoId);
      if (cached) {
        setSnapshot(cached);
        setError('Sem conexão com o servidor. Exibindo últimos dados salvos localmente.');
      } else {
        setError(err instanceof Error ? err.message : 'Erro ao carregar dados do ERP.');
      }
    } finally {
      setLoading(false);
      await loadPending();
    }
  }, [isAuthenticated, organizacaoId, loadPending]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  const syncOfflineQueue = useCallback(async (): Promise<number> => {
    if (!isAuthenticated || !organizacaoId || isDemoMode) return 0;
    if (syncingRef.current) return 0;

    const queue = await listPendingApontamentos(organizacaoId);
    if (queue.length === 0) return 0;

    syncingRef.current = true;
    setSyncing(true);
    let syncedCount = 0;

    try {
      for (const item of queue) {
        try {
          await repo.registrarApontamento({
            ...item.payload,
            origem_offline: true,
          });
          await removePendingApontamento(item.client_uuid);
          syncedCount += 1;
        } catch (err) {
          await updatePendingError(
            item.client_uuid,
            err instanceof Error ? err.message : 'Falha na sincronização',
          );
        }
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }

    await loadPending();

    if (syncedCount > 0) {
      await refreshData();
      addToast({
        type: 'success',
        title: `${syncedCount} apontamento(s) sincronizado(s)`,
        description: 'A fila offline foi enviada com sucesso.',
      });
    }
    return syncedCount;
  }, [isAuthenticated, organizacaoId, isDemoMode, loadPending, refreshData, addToast]);

  const discardPendingApontamento = useCallback(
    async (clientUuid: string) => {
      await removePendingApontamento(clientUuid);
      await loadPending();
      addToast({
        type: 'info',
        title: 'Pendência descartada',
        description: 'O apontamento foi removido da fila offline local.',
      });
    },
    [loadPending, addToast],
  );

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      addToast({
        type: 'info',
        title: 'Conexão restabelecida',
        description: 'Verificando apontamentos pendentes para sincronização.',
      });
      void syncOfflineQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
      addToast({
        type: 'warning',
        title: 'Você está offline',
        description: 'Apontamentos de campo serão salvos na fila local do dispositivo.',
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [addToast, syncOfflineQueue]);

  // Cálculos derivados
  const custosTalhaoSafra = useMemo<CustoTalhaoSafra[]>(() => {
    const fazMap = new Map(snapshot.fazendas.map((f) => [f.id, f]));
    const talMap = new Map(snapshot.talhoes.map((t) => [t.id, t]));
    const safMap = new Map(snapshot.safras.map((s) => [s.id, s]));
    const culMap = new Map(snapshot.culturas.map((c) => [c.id, c]));

    return snapshot.talhaoSafras
      .map((ts) => {
        const talhao = talMap.get(ts.talhao_id);
        const fazenda = talhao ? fazMap.get(talhao.fazenda_id) : undefined;
        return calcularCustoTalhaoSafra({
          talhaoSafra: ts,
          talhao,
          fazenda,
          safra: safMap.get(ts.safra_id),
          cultura: culMap.get(ts.cultura_id),
          atividades: snapshot.atividades,
          atividadeInsumos: snapshot.atividadeInsumos,
          financeiroLancamentos: snapshot.financeiroLancamentos,
        });
      })
      .filter((c) => {
        if (selectedFazendaId !== 'all' && c.fazenda_id !== selectedFazendaId) return false;
        if (selectedSafraId !== 'all' && c.safra_id !== selectedSafraId) return false;
        return true;
      });
  }, [snapshot, selectedFazendaId, selectedSafraId]);

  const custosLoteAnimal = useMemo<CustoLoteAnimal[]>(() => {
    const fazMap = new Map(snapshot.fazendas.map((f) => [f.id, f]));
    return snapshot.lotesAnimais
      .map((lote) =>
        calcularCustoLoteAnimal({
          lote,
          fazenda: fazMap.get(lote.fazenda_id),
          atividades: snapshot.atividades,
          atividadeInsumos: snapshot.atividadeInsumos,
          financeiroLancamentos: snapshot.financeiroLancamentos,
        }),
      )
      .filter((c) => selectedFazendaId === 'all' || c.fazenda_id === selectedFazendaId);
  }, [snapshot, selectedFazendaId]);

  const eventosCalendario = useMemo<EventoCalendario[]>(() => {
    const lancamentosFiltrados =
      selectedFazendaId === 'all'
        ? snapshot.financeiroLancamentos
        : snapshot.financeiroLancamentos.filter(
            (f) => !f.fazenda_id || f.fazenda_id === selectedFazendaId,
          );
    const atividadesFiltradas =
      selectedFazendaId === 'all'
        ? snapshot.atividades
        : snapshot.atividades.filter((a) => a.fazenda_id === selectedFazendaId);

    return buildEventosCalendario(
      lancamentosFiltrados,
      atividadesFiltradas,
      snapshot.talhoes,
      snapshot.lotesAnimais,
    );
  }, [
    snapshot.financeiroLancamentos,
    snapshot.atividades,
    snapshot.talhoes,
    snapshot.lotesAnimais,
    selectedFazendaId,
  ]);

  const insumosCriticos = useMemo<Insumo[]>(() => {
    return snapshot.insumos.filter((i) => i.ativo && i.estoque_atual <= i.estoque_minimo);
  }, [snapshot.insumos]);

  const resetDemoData = useCallback(async () => {
    repo.resetDemoStore();
    await refreshData();
    addToast({
      type: 'info',
      title: 'Dados de demonstração restaurados',
      description: 'O Sítio Boa Esperança voltou ao estado inicial.',
    });
  }, [refreshData, addToast]);

  const withRefresh = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      const result = await fn();
      await refreshData();
      return result;
    },
    [refreshData],
  );

  const registrarApontamento = useCallback(
    async (
      input: RegistrarApontamentoInput,
    ): Promise<{ synced: boolean; offlineQueued: boolean; deduplicated?: boolean }> => {
      const payload: RegistrarApontamentoInput = {
        ...input,
        client_uuid: input.client_uuid || generateUuid(),
      };

      // Offline real (exceto demo local que grava no localStorage)
      if (!isOnline && !isDemoMode && organizacaoId) {
        await enqueueApontamento({ ...payload, origem_offline: true }, organizacaoId);
        await loadPending();
        addToast({
          type: 'warning',
          title: 'Salvo na fila offline',
          description: 'Será sincronizado automaticamente quando houver sinal.',
        });
        return { synced: false, offlineQueued: true };
      }

      try {
        const res = await repo.registrarApontamento(payload);
        await refreshData();
        return { synced: true, offlineQueued: false, deduplicated: res.deduplicated };
      } catch (err) {
        // AUD-14: só enfileira em falha real de rede/offline; erros de permissão/RLS/FK sobem ao usuário
        if (!isDemoMode && organizacaoId && isNetworkError(err)) {
          await enqueueApontamento({ ...payload, origem_offline: true }, organizacaoId);
          await loadPending();
          addToast({
            type: 'warning',
            title: 'Sem conexão — salvo localmente',
            description: 'Apontamento adicionado à fila de sincronização.',
          });
          return { synced: false, offlineQueued: true };
        }
        throw err;
      }
    },
    [isOnline, isDemoMode, organizacaoId, loadPending, refreshData, addToast],
  );

  const value = useMemo<ErpContextValue>(
    () => ({
      snapshot,
      organizacao: snapshot.organizacao,
      membros: snapshot.membros,
      fazendas: snapshot.fazendas,
      fazendaCars: snapshot.fazendaCars ?? [],
      categoriasPersonalizadas: snapshot.categoriasPersonalizadas ?? [],
      talhoes: snapshot.talhoes,
      safras: snapshot.safras,
      culturas: snapshot.culturas,
      talhaoSafras: snapshot.talhaoSafras,
      lotesAnimais: snapshot.lotesAnimais,
      fornecedores: snapshot.fornecedores,
      clientes: snapshot.clientes,
      maquinas: snapshot.maquinas,
      insumos: snapshot.insumos,
      cotacoes: snapshot.cotacoes,
      cotacaoItens: snapshot.cotacaoItens,
      notasFiscaisEntrada: snapshot.notasFiscaisEntrada,
      notasFiscaisEntradaItens: snapshot.notasFiscaisEntradaItens,
      atividades: snapshot.atividades,
      atividadeInsumos: snapshot.atividadeInsumos,
      movimentacoesEstoque: snapshot.movimentacoesEstoque,
      financeiroLancamentos: snapshot.financeiroLancamentos,

      custosTalhaoSafra,
      custosLoteAnimal,
      eventosCalendario,
      insumosCriticos,

      selectedFazendaId,
      setSelectedFazendaId,
      selectedSafraId,
      setSelectedSafraId,

      isDemoMode,
      isOnline,
      loading,
      error,
      pendingApontamentos,
      syncing,

      refreshData,
      resetDemoData,
      syncOfflineQueue,
      discardPendingApontamento,

      toasts: EMPTY_TOASTS,
      addToast,
      removeToast,

      saveFazenda: (d) => withRefresh(() => repo.saveFazenda(d)),
      deleteFazenda: (id) => withRefresh(() => repo.deleteFazenda(id)),
      saveFazendaCar: (d) => withRefresh(() => repo.saveFazendaCar(d)),
      deleteFazendaCar: (id) => withRefresh(() => repo.deleteFazendaCar(id)),
      saveCategoriaPersonalizada: (d) => withRefresh(() => repo.saveCategoriaPersonalizada(d)),
      deleteCategoriaPersonalizada: (id) => withRefresh(() => repo.deleteCategoriaPersonalizada(id)),
      saveTalhao: (d) => withRefresh(() => repo.saveTalhao(d)),
      deleteTalhao: (id) => withRefresh(() => repo.deleteTalhao(id)),
      saveSafra: (d) => withRefresh(() => repo.saveSafra(d)),
      deleteSafra: (id) => withRefresh(() => repo.deleteSafra(id)),
      saveCultura: (d) => withRefresh(() => repo.saveCultura(d)),
      deleteCultura: (id) => withRefresh(() => repo.deleteCultura(id)),
      saveTalhaoSafra: (d) => withRefresh(() => repo.saveTalhaoSafra(d)),
      deleteTalhaoSafra: (id) => withRefresh(() => repo.deleteTalhaoSafra(id)),
      saveLoteAnimal: (d) => withRefresh(() => repo.saveLoteAnimal(d)),
      deleteLoteAnimal: (id) => withRefresh(() => repo.deleteLoteAnimal(id)),
      saveFornecedor: (d) => withRefresh(() => repo.saveFornecedor(d)),
      deleteFornecedor: (id) => withRefresh(() => repo.deleteFornecedor(id)),
      saveCliente: (d) => withRefresh(() => repo.saveCliente(d)),
      deleteCliente: (id) => withRefresh(() => repo.deleteCliente(id)),
      saveMaquina: (d) => withRefresh(() => repo.saveMaquina(d)),
      deleteMaquina: (id) => withRefresh(() => repo.deleteMaquina(id)),
      saveInsumo: (d) => withRefresh(() => repo.saveInsumo(d)),
      deleteInsumo: (id) => withRefresh(() => repo.deleteInsumo(id)),
      saveCotacaoComItens: (c, it) => withRefresh(() => repo.saveCotacaoComItens(c, it)),
      deleteCotacao: (id) => withRefresh(() => repo.deleteCotacao(id)),
      registrarNotaFiscalEntrada: (inp) => withRefresh(() => repo.registrarNotaFiscalEntrada(inp)),
      registrarApontamento,
      ajustarEstoque: (params) => withRefresh(() => repo.ajustarEstoque(params)),
      saveFinanceiroLancamento: (d) => withRefresh(() => repo.saveFinanceiroLancamento(d)),
      deleteFinanceiroLancamento: (id) => withRefresh(() => repo.deleteFinanceiroLancamento(id)),
      atualizarStatusFinanceiro: (id, st, dt) =>
        withRefresh(() => repo.atualizarStatusFinanceiro(id, st, dt)),
      enviarEmailCotacao: (params) => withRefresh(() => repo.enviarEmailCotacao(params)),
      consultarCarSp: (codigo) => repo.consultarCarSp(codigo),
    }),
    [
      snapshot,
      custosTalhaoSafra,
      custosLoteAnimal,
      eventosCalendario,
      insumosCriticos,
      selectedFazendaId,
      selectedSafraId,
      isDemoMode,
      isOnline,
      loading,
      error,
      pendingApontamentos,
      syncing,
      refreshData,
      resetDemoData,
      syncOfflineQueue,
      discardPendingApontamento,
      addToast,
      removeToast,
      withRefresh,
      registrarApontamento,
    ],
  );

  return <ErpContext.Provider value={value}>{children}</ErpContext.Provider>;
}

export function ErpProvider({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <ErpProviderInner>{children}</ErpProviderInner>
    </ToastProvider>
  );
}

export function useErp(): ErpContextValue {
  const ctx = useContext(ErpContext);
  if (!ctx) {
    throw new Error('useErp deve ser utilizado dentro de ErpProvider.');
  }
  return ctx;
}
