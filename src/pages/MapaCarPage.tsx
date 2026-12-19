import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  CarSpResult,
  GeoJsonPolygon,
  Talhao,
} from '../types/erp';
import { useErp } from '../contexts/ErpContext';
import {
  calculatePolygonAreaHa,
  isValidCarCodeSp,
} from '../lib/calculations';
import { formatNumber } from '../lib/format';
import { Button, EmptyState } from '../components/ui';
import {
  LeafletMapCanvas,
  type BaseMapType,
  type WmsLayerFlags,
} from '../components/mapa/LeafletMapCanvas';
import { MapaControlsPanel } from '../components/mapa/MapaControlsPanel';
import { TalhaoDrawer } from '../components/mapa/TalhaoDrawer';
import {
  calculateGeoJsonPolygonAreaHa,
  getPolygonCenter,
  latLngPointsToGeoJsonPolygon,
  normalizeCarCodeSp,
  parseGeoFile,
  type LatLngTuple,
  type ParseGeoResult,
} from '../components/mapa/geoUtils';

export function MapaCarPage() {
  const {
    fazendas,
    talhoes,
    talhaoSafras,
    lotesAnimais,
    atividades,
    atividadeInsumos,
    insumos,
    custosTalhaoSafra,
    custosLoteAnimal,
    selectedFazendaId,
    selectedSafraId,
    saveFazenda,
    saveTalhao,
    consultarCarSp,
    addToast,
  } = useErp();

  // Propriedade ativa (respeita filtro global, mas sempre mantém uma válida para ações de CAR/importação)
  const [localFazendaId, setLocalFazendaId] = useState<string>('');
  const activeFazendaId = useMemo(() => {
    if (selectedFazendaId !== 'all' && fazendas.some((f) => f.id === selectedFazendaId)) {
      return selectedFazendaId;
    }
    if (localFazendaId && fazendas.some((f) => f.id === localFazendaId)) {
      return localFazendaId;
    }
    return fazendas[0]?.id ?? '';
  }, [selectedFazendaId, localFazendaId, fazendas]);

  const activeFazenda = useMemo(
    () => fazendas.find((f) => f.id === activeFazendaId),
    [fazendas, activeFazendaId],
  );

  const visibleFazendas = useMemo(() => {
    if (selectedFazendaId === 'all') return fazendas;
    return fazendas.filter((f) => f.id === selectedFazendaId);
  }, [fazendas, selectedFazendaId]);

  const visibleTalhoes = useMemo(() => {
    const base =
      selectedFazendaId === 'all'
        ? talhoes
        : talhoes.filter((t) => t.fazenda_id === selectedFazendaId);
    return base.filter((t) => t.ativo);
  }, [talhoes, selectedFazendaId]);

  const panelTalhoes = useMemo(
    () => talhoes.filter((t) => t.ativo && (!activeFazendaId || t.fazenda_id === activeFazendaId)),
    [talhoes, activeFazendaId],
  );

  // Estado da interface do mapa
  const [panelOpen, setPanelOpen] = useState(true);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [baseMap, setBaseMap] = useState<BaseMapType>('satellite');
  const [showLabels, setShowLabels] = useState(true);
  const [wmsLayers, setWmsLayers] = useState<WmsLayerFlags>({
    sicarImoveis: false,
    datageoImoveis: false,
    datageoReservaLegal: false,
  });

  const [selectedTalhaoId, setSelectedTalhaoId] = useState<string | null>(null);
  const [fitSignal, setFitSignal] = useState(0);
  const [focusGeometry, setFocusGeometry] = useState<GeoJsonPolygon | null>(null);
  const [focusSignal, setFocusSignal] = useState(0);

  // Dispara enquadramento inicial ao carregar fazendas
  const hasVisibleGeometries = visibleFazendas.length > 0 || visibleTalhoes.length > 0;
  useEffect(() => {
    if (hasVisibleGeometries) {
      setFitSignal((s) => s + 1);
    }
  }, [selectedFazendaId, hasVisibleGeometries]);

  // Modo desenho interativo
  const [drawTargetTalhao, setDrawTargetTalhao] = useState<Talhao | null>(null);
  const [drawPoints, setDrawPoints] = useState<LatLngTuple[]>([]);
  const [savingDraw, setSavingDraw] = useState(false);

  // Consulta CAR-SP
  const [carQuery, setCarQuery] = useState('');
  const [carLoading, setCarLoading] = useState(false);
  const [carError, setCarError] = useState<string | null>(null);
  const [carResult, setCarResult] = useState<CarSpResult | null>(null);
  const [savingCar, setSavingCar] = useState(false);

  // Importação GeoJSON/KML
  const [importedGeo, setImportedGeo] = useState<ParseGeoResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importLoading, setImportLoading] = useState(false);
  const [savingImport, setSavingImport] = useState(false);

  const selectedTalhao = useMemo(
    () => talhoes.find((t) => t.id === selectedTalhaoId) ?? null,
    [talhoes, selectedTalhaoId],
  );

  // Mapas de cultura/safra e lote animal por talhão
  const talhaoSafraByTalhao = useMemo(() => {
    const map = new Map<string, (typeof talhaoSafras)[number]>();
    for (const ts of talhaoSafras) {
      if (selectedSafraId !== 'all' && ts.safra_id !== selectedSafraId) continue;
      const existing = map.get(ts.talhao_id);
      if (!existing || ts.status === 'em_andamento') {
        map.set(ts.talhao_id, ts);
      }
    }
    return map;
  }, [talhaoSafras, selectedSafraId]);

  const custoByTalhaoSafra = useMemo(() => {
    const map = new Map<string, (typeof custosTalhaoSafra)[number]>();
    for (const c of custosTalhaoSafra) {
      map.set(c.talhao_safra_id, c);
    }
    return map;
  }, [custosTalhaoSafra]);

  const loteByTalhao = useMemo(() => {
    const map = new Map<string, (typeof lotesAnimais)[number]>();
    for (const lote of lotesAnimais) {
      if (!lote.talhao_id) continue;
      const existing = map.get(lote.talhao_id);
      if (!existing || lote.status === 'ativo') {
        map.set(lote.talhao_id, lote);
      }
    }
    return map;
  }, [lotesAnimais]);

  const custoByLote = useMemo(() => {
    const map = new Map<string, (typeof custosLoteAnimal)[number]>();
    for (const c of custosLoteAnimal) {
      map.set(c.lote_animal_id, c);
    }
    return map;
  }, [custosLoteAnimal]);

  const talhaoSubtitles = useMemo(() => {
    const out: Record<string, string> = {};
    for (const t of visibleTalhoes) {
      const ts = talhaoSafraByTalhao.get(t.id);
      const cs = ts ? custoByTalhaoSafra.get(ts.id) : undefined;
      const lote = loteByTalhao.get(t.id);
      if (cs) {
        out[t.id] = `${cs.cultura_nome} • ${cs.safra_nome}`;
      } else if (lote) {
        out[t.id] = `${lote.nome} (${lote.quantidade_cabecas} cab.)`;
      } else {
        out[t.id] = t.tipo_uso;
      }
    }
    return out;
  }, [visibleTalhoes, talhaoSafraByTalhao, custoByTalhaoSafra, loteByTalhao]);

  // Dados do talhão selecionado para o drawer
  const selectedTalhaoSafra = selectedTalhao
    ? talhaoSafraByTalhao.get(selectedTalhao.id)
    : undefined;
  const selectedCustoSafra = selectedTalhaoSafra
    ? custoByTalhaoSafra.get(selectedTalhaoSafra.id)
    : undefined;
  const selectedLote = selectedTalhao ? loteByTalhao.get(selectedTalhao.id) : undefined;
  const selectedCustoLote = selectedLote ? custoByLote.get(selectedLote.id) : undefined;
  const selectedFazenda = selectedTalhao
    ? fazendas.find((f) => f.id === selectedTalhao.fazenda_id)
    : undefined;

  const selectedAtividades = useMemo(() => {
    if (!selectedTalhao) return [];
    return atividades
      .filter((a) => {
        if (a.status === 'cancelada') return false;
        if (a.talhao_id === selectedTalhao.id) return true;
        if (selectedLote && a.lote_animal_id === selectedLote.id) return true;
        return false;
      })
      .sort((a, b) => b.data_atividade.localeCompare(a.data_atividade));
  }, [atividades, selectedTalhao, selectedLote]);

  // Handlers de interação
  const handleSelectTalhao = useCallback((talhao: Talhao) => {
    setSelectedTalhaoId(talhao.id);
    setMobilePanelOpen(false);
    if (talhao.poligono_geojson) {
      setFocusGeometry(talhao.poligono_geojson);
      setFocusSignal((s) => s + 1);
    }
  }, []);

  const handleToggleWms = useCallback((key: keyof WmsLayerFlags, val: boolean) => {
    setWmsLayers((prev) => ({ ...prev, [key]: val }));
  }, []);

  const handleStartDraw = useCallback((talhao: Talhao) => {
    setDrawTargetTalhao(talhao);
    setDrawPoints([]);
    setSelectedTalhaoId(null);
    setMobilePanelOpen(false);
    addToast({
      type: 'info',
      title: `Modo desenho ativado`,
      description: `Clique nos cantos de "${talhao.nome}" sobre o satélite e depois clique em Salvar.`,
    });
  }, [addToast]);

  const handleAddDrawPoint = useCallback((pt: LatLngTuple) => {
    setDrawPoints((prev) => [...prev, pt]);
  }, []);

  const handleUndoDrawPoint = useCallback(() => {
    setDrawPoints((prev) => prev.slice(0, -1));
  }, []);

  const handleClearDrawPoints = useCallback(() => {
    setDrawPoints([]);
  }, []);

  const handleCancelDraw = useCallback(() => {
    setDrawTargetTalhao(null);
    setDrawPoints([]);
  }, []);

  const handleSaveDraw = useCallback(async () => {
    if (!drawTargetTalhao || drawPoints.length < 3) return;
    const poly = latLngPointsToGeoJsonPolygon(drawPoints);
    if (!poly) {
      addToast({
        type: 'error',
        title: 'Polígono inválido',
        description: 'Marque ao menos 3 pontos válidos no mapa.',
      });
      return;
    }

    const areaHa = Number(calculatePolygonAreaHa(drawPoints, 'latLng').toFixed(2));
    setSavingDraw(true);
    try {
      const saved = await saveTalhao({
        ...drawTargetTalhao,
        poligono_geojson: poly,
        area_ha: areaHa > 0 ? areaHa : drawTargetTalhao.area_ha,
      });
      addToast({
        type: 'success',
        title: 'Perímetro do talhão salvo',
        description: `"${saved.nome}" atualizado com ${formatNumber(saved.area_ha, 2)} ha.`,
      });
      setDrawTargetTalhao(null);
      setDrawPoints([]);
      setSelectedTalhaoId(saved.id);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar polígono',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setSavingDraw(false);
    }
  }, [drawTargetTalhao, drawPoints, saveTalhao, addToast]);

  // Busca CAR-SP
  const handleSearchCar = useCallback(async () => {
    const cleanedInput = carQuery.trim().toUpperCase();
    if (!isValidCarCodeSp(cleanedInput)) {
      setCarError('Código CAR-SP inválido. Use SP-XXXXXXX-XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX.');
      return;
    }
    const normalizedForProxy = normalizeCarCodeSp(cleanedInput);

    setCarLoading(true);
    setCarError(null);
    try {
      const result = await consultarCarSp(normalizedForProxy);
      setCarResult(result);
      if (result.poligono_geojson) {
        setFocusGeometry(result.poligono_geojson);
        setFocusSignal((s) => s + 1);
      }
      addToast({
        type: result.aviso ? 'info' : 'success',
        title: 'Consulta CAR-SP concluída',
        description: result.municipio
          ? `${result.municipio}/${result.uf ?? 'SP'}${result.area_ha ? ` • ${formatNumber(result.area_ha, 2)} ha` : ''}`
          : result.codigo_car,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível consultar o CAR-SP agora. Você pode importar o arquivo GeoJSON/KML.';
      setCarError(msg);
      addToast({
        type: 'error',
        title: 'Falha na consulta CAR-SP',
        description: msg,
      });
    } finally {
      setCarLoading(false);
    }
  }, [carQuery, consultarCarSp, addToast]);

  const handleSaveCarToFazenda = useCallback(async () => {
    if (!carResult || !activeFazenda) return;
    setSavingCar(true);
    try {
      const center = carResult.poligono_geojson
        ? getPolygonCenter(carResult.poligono_geojson)
        : null;
      await saveFazenda({
        ...activeFazenda,
        codigo_car: carResult.codigo_car,
        municipio: carResult.municipio ?? activeFazenda.municipio,
        uf: carResult.uf ?? activeFazenda.uf,
        area_total_ha: carResult.area_ha ?? activeFazenda.area_total_ha,
        poligono_geojson: carResult.poligono_geojson ?? activeFazenda.poligono_geojson,
        latitude: center ? Number(center[0].toFixed(6)) : activeFazenda.latitude,
        longitude: center ? Number(center[1].toFixed(6)) : activeFazenda.longitude,
      });
      addToast({
        type: 'success',
        title: 'CAR salvo na propriedade',
        description: `${activeFazenda.nome} vinculada ao código ${carResult.codigo_car}.`,
      });
      setCarResult(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar CAR',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setSavingCar(false);
    }
  }, [carResult, activeFazenda, saveFazenda, addToast]);

  // Importação GeoJSON/KML
  const handlePickGeoFile = useCallback(
    async (file: File) => {
      setImportLoading(true);
      setImportError(null);
      try {
        const parsed = await parseGeoFile(file);
        setImportedGeo(parsed);
        if (parsed.combinedPolygon) {
          setFocusGeometry(parsed.combinedPolygon);
          setFocusSignal((s) => s + 1);
        }
        addToast({
          type: 'success',
          title: `Arquivo ${parsed.format.toUpperCase()} importado`,
          description: `${parsed.features.length} polígono(s) carregado(s) • ${formatNumber(parsed.totalAreaHa, 2)} ha.`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Não foi possível ler o arquivo selecionado.';
        setImportError(msg);
        setImportedGeo(null);
      } finally {
        setImportLoading(false);
      }
    },
    [addToast],
  );

  const handleApplyImportToFazenda = useCallback(async () => {
    if (!importedGeo?.combinedPolygon || !activeFazenda) return;
    setSavingImport(true);
    try {
      const center = getPolygonCenter(importedGeo.combinedPolygon);
      const areaHa = calculateGeoJsonPolygonAreaHa(importedGeo.combinedPolygon);
      await saveFazenda({
        ...activeFazenda,
        poligono_geojson: importedGeo.combinedPolygon,
        area_total_ha: areaHa > 0 ? Number(areaHa.toFixed(2)) : activeFazenda.area_total_ha,
        latitude: center ? Number(center[0].toFixed(6)) : activeFazenda.latitude,
        longitude: center ? Number(center[1].toFixed(6)) : activeFazenda.longitude,
      });
      addToast({
        type: 'success',
        title: 'Perímetro aplicado à fazenda',
        description: `${activeFazenda.nome} atualizada com ${formatNumber(areaHa, 2)} ha.`,
      });
      setImportedGeo(null);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar perímetro',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setSavingImport(false);
    }
  }, [importedGeo, activeFazenda, saveFazenda, addToast]);

  const handleApplyImportToTalhao = useCallback(
    async (talhaoId: string) => {
      if (!importedGeo?.combinedPolygon) return;
      const target = talhoes.find((t) => t.id === talhaoId);
      if (!target) return;
      setSavingImport(true);
      try {
        const geom = importedGeo.features[0]?.geometry ?? importedGeo.combinedPolygon;
        const areaHa = calculateGeoJsonPolygonAreaHa(geom);
        const saved = await saveTalhao({
          ...target,
          poligono_geojson: geom,
          area_ha: areaHa > 0 ? Number(areaHa.toFixed(2)) : target.area_ha,
        });
        addToast({
          type: 'success',
          title: 'Perímetro salvo no talhão',
          description: `"${saved.nome}" atualizado com ${formatNumber(saved.area_ha, 2)} ha.`,
        });
        setImportedGeo(null);
        setSelectedTalhaoId(saved.id);
      } catch (err) {
        addToast({
          type: 'error',
          title: 'Erro ao atualizar talhão',
          description: err instanceof Error ? err.message : 'Tente novamente.',
        });
      } finally {
        setSavingImport(false);
      }
    },
    [importedGeo, talhoes, saveTalhao, addToast],
  );

  if (fazendas.length === 0) {
    return (
      <div className="py-8">
        <EmptyState
          icon={<MapPin className="h-6 w-6" />}
          title="Nenhuma fazenda cadastrada"
          description="Cadastre uma fazenda e seus talhões no módulo de Cadastros para visualizar o mapa de satélite e consultar o CAR-SP."
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 h-[calc(100vh-148px)] min-h-[540px] lg:h-[calc(100vh-116px)]">
      {/* Barra superior compacta */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPanelOpen((v) => !v)}
            className="hidden lg:inline-flex"
            icon={
              panelOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )
            }
          >
            {panelOpen ? 'Ocultar painel' : 'Mostrar painel'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setMobilePanelOpen(true)}
            className="lg:hidden"
            icon={<SlidersHorizontal className="h-4 w-4" />}
          >
            Camadas &amp; CAR
          </Button>

          <p className="text-xs text-slate-600 truncate hidden sm:block">
            <strong className="text-slate-900">{activeFazenda?.nome}</strong> •{' '}
            {visibleTalhoes.length} talhão(ões)
            {activeFazenda?.codigo_car && (
              <span className="ml-2 font-mono text-[11px] text-slate-500">
                CAR: {activeFazenda.codigo_car}
              </span>
            )}
          </p>
        </div>

        <p className="text-[11px] text-slate-500 hidden md:block">
          Clique em um talhão para ver custos, safra e histórico de aplicações.
        </p>
      </div>

      {/* Área principal: painel + mapa + drawer */}
      <div className="relative flex flex-1 min-h-0 gap-3">
        {/* Painel Desktop */}
        {panelOpen && (
          <div className="hidden lg:block w-[320px] shrink-0 h-full min-h-0">
            <MapaControlsPanel
              fazendas={fazendas}
              activeFazendaId={activeFazendaId}
              onSelectFazenda={(id) => {
                setLocalFazendaId(id);
                const f = fazendas.find((item) => item.id === id);
                if (f?.poligono_geojson) {
                  setFocusGeometry(f.poligono_geojson);
                  setFocusSignal((s) => s + 1);
                }
              }}
              talhoes={panelTalhoes}
              selectedTalhaoId={selectedTalhaoId}
              onSelectTalhao={handleSelectTalhao}
              onStartDraw={handleStartDraw}
              isDrawing={Boolean(drawTargetTalhao)}
              baseMap={baseMap}
              onChangeBaseMap={setBaseMap}
              showLabels={showLabels}
              onToggleLabels={setShowLabels}
              wmsLayers={wmsLayers}
              onToggleWms={handleToggleWms}
              carQuery={carQuery}
              onChangeCarQuery={(v) => {
                setCarQuery(v);
                setCarError(null);
              }}
              carLoading={carLoading}
              carError={carError}
              carResult={carResult}
              onSearchCar={() => void handleSearchCar()}
              onSaveCarToFazenda={() => void handleSaveCarToFazenda()}
              onClearCarResult={() => {
                setCarResult(null);
                setCarError(null);
              }}
              savingCar={savingCar}
              importedGeo={importedGeo}
              importError={importError}
              importLoading={importLoading}
              onPickGeoFile={(f) => void handlePickGeoFile(f)}
              onClearImport={() => {
                setImportedGeo(null);
                setImportError(null);
              }}
              onApplyImportToFazenda={() => void handleApplyImportToFazenda()}
              onApplyImportToTalhao={(id) => void handleApplyImportToTalhao(id)}
              savingImport={savingImport}
            />
          </div>
        )}

        {/* Drawer mobile de controles */}
        {mobilePanelOpen && (
          <div className="fixed inset-0 z-[520] flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
              onClick={() => setMobilePanelOpen(false)}
            />
            <div className="relative z-10 w-[88vw] max-w-[350px] h-full p-2">
              <MapaControlsPanel
                fazendas={fazendas}
                activeFazendaId={activeFazendaId}
                onSelectFazenda={(id) => {
                  setLocalFazendaId(id);
                  const f = fazendas.find((item) => item.id === id);
                  if (f?.poligono_geojson) {
                    setFocusGeometry(f.poligono_geojson);
                    setFocusSignal((s) => s + 1);
                  }
                }}
                talhoes={panelTalhoes}
                selectedTalhaoId={selectedTalhaoId}
                onSelectTalhao={handleSelectTalhao}
                onStartDraw={handleStartDraw}
                isDrawing={Boolean(drawTargetTalhao)}
                baseMap={baseMap}
                onChangeBaseMap={setBaseMap}
                showLabels={showLabels}
                onToggleLabels={setShowLabels}
                wmsLayers={wmsLayers}
                onToggleWms={handleToggleWms}
                carQuery={carQuery}
                onChangeCarQuery={(v) => {
                  setCarQuery(v);
                  setCarError(null);
                }}
                carLoading={carLoading}
                carError={carError}
                carResult={carResult}
                onSearchCar={() => void handleSearchCar()}
                onSaveCarToFazenda={() => void handleSaveCarToFazenda()}
                onClearCarResult={() => {
                  setCarResult(null);
                  setCarError(null);
                }}
                savingCar={savingCar}
                importedGeo={importedGeo}
                importError={importError}
                importLoading={importLoading}
                onPickGeoFile={(f) => void handlePickGeoFile(f)}
                onClearImport={() => {
                  setImportedGeo(null);
                  setImportError(null);
                }}
                onApplyImportToFazenda={() => void handleApplyImportToFazenda()}
                onApplyImportToTalhao={(id) => void handleApplyImportToTalhao(id)}
                savingImport={savingImport}
                onCloseMobile={() => setMobilePanelOpen(false)}
              />
            </div>
          </div>
        )}

        {/* Mapa Leaflet */}
        <div className="flex-1 min-w-0 h-full min-h-0">
          <LeafletMapCanvas
            fazendas={visibleFazendas}
            talhoes={visibleTalhoes}
            selectedTalhaoId={selectedTalhaoId}
            onSelectTalhao={handleSelectTalhao}
            talhaoSubtitles={talhaoSubtitles}
            baseMap={baseMap}
            showLabels={showLabels}
            wmsLayers={wmsLayers}
            carResult={carResult}
            importedGeo={importedGeo}
            isDrawing={Boolean(drawTargetTalhao)}
            drawTargetLabel={drawTargetTalhao?.nome ?? ''}
            drawPoints={drawPoints}
            onAddDrawPoint={handleAddDrawPoint}
            onUndoDrawPoint={handleUndoDrawPoint}
            onClearDrawPoints={handleClearDrawPoints}
            onCancelDraw={handleCancelDraw}
            onSaveDraw={() => void handleSaveDraw()}
            savingDraw={savingDraw}
            fitSignal={fitSignal}
            focusGeometry={focusGeometry}
            focusSignal={focusSignal}
          />
        </div>

        {/* Drawer lateral/bottom-sheet do talhão clicado */}
        {selectedTalhao && !drawTargetTalhao && (
          <TalhaoDrawer
            talhao={selectedTalhao}
            fazenda={selectedFazenda}
            talhaoSafraAtiva={selectedTalhaoSafra}
            custoSafra={selectedCustoSafra}
            loteVinculado={selectedLote}
            custoLote={selectedCustoLote}
            atividadesRecentes={selectedAtividades}
            atividadeInsumos={atividadeInsumos}
            insumos={insumos}
            onClose={() => setSelectedTalhaoId(null)}
            onStartDraw={handleStartDraw}
          />
        )}
      </div>
    </div>
  );
}

export default MapaCarPage;
