import { Link } from 'react-router-dom';
import {
  Beef,
  ClipboardCheck,
  DollarSign,
  Droplets,
  ExternalLink,
  Layers,
  MapPin,
  PencilRuler,
  Sprout,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  Atividade,
  AtividadeInsumo,
  CustoLoteAnimal,
  CustoTalhaoSafra,
  Fazenda,
  Insumo,
  LoteAnimal,
  Talhao,
  TalhaoSafra,
  TipoAtividade,
  TipoUsoTalhao,
} from '../../types/erp';
import { formatCurrencyBRL, formatDateBR, formatNumber } from '../../lib/format';
import { Badge, Button } from '../ui';

const USO_LABELS: Record<TipoUsoTalhao, string> = {
  lavoura: 'Lavoura',
  pastagem: 'Pastagem',
  silvicultura: 'Silvicultura',
  hortifruti: 'Hortifruti',
  reserva: 'Reserva Legal',
  benfeitoria: 'Benfeitoria',
};

const ATIVIDADE_LABELS: Record<TipoAtividade, string> = {
  pulverizacao_defensivo: 'Defensivo',
  adubacao: 'Adubação',
  plantio: 'Plantio',
  colheita: 'Colheita',
  preparo_solo: 'Preparo de Solo',
  irrigacao: 'Irrigação',
  manejo_animal: 'Manejo Animal',
  vacinacao: 'Vacinação',
  ordenha: 'Ordenha',
  manutencao_maquina: 'Manutenção',
  outros: 'Outros',
};

const UNIDADE_SHORT: Record<string, string> = {
  saca: 'sc',
  ton: 'ton',
  kg: 'kg',
  caixa: 'cx',
  litro: 'L',
  arroba: '@',
};

export interface TalhaoDrawerProps {
  talhao: Talhao | null;
  fazenda?: Fazenda;
  talhaoSafraAtiva?: TalhaoSafra;
  custoSafra?: CustoTalhaoSafra;
  loteVinculado?: LoteAnimal;
  custoLote?: CustoLoteAnimal;
  atividadesRecentes: Atividade[];
  atividadeInsumos: AtividadeInsumo[];
  insumos: Insumo[];
  onClose: () => void;
  onStartDraw: (talhao: Talhao) => void;
}

export function TalhaoDrawer({
  talhao,
  fazenda,
  talhaoSafraAtiva,
  custoSafra,
  loteVinculado,
  custoLote,
  atividadesRecentes,
  atividadeInsumos,
  insumos,
  onClose,
  onStartDraw,
}: TalhaoDrawerProps) {
  if (!talhao) return null;

  const insumoMap = new Map(insumos.map((i) => [i.id, i]));

  const areaBase = custoSafra?.area_plantada_ha || talhao.area_ha;
  const custoTotal = custoSafra ? custoSafra.custo_total : custoLote?.custo_total ?? 0;
  const custoHa = custoSafra
    ? custoSafra.custo_por_hectare
    : areaBase > 0
      ? custoTotal / areaBase
      : 0;

  const unidadeProd = custoSafra?.unidade_producao ?? talhaoSafraAtiva?.unidade_producao ?? 'saca';
  const unidadeLabel = UNIDADE_SHORT[unidadeProd] ?? unidadeProd;
  const usaRealizada = (custoSafra?.producao_realizada ?? 0) > 0;
  const custoPorUnidade = custoSafra
    ? usaRealizada
      ? custoSafra.custo_por_unidade_realizada
      : custoSafra.custo_por_unidade_estimada
    : 0;

  const apontamentoParams = new URLSearchParams();
  apontamentoParams.set('fazendaId', talhao.fazenda_id);
  apontamentoParams.set('talhaoId', talhao.id);
  if (talhaoSafraAtiva) {
    apontamentoParams.set('talhaoSafraId', talhaoSafraAtiva.id);
  }
  if (loteVinculado) {
    apontamentoParams.set('loteAnimalId', loteVinculado.id);
  }
  const apontamentosUrl = `/apontamentos?${apontamentoParams.toString()}`;

  return (
    <>
      {/* Backdrop leve apenas em telas menores */}
      <div
        className="fixed inset-0 z-[500] bg-slate-900/35 backdrop-blur-[1px] lg:hidden"
        onClick={onClose}
      />

      <aside
        aria-label={`Detalhes do talhão ${talhao.nome}`}
        className="fixed inset-x-0 bottom-0 z-[510] max-h-[82vh] rounded-t-2xl border-t border-slate-200 bg-white shadow-2xl flex flex-col lg:static lg:inset-auto lg:max-h-none lg:h-full lg:w-[340px] lg:shrink-0 lg:rounded-2xl lg:border lg:shadow-sm overflow-hidden"
      >
        {/* Alça visual mobile */}
        <div className="flex justify-center pt-2 lg:hidden">
          <span className="h-1 w-10 rounded-full bg-slate-300" />
        </div>

        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate-300"
                style={{ backgroundColor: talhao.cor_mapa || '#16a34a' }}
              />
              <h3 className="text-sm font-bold text-slate-900 truncate">{talhao.nome}</h3>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
              <Badge variant="slate">{USO_LABELS[talhao.tipo_uso] ?? talhao.tipo_uso}</Badge>
              {talhao.codigo && (
                <span className="font-mono text-[11px] text-slate-500">{talhao.codigo}</span>
              )}
              {fazenda && <span className="truncate">• {fazenda.nome}</span>}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel do talhão"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Conteúdo rolável */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {/* Cultura / Safra ou Lote Animal */}
          {custoSafra && (
            <div className="rounded-xl border border-agro-200 bg-agro-50/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Sprout className="h-4 w-4 text-agro-700 shrink-0" />
                  <p className="text-xs font-bold text-agro-900 truncate">
                    {custoSafra.cultura_nome}
                  </p>
                </div>
                <Badge variant="green">Safra {custoSafra.safra_nome}</Badge>
              </div>
              <p className="mt-1 text-[11px] text-agro-800/90">
                Área plantada: {formatNumber(custoSafra.area_plantada_ha, 2)} ha
                {talhaoSafraAtiva?.data_plantio
                  ? ` • Plantio: ${formatDateBR(talhaoSafraAtiva.data_plantio)}`
                  : ''}
              </p>
            </div>
          )}

          {loteVinculado && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Beef className="h-4 w-4 text-sky-700 shrink-0" />
                  <p className="text-xs font-bold text-sky-900 truncate">{loteVinculado.nome}</p>
                </div>
                <Badge variant="blue">{loteVinculado.quantidade_cabecas} cab.</Badge>
              </div>
              {custoLote && (
                <p className="mt-1 text-[11px] text-sky-800">
                  Custo/cabeça: <strong>{formatCurrencyBRL(custoLote.custo_por_cabeca)}</strong>
                  {custoLote.custo_por_unidade_producao > 0 && (
                    <>
                      {' '}• {formatCurrencyBRL(custoLote.custo_por_unidade_producao)}/
                      {loteVinculado.producao_unidade}
                    </>
                  )}
                </p>
              )}
            </div>
          )}

          {!custoSafra && !loteVinculado && (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              Nenhuma safra ativa ou lote animal vinculado a este talhão no filtro atual.
            </div>
          )}

          {/* KPIs */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                <Layers className="h-3 w-3" /> Área
              </p>
              <p className="mt-1 text-base font-bold text-slate-900">
                {formatNumber(talhao.area_ha, 2)} <span className="text-xs font-medium">ha</span>
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                <DollarSign className="h-3 w-3" /> Custo Total
              </p>
              <p className="mt-1 text-base font-bold text-slate-900 truncate">
                {formatCurrencyBRL(custoTotal)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <p className="text-[11px] font-medium text-slate-500">Custo / ha</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {formatCurrencyBRL(custoHa)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <p className="text-[11px] font-medium text-slate-500">
                Custo / {unidadeLabel} {custoSafra && !usaRealizada ? '(est.)' : ''}
              </p>
              <p className="mt-1 text-sm font-bold text-agro-800">
                {custoPorUnidade > 0 ? formatCurrencyBRL(custoPorUnidade) : '—'}
              </p>
            </div>
          </div>

          {/* Composição de custos quando houver safra */}
          {custoSafra && custoSafra.custo_total > 0 && (
            <div className="rounded-xl border border-slate-200 p-3 space-y-1.5 text-xs">
              <p className="font-semibold text-slate-800 flex items-center gap-1.5">
                <TrendingUp className="h-3.5 w-3.5 text-slate-500" />
                Composição do custo
              </p>
              <div className="flex justify-between text-slate-600">
                <span>Insumos (defensivos/adubos/sem.)</span>
                <span className="font-medium text-slate-900">
                  {formatCurrencyBRL(custoSafra.custo_insumos)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Horas de máquina</span>
                <span className="font-medium text-slate-900">
                  {formatCurrencyBRL(custoSafra.custo_maquinas)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Financeiro direto</span>
                <span className="font-medium text-slate-900">
                  {formatCurrencyBRL(custoSafra.custo_financeiro_direto)}
                </span>
              </div>
              {custoSafra.receita_total > 0 && (
                <div className="flex justify-between border-t border-slate-100 pt-1.5 text-emerald-700 font-semibold">
                  <span>Margem bruta</span>
                  <span>{formatCurrencyBRL(custoSafra.margem_bruta)}</span>
                </div>
              )}
            </div>
          )}

          {/* Status do perímetro */}
          {!talhao.poligono_geojson && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 flex items-start gap-2">
              <MapPin className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Este talhão ainda não possui polígono desenhado. Use o botão abaixo para delimitar
                sobre a imagem de satélite.
              </span>
            </div>
          )}

          {/* Histórico recente de aplicações/atividades */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5 mb-2">
              <Droplets className="h-3.5 w-3.5" />
              Histórico recente ({atividadesRecentes.length})
            </h4>

            {atividadesRecentes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500 text-center">
                Nenhuma aplicação ou manejo registrado para este talhão ainda.
              </p>
            ) : (
              <ul className="space-y-2">
                {atividadesRecentes.slice(0, 6).map((atv) => {
                  const itens = atividadeInsumos.filter((ai) => ai.atividade_id === atv.id);
                  const custoInsumosAtv = itens.reduce((sum, i) => sum + Number(i.custo_total || 0), 0);
                  const badgeVariant =
                    atv.tipo === 'pulverizacao_defensivo'
                      ? 'red'
                      : atv.tipo === 'adubacao'
                        ? 'amber'
                        : atv.tipo === 'manejo_animal' || atv.tipo === 'vacinacao'
                          ? 'blue'
                          : 'green';

                  return (
                    <li
                      key={atv.id}
                      className="rounded-xl border border-slate-200 bg-white p-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-slate-900 leading-tight">{atv.titulo}</p>
                        <span className="text-[11px] text-slate-500 shrink-0">
                          {formatDateBR(atv.data_atividade)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <Badge variant={badgeVariant}>
                          {ATIVIDADE_LABELS[atv.tipo] ?? atv.tipo}
                        </Badge>
                        {custoInsumosAtv + atv.custo_maquina_estimado > 0 && (
                          <span className="font-semibold text-slate-700">
                            {formatCurrencyBRL(custoInsumosAtv + atv.custo_maquina_estimado)}
                          </span>
                        )}
                      </div>
                      {itens.length > 0 && (
                        <div className="mt-1.5 space-y-0.5 border-t border-slate-100 pt-1.5 text-[11px] text-slate-600">
                          {itens.slice(0, 3).map((item) => {
                            const ins = insumoMap.get(item.insumo_id);
                            return (
                              <div key={item.id} className="flex justify-between gap-2">
                                <span className="truncate">{ins?.nome ?? 'Insumo'}</span>
                                <span className="shrink-0 font-medium">
                                  {formatNumber(item.quantidade, 2)} {item.unidade}
                                </span>
                              </div>
                            );
                          })}
                          {itens.length > 3 && (
                            <p className="text-[10px] text-slate-400">
                              +{itens.length - 3} outro(s) insumo(s)
                            </p>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Rodapé de ações */}
        <div className="border-t border-slate-100 bg-slate-50 px-4 py-3 space-y-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Link to={apontamentosUrl} className="block w-full">
            <Button
              variant="primary"
              size="md"
              className="w-full"
              icon={<ClipboardCheck className="h-4 w-4" />}
            >
              Registrar Apontamento
              <ExternalLink className="h-3.5 w-3.5 ml-auto opacity-80" />
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            icon={<PencilRuler className="h-3.5 w-3.5" />}
            onClick={() => onStartDraw(talhao)}
          >
            {talhao.poligono_geojson ? 'Redesenhar Polígono' : 'Desenhar Polígono no Mapa'}
          </Button>
        </div>
      </aside>
    </>
  );
}
