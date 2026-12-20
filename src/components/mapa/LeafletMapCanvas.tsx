import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Check,
  Crosshair,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CarSpResult,
  Fazenda,
  FazendaCar,
  GeoJsonPolygon,
  Talhao,
} from '../../types/erp';
import { calculatePolygonAreaHa } from '../../lib/calculations';
import { escapeHtml, formatNumber } from '../../lib/format';
import { Button } from '../ui';
import type { LatLngTuple, ParseGeoResult } from './geoUtils';

export type BaseMapType = 'satellite' | 'osm';

export interface WmsLayerFlags {
  sicarImoveis: boolean;
  datageoImoveis: boolean;
  datageoReservaLegal: boolean;
}

export interface LeafletMapCanvasProps {
  fazendas: Fazenda[];
  fazendaCars: FazendaCar[];
  talhoes: Talhao[];
  selectedTalhaoId: string | null;
  onSelectTalhao: (talhao: Talhao) => void;
  talhaoSubtitles: Record<string, string>;
  baseMap: BaseMapType;
  showLabels: boolean;
  wmsLayers: WmsLayerFlags;
  carResult: CarSpResult | null;
  importedGeo: ParseGeoResult | null;
  isDrawing: boolean;
  drawTargetLabel: string;
  drawPoints: LatLngTuple[];
  onAddDrawPoint: (point: LatLngTuple) => void;
  onUndoDrawPoint: () => void;
  onClearDrawPoints: () => void;
  onCancelDraw: () => void;
  onSaveDraw: () => void;
  savingDraw?: boolean;
  fitSignal: number;
  focusGeometry?: GeoJsonPolygon | null;
  focusSignal?: number;
}

const DEFAULT_CENTER: LatLngTuple = [-22.703, -47.683]; // Piracicaba/SP
const DEFAULT_ZOOM = 14;

const SAFE_HEX_COLOR = /^#[0-9a-fA-F]{3,8}$/;

function safeColor(raw: string | null | undefined, fallback = '#16a34a'): string {
  if (!raw) return fallback;
  return SAFE_HEX_COLOR.test(raw.trim()) ? raw.trim() : fallback;
}

/**
 * Cria conteúdo HTML seguro para tooltip/popup usando nós DOM + textContent (zero XSS).
 */
function buildSafeTooltipNode(title: string, lines: string[]): HTMLElement {
  const container = document.createElement('div');
  container.className = 'text-xs leading-snug';

  const titleEl = document.createElement('div');
  titleEl.className = 'font-bold text-slate-900';
  titleEl.textContent = title;
  container.appendChild(titleEl);

  for (const line of lines) {
    if (!line) continue;
    const p = document.createElement('div');
    p.className = 'text-slate-600 mt-0.5';
    p.textContent = line;
    container.appendChild(p);
  }
  return container;
}

function asGeoJsonFeature(geometry: GeoJsonPolygon): GeoJSON.Feature {
  return {
    type: 'Feature',
    properties: {},
    geometry: geometry as unknown as GeoJSON.Geometry,
  };
}

export function LeafletMapCanvas({
  fazendas,
  fazendaCars,
  talhoes,
  selectedTalhaoId,
  onSelectTalhao,
  talhaoSubtitles,
  baseMap,
  showLabels,
  wmsLayers,
  carResult,
  importedGeo,
  isDrawing,
  drawTargetLabel,
  drawPoints,
  onAddDrawPoint,
  onUndoDrawPoint,
  onClearDrawPoints,
  onCancelDraw,
  onSaveDraw,
  savingDraw = false,
  fitSignal,
  focusGeometry,
  focusSignal = 0,
}: LeafletMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  const baseSatelliteRef = useRef<L.TileLayer | null>(null);
  const baseOsmRef = useRef<L.TileLayer | null>(null);
  const labelsLayerRef = useRef<L.TileLayer | null>(null);

  const wmsSicarRef = useRef<L.TileLayer.WMS | null>(null);
  const wmsDatageoImovelRef = useRef<L.TileLayer.WMS | null>(null);
  const wmsDatageoReservaRef = useRef<L.TileLayer.WMS | null>(null);

  const fazendasGroupRef = useRef<L.FeatureGroup | null>(null);
  const talhoesGroupRef = useRef<L.FeatureGroup | null>(null);
  const previewGroupRef = useRef<L.FeatureGroup | null>(null);
  const drawGroupRef = useRef<L.FeatureGroup | null>(null);

  const onSelectTalhaoRef = useRef(onSelectTalhao);
  onSelectTalhaoRef.current = onSelectTalhao;

  const isDrawingRef = useRef(isDrawing);
  isDrawingRef.current = isDrawing;

  const fazendasRef = useRef(fazendas);
  fazendasRef.current = fazendas;

  // Inicialização única do mapa + cleanup completo
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: false,
      preferCanvas: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);

    // Camadas base
    baseSatelliteRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics',
      },
    );

    baseOsmRef.current = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    });

    labelsLayerRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        pane: 'overlayPane',
        opacity: 0.9,
      },
    );

    // Camadas WMS oficiais CAR-SP
    wmsSicarRef.current = L.tileLayer.wms('https://geoserver.car.gov.br/geoserver/sicar/wms', {
      layers: 'sicar:sicar_imoveis_sp',
      format: 'image/png',
      transparent: true,
      version: '1.1.1',
      opacity: 0.72,
      attribution: 'SICAR Nacional (car.gov.br)',
    });

    wmsDatageoImovelRef.current = L.tileLayer.wms(
      'https://datageo.ambiente.sp.gov.br/geoserver/datageowms/wms',
      {
        layers: 'datageowms:vwm_car_propriedade_pol',
        format: 'image/png',
        transparent: true,
        version: '1.1.1',
        opacity: 0.72,
        attribution: 'DataGEO SP',
      },
    );

    wmsDatageoReservaRef.current = L.tileLayer.wms(
      'https://datageo.ambiente.sp.gov.br/geoserver/datageowms/wms',
      {
        layers: 'datageowms:vwm_car_reserva_legal_pol',
        format: 'image/png',
        transparent: true,
        version: '1.1.1',
        opacity: 0.65,
        attribution: 'DataGEO SP (Reserva Legal)',
      },
    );

    baseSatelliteRef.current.addTo(map);
    labelsLayerRef.current.addTo(map);

    fazendasGroupRef.current = L.featureGroup().addTo(map);
    talhoesGroupRef.current = L.featureGroup().addTo(map);
    previewGroupRef.current = L.featureGroup().addTo(map);
    drawGroupRef.current = L.featureGroup().addTo(map);

    mapRef.current = map;

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize({ animate: false });
          })
        : null;
    resizeObserver?.observe(el);

    const timerId = window.setTimeout(() => map.invalidateSize({ animate: false }), 150);

    return () => {
      window.clearTimeout(timerId);
      resizeObserver?.disconnect();
      map.off();
      map.remove();
      mapRef.current = null;
      baseSatelliteRef.current = null;
      baseOsmRef.current = null;
      labelsLayerRef.current = null;
      wmsSicarRef.current = null;
      wmsDatageoImovelRef.current = null;
      wmsDatageoReservaRef.current = null;
      fazendasGroupRef.current = null;
      talhoesGroupRef.current = null;
      previewGroupRef.current = null;
      drawGroupRef.current = null;
    };
  }, []);

  // Alterna camada base e rótulos
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !baseSatelliteRef.current || !baseOsmRef.current || !labelsLayerRef.current) return;

    if (baseMap === 'satellite') {
      if (map.hasLayer(baseOsmRef.current)) map.removeLayer(baseOsmRef.current);
      if (!map.hasLayer(baseSatelliteRef.current)) baseSatelliteRef.current.addTo(map);
      if (showLabels) {
        if (!map.hasLayer(labelsLayerRef.current)) labelsLayerRef.current.addTo(map);
      } else if (map.hasLayer(labelsLayerRef.current)) {
        map.removeLayer(labelsLayerRef.current);
      }
    } else {
      if (map.hasLayer(baseSatelliteRef.current)) map.removeLayer(baseSatelliteRef.current);
      if (map.hasLayer(labelsLayerRef.current)) map.removeLayer(labelsLayerRef.current);
      if (!map.hasLayer(baseOsmRef.current)) baseOsmRef.current.addTo(map);
    }
  }, [baseMap, showLabels]);

  // Liga/desliga camadas WMS CAR-SP
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const toggle = (layer: L.TileLayer.WMS | null, enabled: boolean) => {
      if (!layer) return;
      if (enabled) {
        if (!map.hasLayer(layer)) layer.addTo(map);
      } else if (map.hasLayer(layer)) {
        map.removeLayer(layer);
      }
    };

    toggle(wmsSicarRef.current, wmsLayers.sicarImoveis);
    toggle(wmsDatageoImovelRef.current, wmsLayers.datageoImoveis);
    toggle(wmsDatageoReservaRef.current, wmsLayers.datageoReservaLegal);
  }, [wmsLayers]);

  // Listener de clique para modo desenho de polígono
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const container = map.getContainer();
    container.style.cursor = isDrawing ? 'crosshair' : '';

    if (!isDrawing) return;

    const handleMapClick = (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        onAddDrawPoint([Number(lat.toFixed(7)), Number(lng.toFixed(7))]);
      }
    };

    map.on('click', handleMapClick);
    return () => {
      map.off('click', handleMapClick);
      container.style.cursor = '';
    };
  }, [isDrawing, onAddDrawPoint]);

  // Renderiza perímetros de Fazendas e Talhões
  useEffect(() => {
    const fazGroup = fazendasGroupRef.current;
    const talGroup = talhoesGroupRef.current;
    if (!fazGroup || !talGroup) return;

    fazGroup.clearLayers();
    talGroup.clearLayers();

    const carColors = ['#f8fafc', '#fde047', '#38bdf8', '#fb923c', '#c084fc', '#4ade80'];

    for (const faz of fazendas) {
      const carsDaFazenda = fazendaCars.filter(
        (c) => c.fazenda_id === faz.id && Boolean(c.poligono_geojson),
      );

      if (carsDaFazenda.length > 0) {
        carsDaFazenda.forEach((car, idx) => {
          if (!car.poligono_geojson) return;
          const borderColor = carColors[idx % carColors.length];
          const layer = L.geoJSON(asGeoJsonFeature(car.poligono_geojson), {
            style: {
              color: borderColor,
              weight: 2.5,
              dashArray: '8 6',
              fillColor: borderColor,
              fillOpacity: 0.06,
            },
            interactive: !isDrawing,
          });

          const title = car.apelido ? `${faz.nome} — ${car.apelido}` : faz.nome;
          layer.bindTooltip(
            buildSafeTooltipNode(title, [
              car.area_ha > 0 ? `${formatNumber(car.area_ha, 2)} ha` : '',
              `CAR: ${car.codigo_car}`,
            ]),
            { sticky: true },
          );

          layer.addTo(fazGroup);
        });
      } else if (faz.poligono_geojson) {
        const layer = L.geoJSON(asGeoJsonFeature(faz.poligono_geojson), {
          style: {
            color: '#f8fafc',
            weight: 2.5,
            dashArray: '8 6',
            fillColor: '#ffffff',
            fillOpacity: 0.04,
          },
          interactive: !isDrawing,
        });

        layer.bindTooltip(
          buildSafeTooltipNode(faz.nome, [
            `${formatNumber(faz.area_total_ha, 2)} ha`,
            faz.codigo_car ? `CAR: ${faz.codigo_car}` : '',
          ]),
          { sticky: true },
        );

        layer.addTo(fazGroup);
      } else if (
        faz.latitude !== null &&
        faz.longitude !== null &&
        Number.isFinite(faz.latitude) &&
        Number.isFinite(faz.longitude)
      ) {
        const marker = L.circleMarker([faz.latitude, faz.longitude], {
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: '#15803d',
          fillOpacity: 0.9,
        });
        marker.bindTooltip(
          buildSafeTooltipNode(faz.nome, [`${formatNumber(faz.area_total_ha, 2)} ha`]),
        );
        marker.addTo(fazGroup);
      }
    }

    for (const talhao of talhoes) {
      if (!talhao.poligono_geojson) continue;
      const isSelected = talhao.id === selectedTalhaoId;
      const cor = safeColor(talhao.cor_mapa, '#16a34a');

      const layer = L.geoJSON(asGeoJsonFeature(talhao.poligono_geojson), {
        style: {
          color: isSelected ? '#fef08a' : '#ffffff',
          weight: isSelected ? 3.5 : 1.8,
          fillColor: cor,
          fillOpacity: isSelected ? 0.58 : 0.38,
        },
        interactive: !isDrawing,
      });

      const subtitle = talhaoSubtitles[talhao.id] ?? '';
      layer.bindTooltip(
        buildSafeTooltipNode(talhao.nome, [
          `${formatNumber(talhao.area_ha, 2)} ha`,
          subtitle,
        ]),
        { sticky: true, direction: 'top' },
      );

      if (!isDrawing) {
        layer.on('click', (ev: L.LeafletEvent) => {
          L.DomEvent.stopPropagation(ev);
          if (!isDrawingRef.current) {
            onSelectTalhaoRef.current(talhao);
          }
        });
        layer.on('mouseover', () => {
          if (!isDrawingRef.current && talhao.id !== selectedTalhaoId) {
            layer.setStyle({ fillOpacity: 0.52, weight: 2.5 });
          }
        });
        layer.on('mouseout', () => {
          if (talhao.id !== selectedTalhaoId) {
            layer.setStyle({ fillOpacity: 0.38, weight: 1.8 });
          }
        });
      }

      layer.addTo(talGroup);
    }
  }, [fazendas, fazendaCars, talhoes, selectedTalhaoId, talhaoSubtitles, isDrawing]);

  // Renderiza previews (CAR-SP consultado + arquivo GeoJSON/KML importado)
  useEffect(() => {
    const previewGroup = previewGroupRef.current;
    if (!previewGroup) return;

    previewGroup.clearLayers();

    if (carResult?.poligono_geojson) {
      const carLayer = L.geoJSON(asGeoJsonFeature(carResult.poligono_geojson), {
        style: {
          color: '#38bdf8',
          weight: 3,
          dashArray: '6 4',
          fillColor: '#0ea5e9',
          fillOpacity: 0.16,
        },
        interactive: true,
      });

      const lines = [
        carResult.municipio ? `${carResult.municipio}/${carResult.uf ?? 'SP'}` : '',
        carResult.area_ha ? `${formatNumber(carResult.area_ha, 2)} ha` : '',
        carResult.situacao ? `Situação: ${carResult.situacao}` : '',
      ].filter(Boolean);

      carLayer.bindPopup(
        buildSafeTooltipNode(`CAR: ${carResult.codigo_car}`, lines),
      );
      carLayer.addTo(previewGroup);
    }

    if (importedGeo?.features.length) {
      importedGeo.features.forEach((feat, idx) => {
        const impLayer = L.geoJSON(asGeoJsonFeature(feat.geometry), {
          style: {
            color: '#f97316',
            weight: 3,
            dashArray: '4 4',
            fillColor: '#fb923c',
            fillOpacity: 0.25,
          },
          interactive: true,
        });
        impLayer.bindTooltip(
          buildSafeTooltipNode(
            feat.name || `Polígono importado #${idx + 1}`,
            [`Área calculada: ${formatNumber(feat.areaHa, 2)} ha`],
          ),
          { sticky: true },
        );
        impLayer.addTo(previewGroup);
      });
    }
  }, [carResult, importedGeo]);

  // Renderiza prévia do desenho interativo
  useEffect(() => {
    const drawGroup = drawGroupRef.current;
    if (!drawGroup) return;

    drawGroup.clearLayers();
    if (!isDrawing || drawPoints.length === 0) return;

    if (drawPoints.length >= 3) {
      L.polygon(drawPoints, {
        color: '#facc15',
        weight: 2.5,
        dashArray: '6 4',
        fillColor: '#facc15',
        fillOpacity: 0.28,
        interactive: false,
      }).addTo(drawGroup);
    } else if (drawPoints.length === 2) {
      L.polyline(drawPoints, {
        color: '#facc15',
        weight: 2.5,
        dashArray: '6 4',
        interactive: false,
      }).addTo(drawGroup);
    }

    drawPoints.forEach((pt, idx) => {
      const marker = L.circleMarker(pt, {
        radius: idx === 0 ? 7 : 5.5,
        color: idx === 0 ? '#15803d' : '#713f12',
        weight: 2,
        fillColor: idx === 0 ? '#4ade80' : '#facc15',
        fillOpacity: 1,
        interactive: false,
      });
      marker.bindTooltip(escapeHtml(`Vértice ${idx + 1}`), { direction: 'top' });
      marker.addTo(drawGroup);
    });
  }, [isDrawing, drawPoints]);

  // Fit bounds geral quando fitSignal muda (ou ao carregar dados iniciais)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const bounds = L.latLngBounds([]);
    const extendFromGroup = (group: L.FeatureGroup | null) => {
      if (!group) return;
      const b = group.getBounds();
      if (b.isValid()) bounds.extend(b);
    };

    extendFromGroup(fazendasGroupRef.current);
    extendFromGroup(talhoesGroupRef.current);
    extendFromGroup(previewGroupRef.current);

    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 17 });
    } else {
      const fazWithCoord = fazendasRef.current.find(
        (f) => f.latitude !== null && f.longitude !== null && Number.isFinite(f.latitude),
      );
      if (fazWithCoord && fazWithCoord.latitude !== null && fazWithCoord.longitude !== null) {
        map.setView([fazWithCoord.latitude, fazWithCoord.longitude], DEFAULT_ZOOM);
      }
    }
  }, [fitSignal]);

  // Foco em geometria específica (CAR consultado, importação ou talhão selecionado da lista)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusGeometry || !focusSignal) return;
    const temp = L.geoJSON(asGeoJsonFeature(focusGeometry));
    const bounds = temp.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 17 });
    }
  }, [focusGeometry, focusSignal]);

  const drawAreaHa = drawPoints.length >= 3 ? calculatePolygonAreaHa(drawPoints, 'latLng') : 0;

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    const bounds = L.latLngBounds([]);
    [fazendasGroupRef.current, talhoesGroupRef.current, previewGroupRef.current].forEach((g) => {
      if (g && g.getBounds().isValid()) bounds.extend(g.getBounds());
    });
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 17 });
    }
  };

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 shadow-sm">
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Mapa interativo de satélite da propriedade e talhões"
      />

      {/* Botão flutuante para centralizar na propriedade */}
      {!isDrawing && (
        <button
          type="button"
          onClick={handleRecenter}
          title="Enquadrar propriedade"
          aria-label="Enquadrar propriedade"
          className="absolute bottom-24 right-2.5 z-[400] flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white/95 text-slate-700 shadow-md backdrop-blur hover:bg-slate-50 active:scale-95 transition"
        >
          <Crosshair className="h-4 w-4" />
        </button>
      )}

      {/* Barra flutuante de desenho interativo */}
      {isDrawing && (
        <div className="absolute top-3 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-[450] rounded-2xl border border-amber-300 bg-slate-900/92 px-3.5 py-2.5 text-white shadow-xl backdrop-blur">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-amber-300 truncate">
                Desenhando: {drawTargetLabel}
              </p>
              <p className="text-[11px] text-slate-200">
                Toque/clique no mapa para marcar os cantos • {drawPoints.length} ponto(s)
                {drawPoints.length >= 3 && (
                  <span className="ml-1.5 font-bold text-emerald-300">
                    • {formatNumber(drawAreaHa, 2)} ha
                  </span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <Button
                size="sm"
                variant="outline"
                onClick={onUndoDrawPoint}
                disabled={drawPoints.length === 0 || savingDraw}
                icon={<RotateCcw className="h-3.5 w-3.5" />}
                className="border-slate-600 bg-slate-800 text-white hover:bg-slate-700"
              >
                Desfazer
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={onClearDrawPoints}
                disabled={drawPoints.length === 0 || savingDraw}
                icon={<Trash2 className="h-3.5 w-3.5" />}
                className="border-slate-600 bg-slate-800 text-white hover:bg-slate-700"
              >
                Limpar
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={onCancelDraw}
                disabled={savingDraw}
                icon={<X className="h-3.5 w-3.5" />}
                className="text-slate-200 hover:bg-slate-800 hover:text-white"
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={onSaveDraw}
                disabled={drawPoints.length < 3}
                loading={savingDraw}
                icon={<Check className="h-3.5 w-3.5" />}
              >
                Salvar no Talhão
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Legenda compacta no canto inferior esquerdo (acima da escala) */}
      {(carResult?.poligono_geojson || importedGeo) && !isDrawing && (
        <div className="absolute bottom-10 left-2.5 z-[400] flex flex-wrap gap-2 rounded-lg border border-slate-200/80 bg-white/90 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 shadow-sm backdrop-blur">
          {carResult?.poligono_geojson && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border border-sky-500 bg-sky-400/40" />
              CAR-SP Consultado
            </span>
          )}
          {importedGeo && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border border-orange-500 bg-orange-400/40" />
              Arquivo Importado
            </span>
          )}
        </div>
      )}
    </div>
  );
}
