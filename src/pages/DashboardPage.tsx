import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Beef,
  CalendarDays,
  ClipboardCheck,
  FileSpreadsheet,
  MapPin,
  PackageCheck,
  Sprout,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useErp } from '../contexts/ErpContext';
import { currentMonthISO, formatCurrencyBRL, formatDateBR, formatNumber, todayLocalISO } from '../lib/format';
import { Badge, Card, CardHeader, EmptyState } from '../components/ui';

export function DashboardPage() {
  const {
    organizacao,
    custosTalhaoSafra,
    custosLoteAnimal,
    financeiroLancamentos,
    insumosCriticos,
    eventosCalendario,
    selectedFazendaId,
    loading,
  } = useErp();

  const mesAtual = currentMonthISO();
  const hoje = todayLocalISO();

  const lancamentosFiltrados = useMemo(
    () =>
      selectedFazendaId === 'all'
        ? financeiroLancamentos
        : financeiroLancamentos.filter(
            (f) => !f.fazenda_id || f.fazenda_id === selectedFazendaId,
          ),
    [financeiroLancamentos, selectedFazendaId],
  );

  const kpis = useMemo(() => {
    const areaTotalPlantada = custosTalhaoSafra.reduce((s, c) => s + c.area_plantada_ha, 0);
    const custoTotalLavoura = custosTalhaoSafra.reduce((s, c) => s + c.custo_total, 0);
    const custoMedioHa = areaTotalPlantada > 0 ? custoTotalLavoura / areaTotalPlantada : 0;

    // Cultura principal de grãos para exibir custo/saca estimado em destaque
    const sacasList = custosTalhaoSafra.filter(
      (c) => c.unidade_producao === 'saca' && (c.producao_realizada > 0 || c.producao_estimada > 0),
    );
    const destaqueSaca = sacasList.sort((a, b) => b.area_plantada_ha - a.area_plantada_ha)[0];

    const custoTotalPecuaria = custosLoteAnimal.reduce((s, l) => s + l.custo_total, 0);
    const totalCabecas = custosLoteAnimal.reduce((s, l) => s + l.quantidade_cabecas, 0);

    const isAtrasado = (status: string, vencimento: string) =>
      status === 'atrasado' || (status === 'pendente' && vencimento < hoje);

    const aPagarMes = lancamentosFiltrados
      .filter(
        (f) =>
          f.tipo === 'pagar' &&
          f.status !== 'cancelado' &&
          f.status !== 'pago' &&
          (f.data_vencimento.startsWith(mesAtual) || isAtrasado(f.status, f.data_vencimento)),
      )
      .reduce((s, f) => s + f.valor, 0);

    const aReceberMes = lancamentosFiltrados
      .filter(
        (f) =>
          f.tipo === 'receber' &&
          f.status !== 'cancelado' &&
          f.status !== 'recebido' &&
          f.data_vencimento.startsWith(mesAtual),
      )
      .reduce((s, f) => s + f.valor, 0);

    return {
      areaTotalPlantada,
      custoTotalLavoura,
      custoMedioHa,
      destaqueSaca,
      custoTotalPecuaria,
      totalCabecas,
      aPagarMes,
      aReceberMes,
    };
  }, [custosTalhaoSafra, custosLoteAnimal, lancamentosFiltrados, mesAtual, hoje]);

  const chartCulturas = useMemo(
    () =>
      custosTalhaoSafra.map((c) => ({
        nome: `${c.cultura_nome}`,
        talhao: c.talhao_nome.split('—')[0].trim(),
        Insumos: c.custo_insumos,
        Máquinas: c.custo_maquinas,
        Financeiro: c.custo_financeiro_direto,
      })),
    [custosTalhaoSafra],
  );

  const chartFluxo = useMemo(() => {
    const porStatus = [
      {
        label: 'A Pagar',
        Previsto: lancamentosFiltrados
          .filter((f) => f.tipo === 'pagar' && f.status !== 'cancelado')
          .reduce((s, f) => s + f.valor, 0),
        Liquidado: lancamentosFiltrados
          .filter((f) => f.tipo === 'pagar' && f.status === 'pago')
          .reduce((s, f) => s + f.valor, 0),
      },
      {
        label: 'A Receber',
        Previsto: lancamentosFiltrados
          .filter((f) => f.tipo === 'receber' && f.status !== 'cancelado')
          .reduce((s, f) => s + f.valor, 0),
        Liquidado: lancamentosFiltrados
          .filter((f) => f.tipo === 'receber' && f.status === 'recebido')
          .reduce((s, f) => s + f.valor, 0),
      },
    ];
    return porStatus;
  }, [lancamentosFiltrados]);

  const proximosEventos = useMemo(
    () => eventosCalendario.filter((e) => e.data >= hoje).slice(0, 6),
    [eventosCalendario, hoje],
  );

  if (loading && custosTalhaoSafra.length === 0) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 animate-pulse">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-xl bg-slate-200/70" />
        ))}
        <div className="h-72 sm:col-span-2 rounded-xl bg-slate-200/70" />
        <div className="h-72 sm:col-span-2 rounded-xl bg-slate-200/70" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Banner de boas-vindas & atalhos rápidos */}
      <div className="rounded-2xl bg-gradient-to-r from-agro-800 via-agro-700 to-emerald-600 p-5 sm:p-6 text-white shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-agro-100">
              Visão Geral da Propriedade
            </p>
            <h2 className="mt-1 text-xl sm:text-2xl font-bold">
              {organizacao?.nome ?? 'AgroControl ERP'}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-agro-100/90">
              {formatNumber(kpis.areaTotalPlantada, 1)} ha em lavoura/pastagem •{' '}
              {kpis.totalCabecas} cabeças acompanhadas
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/apontamentos"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-agro-800 shadow-sm hover:bg-agro-50 transition-colors"
            >
              <ClipboardCheck className="h-4 w-4" />
              Novo Apontamento
            </Link>
            <Link
              to="/cotacoes"
              className="inline-flex items-center gap-2 rounded-xl bg-white/15 border border-white/25 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-white/25 transition-colors"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Cotar Insumos
            </Link>
            <Link
              to="/mapa"
              className="inline-flex items-center gap-2 rounded-xl bg-white/15 border border-white/25 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-white/25 transition-colors"
            >
              <MapPin className="h-4 w-4" />
              Mapa
            </Link>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Card className="border-l-4 border-l-agro-600">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-slate-500">Custo Médio / ha</p>
            <Sprout className="h-4 w-4 text-agro-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatCurrencyBRL(kpis.custoMedioHa)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Total lavoura: {formatCurrencyBRL(kpis.custoTotalLavoura)}
          </p>
        </Card>

        <Card className="border-l-4 border-l-emerald-500">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-slate-500">
              Custo / Saca {kpis.destaqueSaca ? `(${kpis.destaqueSaca.cultura_nome})` : ''}
            </p>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {kpis.destaqueSaca
              ? formatCurrencyBRL(
                  kpis.destaqueSaca.producao_realizada > 0
                    ? kpis.destaqueSaca.custo_por_unidade_realizada
                    : kpis.destaqueSaca.custo_por_unidade_estimada,
                )
              : 'R$ 0,00'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis.destaqueSaca
              ? `Base: ${formatNumber(
                  kpis.destaqueSaca.producao_realizada > 0
                    ? kpis.destaqueSaca.producao_realizada
                    : kpis.destaqueSaca.producao_estimada,
                  0,
                )} sacas (${kpis.destaqueSaca.producao_realizada > 0 ? 'real' : 'est.'})`
              : 'Sem safra em sacas'}
          </p>
        </Card>

        <Card className="border-l-4 border-l-amber-500">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-slate-500">Custo Pecuária</p>
            <Beef className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatCurrencyBRL(kpis.custoTotalPecuaria)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {custosLoteAnimal.length} lote(s) • {kpis.totalCabecas} cab.
          </p>
        </Card>

        <Card className="border-l-4 border-l-red-500">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-slate-500">A Pagar (Mês / Atraso)</p>
            <ArrowDownRight className="h-4 w-4 text-red-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatCurrencyBRL(kpis.aPagarMes)}
          </p>
          <Link to="/financeiro" className="mt-1 inline-block text-xs font-medium text-red-600 hover:underline">
            Ver contas a pagar →
          </Link>
        </Card>

        <Card className="border-l-4 border-l-sky-500">
          <div className="flex items-start justify-between">
            <p className="text-xs font-medium text-slate-500">A Receber no Mês</p>
            <ArrowUpRight className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatCurrencyBRL(kpis.aReceberMes)}
          </p>
          <Link to="/financeiro" className="mt-1 inline-block text-xs font-medium text-sky-600 hover:underline">
            Ver recebimentos →
          </Link>
        </Card>
      </div>

      {/* Gráficos Recharts */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Custo por Cultura / Talhão"
            subtitle="Composição entre insumos aplicados, máquinas e despesas financeiras diretas"
          />
          {chartCulturas.length === 0 ? (
            <EmptyState
              icon={<Sprout className="h-6 w-6" />}
              title="Nenhuma cultura alocada na safra selecionada"
              description="Cadastre talhões e vincule uma cultura à safra para acompanhar o custo por hectare."
            />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartCulturas} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="nome" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#475569' }}
                    tickFormatter={(v) => `R$${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(value: number) => formatCurrencyBRL(value)}
                    contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Insumos" stackId="a" fill="#15803d" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="Máquinas" stackId="a" fill="#0ea5e9" />
                  <Bar dataKey="Financeiro" stackId="a" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Fluxo Financeiro"
            subtitle="Total previsto versus liquidado"
            action={
              <Link to="/financeiro" className="text-xs font-semibold text-agro-700 hover:underline">
                Abrir
              </Link>
            }
          />
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartFluxo} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickFormatter={(v) => `R$${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  formatter={(value: number) => formatCurrencyBRL(value)}
                  contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Previsto" fill="#94a3b8" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Liquidado" fill="#16a34a" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Linha inferior: Lotes Animais, Estoque Crítico e Próximos Eventos */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Estoque crítico */}
        <Card>
          <CardHeader
            title="Estoque Crítico"
            subtitle="Insumos no limite ou abaixo do mínimo"
            action={
              <Badge variant={insumosCriticos.length > 0 ? 'amber' : 'green'}>
                {insumosCriticos.length} item(ns)
              </Badge>
            }
          />
          {insumosCriticos.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800">
              <PackageCheck className="h-5 w-5 shrink-0" />
              <span>Todos os insumos estão acima do estoque mínimo.</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {insumosCriticos.map((ins) => (
                <div
                  key={ins.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{ins.nome}</p>
                    <p className="text-xs text-amber-800">
                      Saldo: <strong>{formatNumber(ins.estoque_atual, 1)}</strong> {ins.unidade} • Mín.:{' '}
                      {formatNumber(ins.estoque_minimo, 1)}
                    </p>
                  </div>
                  <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
                </div>
              ))}
              <Link
                to="/cotacoes"
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-agro-700 hover:underline"
              >
                Gerar cotação de reposição →
              </Link>
            </div>
          )}
        </Card>

        {/* Custos por Lote Animal */}
        <Card>
          <CardHeader
            title="Lotes Animais"
            subtitle="Custo acumulado por cabeça e produção"
            action={
              <Link to="/cadastros" className="text-xs font-semibold text-agro-700 hover:underline">
                Gerenciar
              </Link>
            }
          />
          {custosLoteAnimal.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">Nenhum lote animal cadastrado.</p>
          ) : (
            <div className="space-y-3">
              {custosLoteAnimal.map((lote) => (
                <div key={lote.lote_animal_id} className="rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900 truncate">{lote.lote_nome}</p>
                    <Badge variant="blue">{lote.quantidade_cabecas} cab.</Badge>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-slate-500 block">Custo/cab.</span>
                      <strong className="text-slate-900">{formatCurrencyBRL(lote.custo_por_cabeca)}</strong>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-slate-500 block">Custo/{lote.producao_unidade}</span>
                      <strong className="text-slate-900">
                        {formatCurrencyBRL(lote.custo_por_unidade_producao)}
                      </strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Próximos eventos */}
        <Card>
          <CardHeader
            title="Próximos Eventos"
            subtitle="Vencimentos e operações agendadas"
            action={
              <Link to="/calendario" className="text-xs font-semibold text-agro-700 hover:underline">
                Ver agenda
              </Link>
            }
          />
          {proximosEventos.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm text-slate-600">
              <CalendarDays className="h-5 w-5 shrink-0" />
              <span>Nenhum evento futuro cadastrado.</span>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {proximosEventos.map((ev) => {
                const badgeVariant =
                  ev.tipo === 'pagar'
                    ? 'red'
                    : ev.tipo === 'receber'
                      ? 'green'
                      : ev.tipo === 'defensivo'
                        ? 'amber'
                        : ev.tipo === 'adubo'
                          ? 'blue'
                          : 'purple';
                const labelTipo =
                  ev.tipo === 'pagar'
                    ? 'Pagar'
                    : ev.tipo === 'receber'
                      ? 'Receber'
                      : ev.tipo === 'defensivo'
                        ? 'Defensivo'
                        : ev.tipo === 'adubo'
                          ? 'Adubo'
                          : ev.tipo === 'manejo_animal'
                            ? 'Manejo'
                            : 'Atividade';
                return (
                  <li
                    key={ev.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/60 p-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{ev.titulo}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {formatDateBR(ev.data)} • {ev.subtitulo}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <Badge variant={badgeVariant}>{labelTipo}</Badge>
                      {ev.valor !== undefined && (
                        <span className="text-[11px] font-semibold text-slate-700">
                          {formatCurrencyBRL(ev.valor)}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Tabela resumo de custos por talhão/safra */}
      <Card>
        <CardHeader
          title="Resumo de Custo por Talhão / Safra"
          subtitle="Consolidado de insumos, máquinas, despesas diretas e receita vinculada"
          action={
            <Link to="/financeiro" className="inline-flex items-center gap-1 text-xs font-semibold text-agro-700 hover:underline">
              <Wallet className="h-3.5 w-3.5" />
              Lançamentos
            </Link>
          }
        />
        {custosTalhaoSafra.length === 0 ? (
          <p className="text-sm text-slate-500">Sem registros para os filtros selecionados.</p>
        ) : (
          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[700px] text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-3 font-medium">Talhão / Cultura</th>
                  <th className="py-2.5 px-3 font-medium text-right">Área (ha)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Custo Total</th>
                  <th className="py-2.5 px-3 font-medium text-right">Custo / ha</th>
                  <th className="py-2.5 px-3 font-medium text-right">Custo / Un. (Est.)</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Receita</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {custosTalhaoSafra.map((row) => (
                  <tr key={row.talhao_safra_id} className="hover:bg-slate-50">
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-slate-900">{row.talhao_nome}</p>
                      <p className="text-xs text-slate-500">
                        {row.cultura_nome} • Safra {row.safra_nome}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right text-slate-700">
                      {formatNumber(row.area_plantada_ha, 1)}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-slate-900">
                      {formatCurrencyBRL(row.custo_total)}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-700">
                      {formatCurrencyBRL(row.custo_por_hectare)}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-700">
                      {formatCurrencyBRL(row.custo_por_unidade_estimada)}/{row.unidade_producao}
                    </td>
                    <td className="py-3 pl-3 text-right font-semibold text-emerald-700">
                      {formatCurrencyBRL(row.receita_total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
