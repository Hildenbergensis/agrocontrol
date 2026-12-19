import { useMemo } from 'react';
import { Beef, Download, Sprout } from 'lucide-react';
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
import type { CustoLoteAnimal, CustoTalhaoSafra } from '../../types/erp';
import { formatCurrencyBRL, formatNumber, todayLocalISO } from '../../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState } from '../ui';
import { downloadCsvFile, ESPECIE_ANIMAL_LABELS } from './financeiroUtils';

export interface ResumoCustosTabProps {
  custosTalhaoSafra: CustoTalhaoSafra[];
  custosLoteAnimal: CustoLoteAnimal[];
}

export function ResumoCustosTab({ custosTalhaoSafra, custosLoteAnimal }: ResumoCustosTabProps) {
  const chartData = useMemo(() => {
    const lavouras = custosTalhaoSafra.map((c) => ({
      nome: `${c.cultura_nome} (${c.talhao_nome.split('—')[0].trim()})`,
      tipo: 'Lavoura',
      Custo: c.custo_total,
      Receita: c.receita_total,
    }));
    const lotes = custosLoteAnimal.map((l) => ({
      nome: l.lote_nome.length > 22 ? `${l.lote_nome.slice(0, 20)}…` : l.lote_nome,
      tipo: 'Pecuária',
      Custo: l.custo_total,
      Receita: l.receita_total,
    }));
    return [...lavouras, ...lotes];
  }, [custosTalhaoSafra, custosLoteAnimal]);

  const totalsLavoura = useMemo(() => {
    const area = custosTalhaoSafra.reduce((s, r) => s + r.area_plantada_ha, 0);
    const insumos = custosTalhaoSafra.reduce((s, r) => s + r.custo_insumos, 0);
    const maquinas = custosTalhaoSafra.reduce((s, r) => s + r.custo_maquinas, 0);
    const fin = custosTalhaoSafra.reduce((s, r) => s + r.custo_financeiro_direto, 0);
    const total = custosTalhaoSafra.reduce((s, r) => s + r.custo_total, 0);
    const receita = custosTalhaoSafra.reduce((s, r) => s + r.receita_total, 0);
    return {
      area,
      insumos,
      maquinas,
      fin,
      total,
      receita,
      margem: receita - total,
      custoHa: area > 0 ? total / area : 0,
    };
  }, [custosTalhaoSafra]);

  const totalsPecuaria = useMemo(() => {
    const cabecas = custosLoteAnimal.reduce((s, r) => s + r.quantidade_cabecas, 0);
    const insumos = custosLoteAnimal.reduce((s, r) => s + r.custo_insumos_manejo, 0);
    const fin = custosLoteAnimal.reduce((s, r) => s + r.custo_financeiro_direto, 0);
    const total = custosLoteAnimal.reduce((s, r) => s + r.custo_total, 0);
    const receita = custosLoteAnimal.reduce((s, r) => s + r.receita_total, 0);
    return {
      cabecas,
      insumos,
      fin,
      total,
      receita,
      margem: receita - total,
    };
  }, [custosLoteAnimal]);

  const handleExportCsv = () => {
    const headers = [
      'Tipo',
      'Identificação',
      'Cultura / Espécie',
      'Safra / Fazenda',
      'Área (ha) / Cabeças',
      'Custo Insumos / Manejo (R$)',
      'Custo Máquinas (R$)',
      'Custo Fin. Direto (R$)',
      'Custo Total (R$)',
      'R$/ha ou R$/cab.',
      'R$/Un. Estimada',
      'R$/Un. Realizada/Prod.',
      'Unidade',
      'Receita (R$)',
      'Margem Bruta (R$)',
    ];

    const rowsLavoura = custosTalhaoSafra.map((r) => [
      'Lavoura',
      r.talhao_nome,
      r.cultura_nome,
      r.safra_nome,
      formatNumber(r.area_plantada_ha, 2),
      formatNumber(r.custo_insumos, 2),
      formatNumber(r.custo_maquinas, 2),
      formatNumber(r.custo_financeiro_direto, 2),
      formatNumber(r.custo_total, 2),
      formatNumber(r.custo_por_hectare, 2),
      formatNumber(r.custo_por_unidade_estimada, 2),
      r.producao_realizada > 0 ? formatNumber(r.custo_por_unidade_realizada, 2) : '',
      r.unidade_producao,
      formatNumber(r.receita_total, 2),
      formatNumber(r.margem_bruta, 2),
    ]);

    const rowsPecuaria = custosLoteAnimal.map((l) => [
      'Pecuária',
      l.lote_nome,
      ESPECIE_ANIMAL_LABELS[l.especie] ?? l.especie,
      l.fazenda_nome,
      String(l.quantidade_cabecas),
      formatNumber(l.custo_insumos_manejo, 2),
      '0,00',
      formatNumber(l.custo_financeiro_direto, 2),
      formatNumber(l.custo_total, 2),
      formatNumber(l.custo_por_cabeca, 2),
      '',
      l.producao_acumulada > 0 ? formatNumber(l.custo_por_unidade_producao, 2) : '',
      l.producao_unidade,
      formatNumber(l.receita_total, 2),
      formatNumber(l.margem_bruta, 2),
    ]);

    downloadCsvFile(`agrocontrol-custos-${todayLocalISO()}.csv`, headers, [
      ...rowsLavoura,
      ...rowsPecuaria,
    ]);
  };

  return (
    <div className="space-y-5">
      {/* Gráfico comparativo Custo Total vs Receita */}
      <Card>
        <CardHeader
          title="Custo Total vs Receita por Cultura e Lote Animal"
          subtitle="Consolidado de insumos aplicados, máquinas, despesas diretas e NFs emitidas"
          action={
            <Button
              variant="outline"
              size="sm"
              icon={<Download className="h-4 w-4" />}
              onClick={handleExportCsv}
              disabled={custosTalhaoSafra.length === 0 && custosLoteAnimal.length === 0}
            >
              Exportar CSV
            </Button>
          }
        />
        {chartData.length === 0 ? (
          <EmptyState
            icon={<Sprout className="h-6 w-6" />}
            title="Nenhum centro produtivo encontrado"
            description="Ajuste os filtros de fazenda/safra ou cadastre talhões e lotes animais."
          />
        ) : (
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="nome"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  interval={0}
                  angle={-12}
                  textAnchor="end"
                  height={56}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickFormatter={(v) => `R$${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  formatter={(value: number) => formatCurrencyBRL(value)}
                  contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Custo" name="Custo Total" fill="#ef4444" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Receita" name="Receita (NFs)" fill="#16a34a" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* Tabela analítica: Lavoura (Custo/ha e Custo/Saca ou Ton) */}
      <Card>
        <CardHeader
          title="Custo por Hectare e por Saca / Tonelada"
          subtitle="Apuração analítica por talhão e cultura na safra selecionada"
          action={
            <Badge variant="green" dot>
              {custosTalhaoSafra.length} talhão(ões)
            </Badge>
          }
        />
        {custosTalhaoSafra.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">
            Nenhum vínculo Talhão/Safra para os filtros selecionados.
          </p>
        ) : (
          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[1040px] text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-3 font-medium">Talhão</th>
                  <th className="py-2.5 px-2 font-medium">Cultura / Safra</th>
                  <th className="py-2.5 px-2 font-medium text-right">Área (ha)</th>
                  <th className="py-2.5 px-2 font-medium text-right">Insumos</th>
                  <th className="py-2.5 px-2 font-medium text-right">Máquinas</th>
                  <th className="py-2.5 px-2 font-medium text-right">Fin. Direto</th>
                  <th className="py-2.5 px-2 font-medium text-right">Custo Total</th>
                  <th className="py-2.5 px-2 font-medium text-right">R$/ha</th>
                  <th className="py-2.5 px-2 font-medium text-right">R$/un. est.</th>
                  <th className="py-2.5 px-2 font-medium text-right">R$/un. real.</th>
                  <th className="py-2.5 px-2 font-medium text-right">Receita</th>
                  <th className="py-2.5 pl-2 font-medium text-right">Margem Bruta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {custosTalhaoSafra.map((row) => (
                  <tr key={row.talhao_safra_id} className="hover:bg-slate-50">
                    <td className="py-3 pr-3 font-semibold text-slate-900">{row.talhao_nome}</td>
                    <td className="py-3 px-2">
                      <p className="font-medium text-slate-800">{row.cultura_nome}</p>
                      <p className="text-[11px] text-slate-500">{row.safra_nome}</p>
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-700">
                      {formatNumber(row.area_plantada_ha, 1)}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-700">
                      {formatCurrencyBRL(row.custo_insumos)}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-700">
                      {formatCurrencyBRL(row.custo_maquinas)}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-700">
                      {formatCurrencyBRL(row.custo_financeiro_direto)}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums font-semibold text-slate-900">
                      {formatCurrencyBRL(row.custo_total)}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums font-medium text-agro-800">
                      {formatCurrencyBRL(row.custo_por_hectare)}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-700">
                      {row.producao_estimada > 0 ? (
                        <span>
                          {formatCurrencyBRL(row.custo_por_unidade_estimada)}
                          <span className="text-[11px] text-slate-400">/{row.unidade_producao}</span>
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-700">
                      {row.producao_realizada > 0 ? (
                        <span className="font-medium text-slate-900">
                          {formatCurrencyBRL(row.custo_por_unidade_realizada)}
                          <span className="text-[11px] text-slate-400">/{row.unidade_producao}</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">Não colhido</span>
                      )}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums font-semibold text-emerald-700">
                      {formatCurrencyBRL(row.receita_total)}
                    </td>
                    <td
                      className={`py-3 pl-2 text-right tabular-nums font-bold ${
                        row.margem_bruta >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {formatCurrencyBRL(row.margem_bruta)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                  <td className="py-2.5 pr-3" colSpan={2}>
                    Total Lavouras
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {formatNumber(totalsLavoura.area, 1)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {formatCurrencyBRL(totalsLavoura.insumos)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {formatCurrencyBRL(totalsLavoura.maquinas)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {formatCurrencyBRL(totalsLavoura.fin)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {formatCurrencyBRL(totalsLavoura.total)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-agro-800">
                    {formatCurrencyBRL(totalsLavoura.custoHa)}
                  </td>
                  <td className="py-2.5 px-2 text-right text-slate-400">—</td>
                  <td className="py-2.5 px-2 text-right text-slate-400">—</td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-emerald-700">
                    {formatCurrencyBRL(totalsLavoura.receita)}
                  </td>
                  <td
                    className={`py-2.5 pl-2 text-right tabular-nums ${
                      totalsLavoura.margem >= 0 ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {formatCurrencyBRL(totalsLavoura.margem)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {/* Tabela analítica: Pecuária (Lote Animal) */}
      <Card>
        <CardHeader
          title="Custo por Lote Animal"
          subtitle="Custos acumulados de insumos, manejo sanitário, despesas diretas e receita vinculada"
          action={
            <Badge variant="blue" dot>
              <Beef className="h-3 w-3" /> {custosLoteAnimal.length} lote(s)
            </Badge>
          }
        />
        {custosLoteAnimal.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">Nenhum lote animal cadastrado para os filtros selecionados.</p>
        ) : (
          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[880px] text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-3 font-medium">Lote</th>
                  <th className="py-2.5 px-2 font-medium">Espécie</th>
                  <th className="py-2.5 px-2 font-medium text-right">Cabeças</th>
                  <th className="py-2.5 px-2 font-medium text-right">Insumos / Manejo</th>
                  <th className="py-2.5 px-2 font-medium text-right">Fin. Direto</th>
                  <th className="py-2.5 px-2 font-medium text-right">Custo Total</th>
                  <th className="py-2.5 px-2 font-medium text-right">R$/cabeça</th>
                  <th className="py-2.5 px-2 font-medium text-right">R$/un. prod.</th>
                  <th className="py-2.5 px-2 font-medium text-right">Receita</th>
                  <th className="py-2.5 pl-2 font-medium text-right">Margem Bruta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {custosLoteAnimal.map((lote) => (
                  <tr key={lote.lote_animal_id} className="hover:bg-slate-50">
                    <td className="py-3 pr-3 font-semibold text-slate-900">{lote.lote_nome}</td>
                    <td className="py-3 px-2 text-slate-700">
                      {ESPECIE_ANIMAL_LABELS[lote.especie] ?? lote.especie}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-700">
                      {lote.quantidade_cabecas}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-700">
                      {formatCurrencyBRL(lote.custo_insumos_manejo)}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-700">
                      {formatCurrencyBRL(lote.custo_financeiro_direto)}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums font-semibold text-slate-900">
                      {formatCurrencyBRL(lote.custo_total)}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums font-medium text-sky-800">
                      {formatCurrencyBRL(lote.custo_por_cabeca)}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-700">
                      {lote.producao_acumulada > 0 ? (
                        <span>
                          {formatCurrencyBRL(lote.custo_por_unidade_producao)}
                          <span className="text-[11px] text-slate-400">/{lote.producao_unidade}</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums font-semibold text-emerald-700">
                      {formatCurrencyBRL(lote.receita_total)}
                    </td>
                    <td
                      className={`py-3 pl-2 text-right tabular-nums font-bold ${
                        lote.margem_bruta >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {formatCurrencyBRL(lote.margem_bruta)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                  <td className="py-2.5 pr-3" colSpan={2}>
                    Total Pecuária
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{totalsPecuaria.cabecas}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {formatCurrencyBRL(totalsPecuaria.insumos)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {formatCurrencyBRL(totalsPecuaria.fin)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {formatCurrencyBRL(totalsPecuaria.total)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-sky-800">
                    {totalsPecuaria.cabecas > 0
                      ? formatCurrencyBRL(totalsPecuaria.total / totalsPecuaria.cabecas)
                      : '—'}
                  </td>
                  <td className="py-2.5 px-2 text-right text-slate-400">—</td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-emerald-700">
                    {formatCurrencyBRL(totalsPecuaria.receita)}
                  </td>
                  <td
                    className={`py-2.5 pl-2 text-right tabular-nums ${
                      totalsPecuaria.margem >= 0 ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {formatCurrencyBRL(totalsPecuaria.margem)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
