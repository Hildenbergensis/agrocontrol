import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  Atividade,
  AtividadeInsumo,
  CarSpResult,
  Cliente,
  Cotacao,
  CotacaoItem,
  Cultura,
  CustoLoteAnimal,
  CustoTalhaoSafra,
  EventoCalendario,
  Fazenda,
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

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
  id: string;
  type: ToastType;
  title: string;
  description?: string;
}

const EMPTY_SNAPSHOT: SnapshotDadosErp = {
  organizacao: null,
  membros: [],
  fazendas: [],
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

export interface ErpContextValue {
  // Dados
  snapshot: SnapshotDadosErp;
  organizacao: Organizacao | null;
  membros: MembroOrganizacao[];
  fazendas: Fazenda[];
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

  // Toasts
  toasts: ToastMessage[];
  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  removeToast: (id: string) => void;

  // Mutações CRUD
  saveFazenda: (data: Partial<Fazenda>) => Promise<Fazenda>;
  deleteFazenda: (id: string) => Promise<void>;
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
  }) => Promise<{ ok: boolean; modo: 'enviado' | 'simulado'; mensagem: string }>;
  consultarCarSp: (codigoCar: string) => Promise<CarSpResult>;
}

const ErpContext = createContext<ErpContextValue | null>(null);

export function ErpProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isDemoMode, organizacaoId } = useAuth();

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
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = generateUuid();
      setToasts((prev) => [...prev.slice(-4), { ...toast, id }]);
      window.setTimeout(() => removeToast(id), 4500);
    },
    [removeToast],
  );

  const loadPending = useCallback(async () => {
    const items = await listPendingApontamentos();
    setPendingApontamentos(items);
    return items;
  }, []);

  const refreshData = useCallback(async () => {
    if (!isAuthenticated || !organizacaoId) {
      setSnapshot(EMPTY_SNAPSHOT);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const next = await repo.loadAllErpData();
      setSnapshot(next);
      await saveReferenceSnapshot(next);

      // Seleciona safra ativa por padrão apenas se ainda não houver seleção válida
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
      const cached = await loadReferenceSnapshot();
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
    refreshData();
  }, [refreshData]);

  const syncOfflineQueue = useCallback(async (): Promise<number> => {
    if (!isAuthenticated) return 0;
    const queue = await listPendingApontamentos();
    if (queue.length === 0) return 0;

    setSyncing(true);
    let syncedCount = 0;

    for (const item of queue) {
      try {
        await repo.registrarApontamento(item.payload);
        await removePendingApontamento(item.client_uuid);
        syncedCount += 1;
      } catch (err) {
        await updatePendingError(
          item.client_uuid,
          err instanceof Error ? err.message : 'Falha na sincronização',
        );
      }
    }

    await loadPending();
    setSyncing(false);

    if (syncedCount > 0) {
      await refreshData();
      addToast({
        type: 'success',
        title: `${syncedCount} apontamento(s) sincronizado(s)`,
        description: 'A fila offline foi enviada com sucesso.',
      });
    }
    return syncedCount;
  }, [isAuthenticated, loadPending, refreshData, addToast]);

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
    return buildEventosCalendario(
      snapshot.financeiroLancamentos,
      snapshot.atividades,
      snapshot.talhoes,
      snapshot.lotesAnimais,
    );
  }, [snapshot.financeiroLancamentos, snapshot.atividades, snapshot.talhoes, snapshot.lotesAnimais]);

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
      if (!isOnline && !isDemoMode) {
        await enqueueApontamento(payload);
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
        if (!isDemoMode) {
          await enqueueApontamento(payload);
          await loadPending();
          addToast({
            type: 'warning',
            title: 'Sem conexão — salvo localmente',
            description: err instanceof Error ? err.message : 'Na fila de sincronização.',
          });
          return { synced: false, offlineQueued: true };
        }
        throw err;
      }
    },
    [isOnline, isDemoMode, loadPending, refreshData, addToast],
  );

  const value: ErpContextValue = {
    snapshot,
    organizacao: snapshot.organizacao,
    membros: snapshot.membros,
    fazendas: snapshot.fazendas,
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

    toasts,
    addToast,
    removeToast,

    saveFazenda: (d) => withRefresh(() => repo.saveFazenda(d)),
    deleteFazenda: (id) => withRefresh(() => repo.deleteFazenda(id)),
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
  };

  return <ErpContext.Provider value={value}>{children}</ErpContext.Provider>;
}

export function useErp(): ErpContextValue {
  const ctx = useContext(ErpContext);
  if (!ctx) {
    throw new Error('useErp deve ser utilizado dentro de ErpProvider.');
  }
  return ctx;
}
