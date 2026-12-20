import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Layers,
  MapPin,
  PencilRuler,
  Plus,
  Satellite,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { CarSpResult, Fazenda, FazendaCar, Talhao } from '../../types/erp';
import { isValidCarCodeSp } from '../../lib/calculations';
import { formatNumber } from '../../lib/format';
import { Badge, Button, Input, Select } from '../ui';
import type { BaseMapType, WmsLayerFlags } from './LeafletMapCanvas';
import type { ParseGeoResult } from './geoUtils';

type PanelTab = 'camadas' | 'car' | 'importar';

export interface MapaControlsPanelProps {
  fazendas: Fazenda[];
  fazendaCars: FazendaCar[];
  activeFazendaId: string;
  onSelectFazenda: (id: string) => void;
  talhoes: Talhao[];
  selectedTalhaoId: string | null;
  onSelectTalhao: (talhao: Talhao) => void;
  onCreateTalhao: () => void;
  onStartDraw: (talhao: Talhao) => void;
  isDrawing: boolean;
  baseMap: BaseMapType;
  onChangeBaseMap: (base: BaseMapType) => void;
  showLabels: boolean;
  onToggleLabels: (val: boolean) => void;
  wmsLayers: WmsLayerFlags;
  onToggleWms: (key: keyof WmsLayerFlags, val: boolean) => void;
  carQuery: string;
  onChangeCarQuery: (val: string) => void;
  carApelido: string;
  onChangeCarApelido: (val: string) => void;
  carLoading: boolean;
  carError: string | null;
  carResult: CarSpResult | null;
  onSearchCar: () => void;
  onSaveCarToFazenda: () => void;
  onClearCarResult: () => void;
  onFocusFazendaCar: (car: FazendaCar) => void;
  onDeleteFazendaCar: (car: FazendaCar) => void;
  deletingCarId: string | null;
  savingCar: boolean;
  importedGeo: ParseGeoResult | null;
  importError: string | null;
  importLoading: boolean;
  onPickGeoFile: (file: File) => void;
  onClearImport: () => void;
  onApplyImportToFazenda: () => void;
  onApplyImportToTalhao: (talhaoId: string) => void;
  savingImport: boolean;
  onCloseMobile?: () => void;
}

export function MapaControlsPanel({
  fazendas,
  fazendaCars,
  activeFazendaId,
  onSelectFazenda,
  talhoes,
  selectedTalhaoId,
  onSelectTalhao,
  onCreateTalhao,
  onStartDraw,
  isDrawing,
  baseMap,
  onChangeBaseMap,
  showLabels,
  onToggleLabels,
  wmsLayers,
  onToggleWms,
  carQuery,
  onChangeCarQuery,
  carApelido,
  onChangeCarApelido,
  carLoading,
  carError,
  carResult,
  onSearchCar,
  onSaveCarToFazenda,
  onClearCarResult,
  onFocusFazendaCar,
  onDeleteFazendaCar,
  deletingCarId,
  savingCar,
  importedGeo,
  importError,
  importLoading,
  onPickGeoFile,
  onClearImport,
  onApplyImportToFazenda,
  onApplyImportToTalhao,
  savingImport,
  onCloseMobile,
}: MapaControlsPanelProps) {
  const [tab, setTab] = useState<PanelTab>('camadas');
  const [importTargetTalhaoId, setImportTargetTalhaoId] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const carTrimmed = carQuery.trim().toUpperCase();
  const carLooksInvalid = carTrimmed.length > 0 && !isValidCarCodeSp(carTrimmed);

  const activeFazenda = fazendas.find((f) => f.id === activeFazendaId);

  const tabs: Array<{ id: PanelTab; label: string; icon: typeof Layers }> = [
    { id: 'camadas', label: 'Camadas', icon: Layers },
    { id: 'car', label: 'CAR-SP', icon: Search },
    { id: 'importar', label: 'KML/JSON', icon: FileUp },
  ];

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      {/* Cabeçalho mobile */}
      <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5 lg:hidden">
        <span className="text-sm font-bold text-slate-900">Controles do Mapa</span>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Fechar controles"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Seletor da fazenda ativa para ações de mapa/CAR */}
      {fazendas.length > 0 && (
        <div className="border-b border-slate-100 px-3.5 py-2.5 bg-slate-50/70">
          <Select
            label="Propriedade ativa"
            value={activeFazendaId}
            onChange={(e) => onSelectFazenda(e.target.value)}
            options={fazendas.map((f) => ({
              value: f.id,
              label: f.nome,
            }))}
          />
        </div>
      )}

      {/* Abas */}
      <div className="grid grid-cols-3 border-b border-slate-200 bg-white px-2 pt-2 gap-1">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex items-center justify-center gap-1.5 rounded-t-lg px-2 py-2 text-xs font-semibold transition-colors border-b-2 ${
                active
                  ? 'border-agro-700 text-agro-800 bg-agro-50/60'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Conteúdo rolável */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-4">
        {tab === 'camadas' && (
          <>
            {/* Mapa Base */}
            <section className="space-y-2">
              <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                <Satellite className="h-3.5 w-3.5" /> Mapa Base
              </h4>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onChangeBaseMap('satellite')}
                  className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                    baseMap === 'satellite'
                      ? 'border-agro-600 bg-agro-50 text-agro-900 ring-1 ring-agro-600/30'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Satélite Esri
                </button>
                <button
                  type="button"
                  onClick={() => onChangeBaseMap('osm')}
                  className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                    baseMap === 'osm'
                      ? 'border-agro-600 bg-agro-50 text-agro-900 ring-1 ring-agro-600/30'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  OpenStreetMap
                </button>
              </div>
              {baseMap === 'satellite' && (
                <label className="flex items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showLabels}
                    onChange={(e) => onToggleLabels(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-agro-700 focus:ring-agro-600"
                  />
                  <span>Exibir nomes de cidades e rodovias</span>
                </label>
              )}
            </section>

            {/* Camadas WMS CAR-SP */}
            <section className="space-y-2 border-t border-slate-100 pt-3">
              <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Camadas WMS CAR-SP
              </h4>
              <div className="space-y-1.5">
                <label className="flex items-start gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-xs cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={wmsLayers.sicarImoveis}
                    onChange={(e) => onToggleWms('sicarImoveis', e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-agro-700 focus:ring-agro-600"
                  />
                  <span>
                    <strong className="text-slate-800 block">SICAR Nacional SP</strong>
                    <span className="text-[11px] text-slate-500">sicar:sicar_imoveis_sp</span>
                  </span>
                </label>

                <label className="flex items-start gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-xs cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={wmsLayers.datageoImoveis}
                    onChange={(e) => onToggleWms('datageoImoveis', e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-agro-700 focus:ring-agro-600"
                  />
                  <span>
                    <strong className="text-slate-800 block">DataGEO SP — Imóveis</strong>
                    <span className="text-[11px] text-slate-500">vwm_car_propriedade_pol</span>
                  </span>
                </label>

                <label className="flex items-start gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-xs cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={wmsLayers.datageoReservaLegal}
                    onChange={(e) => onToggleWms('datageoReservaLegal', e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-agro-700 focus:ring-agro-600"
                  />
                  <span>
                    <strong className="text-slate-800 block">DataGEO SP — Reserva Legal</strong>
                    <span className="text-[11px] text-slate-500">vwm_car_reserva_legal_pol</span>
                  </span>
                </label>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">
                Camadas públicas externas do SICAR e DataGEO/SP podem oscilar ou demorar ao carregar.
              </p>
            </section>

            {/* Lista de Talhões */}
            <section className="space-y-2 border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Talhões ({talhoes.length})
                </h4>
                <button
                  type="button"
                  onClick={onCreateTalhao}
                  disabled={!activeFazendaId || isDrawing}
                  className="inline-flex items-center gap-1 rounded-lg bg-agro-50 border border-agro-200 px-2 py-1 text-[11px] font-semibold text-agro-800 hover:bg-agro-100 disabled:opacity-40 transition-colors"
                >
                  <Plus className="h-3 w-3" />
                  Novo talhão
                </button>
              </div>

              {talhoes.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 p-3 text-xs text-slate-500 text-center space-y-2">
                  <p>Nenhum talhão cadastrado para esta propriedade.</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    icon={<Plus className="h-3.5 w-3.5" />}
                    onClick={onCreateTalhao}
                    disabled={!activeFazendaId || isDrawing}
                  >
                    Criar primeiro talhão
                  </Button>
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {talhoes.map((t) => {
                    const isSelected = t.id === selectedTalhaoId;
                    return (
                      <li
                        key={t.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs transition ${
                          isSelected
                            ? 'border-agro-500 bg-agro-50'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectTalhao(t)}
                          className="flex flex-1 items-center gap-2 text-left min-w-0"
                        >
                          <span
                            className="h-3 w-3 shrink-0 rounded-full border border-slate-300"
                            style={{ backgroundColor: t.cor_mapa || '#16a34a' }}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold text-slate-900 truncate">
                              {t.nome}
                            </span>
                            <span className="block text-[11px] text-slate-500">
                              {formatNumber(t.area_ha, 2)} ha
                              {!t.poligono_geojson && ' • sem polígono'}
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartDraw(t)}
                          disabled={isDrawing}
                          title={`Desenhar perímetro de ${t.nome}`}
                          aria-label={`Desenhar perímetro de ${t.nome}`}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-agro-100 hover:text-agro-800 disabled:opacity-40 shrink-0"
                        >
                          <PencilRuler className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}

        {tab === 'car' && (
          <section className="space-y-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900">Consulta por Código CAR-SP</h4>
              <p className="mt-0.5 text-[11px] text-slate-500 leading-relaxed">
                Consulte o perímetro oficial na base SICAR-SP e vincule à fazenda selecionada.
              </p>
            </div>

            {fazendaCars.length > 0 ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-600">
                    CARs vinculados ({fazendaCars.length})
                  </span>
                  {fazendaCars.reduce((acc, c) => acc + Number(c.area_ha || 0), 0) > 0 && (
                    <span className="text-slate-500">
                      Total:{' '}
                      <strong className="text-slate-700">
                        {formatNumber(
                          fazendaCars.reduce((acc, c) => acc + Number(c.area_ha || 0), 0),
                          2,
                        )}{' '}
                        ha
                      </strong>
                    </span>
                  )}
                </div>
                <ul className="space-y-1.5">
                  {fazendaCars.map((car) => (
                    <li
                      key={car.id}
                      className="rounded-xl bg-slate-50 border border-slate-200 p-2 text-[11px] flex items-start justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => onFocusFazendaCar(car)}
                        className="min-w-0 flex-1 text-left"
                        title={
                          car.poligono_geojson
                            ? 'Clique para focar este CAR no mapa'
                            : 'Clique para preencher e buscar o perímetro'
                        }
                      >
                        {car.apelido && (
                          <span className="block font-semibold text-slate-800 truncate">
                            {car.apelido}
                          </span>
                        )}
                        <span className="block font-mono font-semibold text-agro-700 hover:underline break-all">
                          {car.codigo_car}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-500">
                          {car.area_ha > 0 && <span>{formatNumber(car.area_ha, 2)} ha</span>}
                          {car.poligono_geojson ? (
                            <span className="text-emerald-700">• polígono salvo</span>
                          ) : (
                            <span className="text-amber-700">• sem polígono</span>
                          )}
                        </span>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onFocusFazendaCar(car)}
                          title={
                            car.poligono_geojson ? 'Focar no mapa' : 'Carregar código na busca'
                          }
                          aria-label={`Focar CAR ${car.codigo_car}`}
                          className="rounded-lg p-1 text-slate-500 hover:bg-agro-100 hover:text-agro-800"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingCarId === car.id}
                          onClick={() => onDeleteFazendaCar(car)}
                          title="Remover CAR da propriedade"
                          aria-label={`Remover CAR ${car.codigo_car}`}
                          className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              activeFazenda?.codigo_car && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-[11px]">
                  <span className="text-slate-500 block">CAR salvo na propriedade:</span>
                  <button
                    type="button"
                    onClick={() => onChangeCarQuery(activeFazenda.codigo_car ?? '')}
                    className="mt-0.5 font-mono font-semibold text-agro-700 hover:underline break-all text-left"
                  >
                    {activeFazenda.codigo_car}
                  </button>
                </div>
              )
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSearchCar();
              }}
              className="space-y-2.5"
            >
              <Input
                label="Código CAR (Estado de SP)"
                placeholder="SP-3538709-A1B2C3D4..."
                value={carQuery}
                onChange={(e) => onChangeCarQuery(e.target.value)}
                error={
                  carLooksInvalid
                    ? 'Use o padrão SP-XXXXXXX-XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX.'
                    : undefined
                }
                hint="Ex.: SP-3538709-A1B2C3D4E5F678901234567890123456"
              />

              <Button
                type="submit"
                variant="primary"
                className="w-full"
                loading={carLoading}
                disabled={!carTrimmed || carLooksInvalid}
                icon={<Search className="h-4 w-4" />}
              >
                Buscar Perímetro CAR-SP
              </Button>
            </form>

            {carError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <span>{carError}</span>
              </div>
            )}

            {carResult && (
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-sky-900">
                    <CheckCircle2 className="h-4 w-4 text-sky-600 shrink-0" />
                    <span>CAR Localizado</span>
                  </div>
                  <button
                    type="button"
                    onClick={onClearCarResult}
                    aria-label="Limpar resultado CAR"
                    className="text-slate-400 hover:text-slate-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <p className="font-mono text-[11px] break-all text-slate-800 bg-white/80 rounded-lg px-2 py-1 border border-sky-100">
                  {carResult.codigo_car}
                </p>

                <div className="space-y-1 text-slate-700">
                  {carResult.municipio && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Município:</span>
                      <span className="font-medium">
                        {carResult.municipio}/{carResult.uf ?? 'SP'}
                      </span>
                    </div>
                  )}
                  {carResult.area_ha && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Área oficial:</span>
                      <span className="font-medium">{formatNumber(carResult.area_ha, 2)} ha</span>
                    </div>
                  )}
                  {carResult.situacao && (
                    <div className="flex justify-between gap-2 items-center">
                      <span className="text-slate-500">Situação:</span>
                      <Badge variant="blue">{carResult.situacao}</Badge>
                    </div>
                  )}
                  {carResult.fonte && (
                    <p className="text-[11px] text-slate-500 pt-1">Fonte: {carResult.fonte}</p>
                  )}
                </div>

                {carResult.aviso && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
                    {carResult.aviso}
                  </p>
                )}

                <Input
                  label="Identificação / Divisão (opcional)"
                  placeholder="Ex.: Divisão Norte, Gleba 2, Matrícula 123"
                  value={carApelido}
                  onChange={(e) => onChangeCarApelido(e.target.value)}
                />

                <Button
                  variant="primary"
                  size="sm"
                  className="w-full"
                  loading={savingCar}
                  disabled={!activeFazendaId}
                  onClick={onSaveCarToFazenda}
                  icon={<MapPin className="h-3.5 w-3.5" />}
                >
                  {fazendaCars.some(
                    (c) => c.codigo_car.toUpperCase() === carResult.codigo_car.toUpperCase(),
                  )
                    ? 'Atualizar CAR na Propriedade'
                    : 'Adicionar CAR à Propriedade'}
                </Button>
              </div>
            )}
          </section>
        )}

        {tab === 'importar' && (
          <section className="space-y-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900">Importar GeoJSON ou KML</h4>
              <p className="mt-0.5 text-[11px] text-slate-500 leading-relaxed">
                Envie arquivos baixados do portal <strong>consulta.car.gov.br</strong> ou DataGEO
                para visualizar e salvar diretamente na propriedade ou em um talhão.
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".geojson,.json,.kml,application/geo+json,application/json,application/vnd.google-earth.kml+xml"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onPickGeoFile(file);
                }
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={importLoading}
              className="w-full rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-3 py-5 text-center transition hover:border-agro-500 hover:bg-agro-50/50 disabled:opacity-50"
            >
              <FileUp className="mx-auto h-6 w-6 text-agro-700" />
              <p className="mt-1.5 text-xs font-semibold text-slate-800">
                {importLoading ? 'Lendo arquivo…' : 'Selecionar arquivo .geojson / .kml'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Limite de 10 MB • WGS84 (lat/lng)</p>
            </button>

            {importError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <span>{importError}</span>
              </div>
            )}

            {importedGeo && (
              <div className="rounded-xl border border-orange-200 bg-orange-50/70 p-3 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-orange-900">
                    <CheckCircle2 className="h-4 w-4 text-orange-600 shrink-0" />
                    <span>
                      {importedGeo.features.length} polígono(s) ({importedGeo.format.toUpperCase()})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onClearImport}
                    aria-label="Limpar importação"
                    className="text-slate-400 hover:text-slate-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="space-y-1 text-slate-700">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Área total calculada:</span>
                    <span className="font-bold text-slate-900">
                      {formatNumber(importedGeo.totalAreaHa, 2)} ha
                    </span>
                  </div>
                  {importedGeo.discardedCount > 0 && (
                    <p className="text-[11px] text-amber-800">
                      {importedGeo.discardedCount} geometria(s) malformada(s) descartada(s) por
                      segurança.
                    </p>
                  )}
                </div>

                <Button
                  variant="primary"
                  size="sm"
                  className="w-full"
                  loading={savingImport}
                  disabled={!activeFazendaId}
                  onClick={onApplyImportToFazenda}
                >
                  Aplicar Perímetro à Fazenda
                </Button>

                {talhoes.length > 0 && (
                  <div className="space-y-2 border-t border-orange-200/70 pt-2">
                    <Select
                      label="Ou aplicar em um talhão"
                      value={importTargetTalhaoId}
                      onChange={(e) => setImportTargetTalhaoId(e.target.value)}
                      options={[
                        { value: '', label: 'Escolha um talhão…' },
                        ...talhoes.map((t) => ({
                          value: t.id,
                          label: t.nome,
                        })),
                      ]}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      loading={savingImport}
                      disabled={!importTargetTalhaoId}
                      onClick={() => onApplyImportToTalhao(importTargetTalhaoId)}
                    >
                      Salvar no Talhão Selecionado
                    </Button>
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
