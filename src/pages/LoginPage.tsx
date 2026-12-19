import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  ShieldCheck,
  Sprout,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { Button, Input } from '../components/ui';

type Mode = 'login' | 'signup' | 'reset';

export function LoginPage() {
  const {
    isAuthenticated,
    isSupabaseConfigured,
    signIn,
    signUp,
    resetPassword,
    enterDemoMode,
    authError,
    clearError,
  } = useAuth();

  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nome, setNome] = useState('');
  const [nomeFazenda, setNomeFazenda] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const switchMode = (next: Mode) => {
    setMode(next);
    setLocalError(null);
    setFeedback(null);
    clearError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setFeedback(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await signIn(email.trim(), password);
      } else if (mode === 'signup') {
        if (!nome.trim() || !nomeFazenda.trim()) {
          setLocalError('Informe seu nome e o nome da propriedade.');
          return;
        }
        const res = await signUp(email.trim(), password, nome.trim(), nomeFazenda.trim());
        if (res.needsEmailConfirm) {
          setFeedback('Cadastro criado! Confira seu e-mail para confirmar a conta antes de entrar.');
          setMode('login');
        }
      } else {
        await resetPassword(email.trim());
        setFeedback('Enviamos instruções de recuperação para seu e-mail.');
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Erro ao processar solicitação.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = localError || authError;

  return (
    <div className="min-h-screen bg-slate-50 grid lg:grid-cols-2">
      {/* Painel institucional Agro */}
      <div className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-agro-900 via-agro-800 to-agro-700 p-12 text-white relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-10"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 25%, #86efac 0%, transparent 45%), radial-gradient(circle at 80% 80%, #bbf7d0 0%, transparent 40%)',
          }}
        />
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 backdrop-blur border border-white/25">
            <Sprout className="h-7 w-7 text-agro-100" />
          </div>
          <div>
            <p className="text-xl font-bold tracking-tight">AgroControl ERP</p>
            <p className="text-xs text-agro-100/90">Gestão Rural Familiar Inteligente</p>
          </div>
        </div>

        <div className="relative z-10 space-y-6 max-w-md">
          <h1 className="text-4xl font-bold leading-tight tracking-tight">
            Controle completo da porteira para dentro — mesmo sem sinal no campo.
          </h1>
          <p className="text-agro-100 text-sm leading-relaxed">
            Acompanhe custos por hectare e por saca, lotes animais, estoque de defensivos,
            cotações por e-mail e fluxo financeiro em um só lugar.
          </p>

          <div className="grid grid-cols-1 gap-3 pt-2">
            {[
              { icon: MapPin, text: 'Mapeamento de talhões via satélite e consulta CAR SP' },
              { icon: ClipboardCheck, text: 'Apontamentos de campo offline com baixa automática de estoque' },
              { icon: Wallet, text: 'Contas a pagar/receber com NFs emitidas e centros de custo' },
              { icon: ShieldCheck, text: 'Dados protegidos por organização com RLS no PostgreSQL' },
            ].map(({ icon: Icon, text }) => (
              <div key={text} className="flex items-center gap-3 text-sm text-agro-50">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10">
                  <Icon className="h-4 w-4 text-agro-200" />
                </span>
                <span>{text}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="relative z-10 text-xs text-agro-200/80">
          AgroControl ERP • Desenvolvido para propriedades familiares no Brasil
        </p>
      </div>

      {/* Formulário */}
      <div className="flex flex-col justify-center px-5 py-10 sm:px-10 lg:px-14">
        <div className="w-full max-w-md mx-auto">
          <div className="flex items-center gap-2.5 mb-8 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-agro-700 text-white">
              <Sprout className="h-6 w-6" />
            </div>
            <div>
              <p className="text-lg font-bold text-slate-900 leading-tight">AgroControl ERP</p>
              <p className="text-xs text-slate-500">Gestão Rural Familiar</p>
            </div>
          </div>

          <h2 className="text-2xl font-bold text-slate-900">
            {mode === 'login' && 'Acesse sua propriedade'}
            {mode === 'signup' && 'Criar conta da fazenda'}
            {mode === 'reset' && 'Recuperar senha'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {mode === 'login' && 'Entre com seu e-mail e senha ou explore o modo demonstração.'}
            {mode === 'signup' && 'Cadastre-se para gerenciar sua fazenda com a família.'}
            {mode === 'reset' && 'Enviaremos um link para redefinir sua senha.'}
          </p>

          {!isSupabaseConfigured && (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <p className="font-semibold">Ambiente sem Supabase configurado</p>
              <p className="mt-1 text-amber-800">
                As variáveis <code className="font-mono">VITE_SUPABASE_URL</code> e{' '}
                <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> não foram definidas.
                Clique abaixo para explorar todos os recursos no Modo Demonstração.
              </p>
            </div>
          )}

          {displayError && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{displayError}</span>
            </div>
          )}

          {feedback && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="mt-6">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full border-agro-300 bg-agro-50 text-agro-900 hover:bg-agro-100"
              icon={<Sprout className="h-5 w-5 text-agro-700" />}
              onClick={enterDemoMode}
            >
              Entrar no Modo Demonstração
            </Button>
            <p className="mt-1.5 text-center text-[11px] text-slate-500">
              Carrega o exemplo <strong>Sítio Boa Esperança — Piracicaba/SP</strong> localmente
            </p>
          </div>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-slate-50 px-3 text-slate-400">ou com sua conta</span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <>
                <Input
                  label="Seu nome"
                  name="nome"
                  placeholder="Ex.: Carlos Eduardo"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  required
                />
                <Input
                  label="Nome da fazenda / sítio"
                  name="nome_fazenda"
                  placeholder="Ex.: Sítio Boa Esperança"
                  value={nomeFazenda}
                  onChange={(e) => setNomeFazenda(e.target.value)}
                  required
                />
              </>
            )}

            <Input
              label="E-mail"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="produtor@exemplo.com.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            {mode !== 'reset' && (
              <Input
                label="Senha"
                name="password"
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            )}

            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={submitting}
              disabled={!isSupabaseConfigured}
            >
              {mode === 'login' && 'Entrar'}
              {mode === 'signup' && 'Criar conta'}
              {mode === 'reset' && 'Enviar link de recuperação'}
            </Button>
          </form>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-xs">
            {mode === 'login' && (
              <>
                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="font-medium text-slate-600 hover:text-agro-700"
                >
                  Esqueci minha senha
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="font-semibold text-agro-700 hover:text-agro-800"
                >
                  Criar nova conta
                </button>
              </>
            )}
            {mode !== 'login' && (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="font-semibold text-agro-700 hover:text-agro-800"
              >
                Voltar para o login
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
