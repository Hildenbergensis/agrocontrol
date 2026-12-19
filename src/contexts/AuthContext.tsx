import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { DEMO_ORG_ID, DEMO_USER_ID } from '../data/demoSeed';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { configureErpRepository } from '../services/erpRepository';

const DEMO_SESSION_KEY = 'agrocontrol_demo_session_active_v1';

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
  signUp: (email: string, password: string, nome: string, nomeFazenda: string) => Promise<{ needsEmailConfirm: boolean }>;
  resetPassword: (email: string) => Promise<void>;
  enterDemoMode: () => void;
  signOut: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function resolveOrCreateUserOrg(user: User, fallbackOrgName?: string): Promise<string> {
  const sb = supabase!;
  const { data: memberships, error } = await sb
    .from('membros_organizacao')
    .select('organizacao_id')
    .eq('user_id', user.id)
    .limit(1);

  if (error) {
    throw new Error(error.message);
  }

  if (memberships && memberships.length > 0) {
    return memberships[0].organizacao_id as string;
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

  return newOrgId as string;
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

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      const demoFlag =
        typeof localStorage !== 'undefined' && localStorage.getItem(DEMO_SESSION_KEY) === '1';

      if (!isSupabaseConfigured || !supabase) {
        if (demoFlag && active) {
          activateDemo();
        }
        if (active) setLoading(false);
        return;
      }

      if (demoFlag) {
        if (active) {
          activateDemo();
          setLoading(false);
        }
        return;
      }

      try {
        const { data } = await supabase.auth.getSession();
        if (!active) return;

        if (data.session?.user) {
          const orgId = await resolveOrCreateUserOrg(data.session.user);
          if (!active) return;
          configureErpRepository({
            mode: 'supabase',
            organizacaoId: orgId,
            userId: data.session.user.id,
          });
          setIsDemoMode(false);
          setSession(data.session);
          setUser(data.session.user);
          setOrganizacaoId(orgId);
        }
      } catch (err) {
        if (active) {
          setAuthError(err instanceof Error ? err.message : 'Erro ao restaurar sessão.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    bootstrap();

    if (!isSupabaseConfigured || !supabase) {
      return () => {
        active = false;
      };
    }

    const { data: subscription } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!active) return;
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

      try {
        const orgId = await resolveOrCreateUserOrg(nextSession.user);
        if (!active) return;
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
        if (active) {
          setAuthError(err instanceof Error ? err.message : 'Erro ao carregar organização.');
        }
      }
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [activateDemo]);

  const signIn = useCallback(async (email: string, password: string) => {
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
    if (data.user) {
      const orgId = await resolveOrCreateUserOrg(data.user);
      configureErpRepository({ mode: 'supabase', organizacaoId: orgId, userId: data.user.id });
      setIsDemoMode(false);
      setSession(data.session);
      setUser(data.user);
      setOrganizacaoId(orgId);
    }
  }, []);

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
        const orgId = await resolveOrCreateUserOrg(data.user, nomeFazenda);
        configureErpRepository({ mode: 'supabase', organizacaoId: orgId, userId: data.user.id });
        setIsDemoMode(false);
        setSession(data.session);
        setUser(data.user);
        setOrganizacaoId(orgId);
        return { needsEmailConfirm: false };
      }
      return { needsEmailConfirm: true };
    },
    [],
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
    try {
      localStorage.removeItem(DEMO_SESSION_KEY);
    } catch {
      // ignora
    }
    if (supabase && !isDemoMode) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setSession(null);
    setOrganizacaoId(null);
    setIsDemoMode(false);
    setAuthError(null);
  }, [isDemoMode]);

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
