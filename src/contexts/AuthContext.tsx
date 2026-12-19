import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { DEMO_ORG_ID, DEMO_USER_ID } from '../data/demoSeed';
import { clearReferenceSnapshot } from '../lib/offlineQueue';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { configureErpRepository } from '../services/erpRepository';

const DEMO_SESSION_KEY = 'agrocontrol_demo_session_active_v1';
const USER_ORG_CACHE_PREFIX = 'agrocontrol_user_org_cache_v1:';

interface CachedUserOrg {
  organizacao_id: string;
  nome?: string;
  papel?: string;
  updated_at: string;
}

function saveUserOrgCache(userId: string, data: CachedUserOrg): void {
  try {
    localStorage.setItem(`${USER_ORG_CACHE_PREFIX}${userId}`, JSON.stringify(data));
  } catch {
    // ignora
  }
}

function loadUserOrgCache(userId: string): CachedUserOrg | null {
  try {
    const raw = localStorage.getItem(`${USER_ORG_CACHE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedUserOrg;
    return parsed?.organizacao_id ? parsed : null;
  } catch {
    return null;
  }
}

function clearUserOrgCache(userId?: string | null): void {
  try {
    if (userId) {
      localStorage.removeItem(`${USER_ORG_CACHE_PREFIX}${userId}`);
    } else {
      const toDelete: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(USER_ORG_CACHE_PREFIX)) toDelete.push(k);
      }
      toDelete.forEach((k) => localStorage.removeItem(k));
    }
  } catch {
    // ignora
  }
}

function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('err_internet_disconnected')
  );
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  organizacaoId: string | null;
  displayName: string;
  isDemoMode: boolean;
  isSupabaseConfigured: boolean;
  isAuthenticated: boolean;
  loading: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    email: string,
    password: string,
    nome: string,
    nomeFazenda: string,
  ) => Promise<{ needsEmailConfirm: boolean }>;
  resetPassword: (email: string) => Promise<void>;
  enterDemoMode: () => void;
  signOut: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function resolveOrCreateUserOrg(user: User, fallbackOrgName?: string): Promise<string> {
  const sb = supabase!;
  try {
    const { data: memberships, error } = await sb
      .from('membros_organizacao')
      .select('organizacao_id, nome, papel')
      .eq('user_id', user.id)
      .limit(1);

    if (error) {
      throw new Error(error.message);
    }

    if (memberships && memberships.length > 0) {
      const m = memberships[0] as { organizacao_id: string; nome?: string; papel?: string };
      saveUserOrgCache(user.id, {
        organizacao_id: m.organizacao_id,
        nome: m.nome,
        papel: m.papel,
        updated_at: new Date().toISOString(),
      });
      return m.organizacao_id;
    }

    const nomeUsuario =
      (user.user_metadata?.nome as string | undefined) ||
      user.email?.split('@')[0] ||
      'Produtor';
    const nomeOrg =
      fallbackOrgName ||
      (user.user_metadata?.nome_organizacao as string | undefined) ||
      `Propriedade de ${nomeUsuario}`;

    const { data: newOrgId, error: rpcError } = await sb.rpc('criar_organizacao_inicial', {
      p_nome: nomeOrg,
      p_nome_usuario: nomeUsuario,
    });

    if (rpcError) {
      throw new Error(rpcError.message);
    }

    const orgId = newOrgId as string;
    saveUserOrgCache(user.id, {
      organizacao_id: orgId,
      nome: nomeUsuario,
      papel: 'admin',
      updated_at: new Date().toISOString(),
    });
    return orgId;
  } catch (err) {
    // Fallback offline: usa o vínculo user_id -> organizacao_id salvo localmente
    if (isNetworkFailure(err)) {
      const cached = loadUserOrgCache(user.id);
      if (cached?.organizacao_id) {
        return cached.organizacao_id;
      }
    }
    throw err;
  }
}

function makeDemoUser(): User {
  return {
    id: DEMO_USER_ID,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'demo@sitioboaesperanca.agr.br',
    app_metadata: {},
    user_metadata: { nome: 'Carlos Eduardo (Demo)' },
    created_at: new Date().toISOString(),
  } as User;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [organizacaoId, setOrganizacaoId] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const activeRef = useRef(true);

  const activateDemo = useCallback(() => {
    try {
      localStorage.setItem(DEMO_SESSION_KEY, '1');
    } catch {
      // ignora
    }
    configureErpRepository({
      mode: 'demo',
      organizacaoId: DEMO_ORG_ID,
      userId: DEMO_USER_ID,
    });
    setIsDemoMode(true);
    setSession(null);
    setUser(makeDemoUser());
    setOrganizacaoId(DEMO_ORG_ID);
    setAuthError(null);
  }, []);

  const hydrateAuthenticatedSession = useCallback(
    async (nextSession: Session, fallbackOrgName?: string) => {
      try {
        const orgId = await resolveOrCreateUserOrg(nextSession.user, fallbackOrgName);
        if (!activeRef.current) return;
        configureErpRepository({
          mode: 'supabase',
          organizacaoId: orgId,
          userId: nextSession.user.id,
        });
        setIsDemoMode(false);
        setSession(nextSession);
        setUser(nextSession.user);
        setOrganizacaoId(orgId);
        setAuthError(null);
      } catch (err) {
        if (activeRef.current) {
          setAuthError(err instanceof Error ? err.message : 'Erro ao carregar organização.');
        }
      }
    },
    [],
  );

  useEffect(() => {
    activeRef.current = true;
    let deferredTimer: number | undefined;

    async function bootstrap() {
      const demoFlag =
        typeof localStorage !== 'undefined' && localStorage.getItem(DEMO_SESSION_KEY) === '1';

      if (!isSupabaseConfigured || !supabase) {
        if (demoFlag && activeRef.current) {
          activateDemo();
        }
        if (activeRef.current) setLoading(false);
        return;
      }

      if (demoFlag) {
        if (activeRef.current) {
          activateDemo();
          setLoading(false);
        }
        return;
      }

      try {
        const { data } = await supabase.auth.getSession();
        if (!activeRef.current) return;

        if (data.session?.user) {
          await hydrateAuthenticatedSession(data.session);
        }
      } catch (err) {
        if (activeRef.current) {
          setAuthError(err instanceof Error ? err.message : 'Erro ao restaurar sessão.');
        }
      } finally {
        if (activeRef.current) setLoading(false);
      }
    }

    void bootstrap();

    if (!isSupabaseConfigured || !supabase) {
      return () => {
        activeRef.current = false;
      };
    }

    // L6: adia chamadas ao Supabase para fora do callback síncrono onAuthStateChange (evita lock do Auth v2)
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!activeRef.current) return;
      if (!nextSession?.user) {
        const demoFlag =
          typeof localStorage !== 'undefined' && localStorage.getItem(DEMO_SESSION_KEY) === '1';
        if (!demoFlag) {
          setSession(null);
          setUser(null);
          setOrganizacaoId(null);
          setIsDemoMode(false);
        }
        return;
      }

      try {
        localStorage.removeItem(DEMO_SESSION_KEY);
      } catch {
        // ignora
      }

      if (deferredTimer !== undefined) {
        window.clearTimeout(deferredTimer);
      }
      deferredTimer = window.setTimeout(() => {
        if (activeRef.current) {
          void hydrateAuthenticatedSession(nextSession);
        }
      }, 0);
    });

    return () => {
      activeRef.current = false;
      if (deferredTimer !== undefined) {
        window.clearTimeout(deferredTimer);
      }
      subscription.subscription.unsubscribe();
    };
  }, [activateDemo, hydrateAuthenticatedSession]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      if (!isSupabaseConfigured || !supabase) {
        throw new Error('Supabase não configurado neste ambiente. Utilize o Modo Demonstração.');
      }
      try {
        localStorage.removeItem(DEMO_SESSION_KEY);
      } catch {
        // ignora
      }
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setAuthError(error.message);
        throw new Error(error.message);
      }
      if (data.session && data.user) {
        await hydrateAuthenticatedSession(data.session);
      }
    },
    [hydrateAuthenticatedSession],
  );

  const signUp = useCallback(
    async (email: string, password: string, nome: string, nomeFazenda: string) => {
      setAuthError(null);
      if (!isSupabaseConfigured || !supabase) {
        throw new Error('Supabase não configurado neste ambiente. Utilize o Modo Demonstração.');
      }
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            nome,
            nome_organizacao: nomeFazenda,
          },
        },
      });
      if (error) {
        setAuthError(error.message);
        throw new Error(error.message);
      }
      if (data.session && data.user) {
        await hydrateAuthenticatedSession(data.session, nomeFazenda);
        return { needsEmailConfirm: false };
      }
      return { needsEmailConfirm: true };
    },
    [hydrateAuthenticatedSession],
  );

  const resetPassword = useCallback(async (email: string) => {
    setAuthError(null);
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase não configurado neste ambiente.');
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    });
    if (error) {
      setAuthError(error.message);
      throw new Error(error.message);
    }
  }, []);

  const signOut = useCallback(async () => {
    const prevOrgId = organizacaoId;
    const prevUserId = user?.id;

    try {
      localStorage.removeItem(DEMO_SESSION_KEY);
    } catch {
      // ignora
    }

    if (!isDemoMode) {
      // Limpa cache local sensível ao encerrar sessão (evita vazamento cross-tenant em tablet compartilhado)
      await clearReferenceSnapshot(prevOrgId);
      clearUserOrgCache(prevUserId);
    }

    if (supabase && !isDemoMode) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setSession(null);
    setOrganizacaoId(null);
    setIsDemoMode(false);
    setAuthError(null);
  }, [isDemoMode, organizacaoId, user?.id]);

  const displayName =
    (user?.user_metadata?.nome as string | undefined) ||
    user?.email?.split('@')[0] ||
    'Produtor Rural';

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        organizacaoId,
        displayName,
        isDemoMode,
        isSupabaseConfigured,
        isAuthenticated: Boolean(user && organizacaoId),
        loading,
        authError,
        signIn,
        signUp,
        resetPassword,
        enterDemoMode: activateDemo,
        signOut,
        clearError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de AuthProvider.');
  }
  return ctx;
}
