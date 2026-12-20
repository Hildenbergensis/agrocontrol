import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  PencilRuler,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  CarSpResult,
  FazendaCar,
  GeoJsonPolygon,
  Talhao,
  TipoUsoTalhao,
} from '../types/erp';
import { useErp } from '../contexts/ErpContext';
import {
  calculatePolygonAreaHa,
  isValidCarCodeSp,
} from '../lib/calculations';
import { formatNumber } from '../lib/format';
import { Button, EmptyState, Input, Modal, Select } from '../components/ui';
import { CORES_MAPA_PRESET, TIPO_USO_TALHAO_OPTIONS } from '../components/cadastros/labels';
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
    fazendaCars,
    talhoes,
    talhaoSafras,
    lotesAnimais,
    atividades,
    atividadeInsumos,
    insumos,
    custosTalhaoSafra,
    custosLoteAnimal,
    selectedFazendaId,
    setSelectedFazendaId,
    selectedSafraId,
    saveFazenda,
    saveFazendaCar,
    deleteFazendaCar,
    saveTalhao,
    consultarCarSp,
    addToast,
  } = useErp();

  // Propriedade ativa sincronizada com o seletor global de fazenda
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

  const handleSelectActiveFazenda = useCallback(
    (id: string) => {
      setLocalFazendaId(id);
      if (selectedFazendaId !== 'all') {
        setSelectedFazendaId(id);
      }
      const f = fazendas.find((item) => item.id === id);
      if (f?.poligono_geojson) {
        setFocusGeometry(f.poligono_geojson);
        setFocusSignal((s) => s + 1);
      }
    },
    [selectedFazendaId, setSelectedFazendaId, fazendas],
  );

  const activeFazenda = useMemo(
    () => fazendas.find((f) => f.id === activeFazendaId),
    [fazendas, activeFazendaId],
  );

  const visibleFazendas = useMemo(() => {
    if (selectedFazendaId === 'all') return fazendas;
    return fazendas.filter((f) => f.id === selectedFazendaId);
  }, [fazendas, selectedFazendaId]);

  const visibleFazendaCars = useMemo(() => {
    if (selectedFazendaId === 'all') return fazendaCars;
    return fazendaCars.filter((c) => c.fazenda_id === selectedFazendaId);
  }, [fazendaCars, selectedFazendaId]);

  const activeFazendaCars = useMemo(
    () => fazendaCars.filter((c) => c.fazenda_id === activeFazendaId),
    [fazendaCars, activeFazendaId],
  );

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

  // Modal de criação rápida de talhão no mapa
  const [newTalhaoOpen, setNewTalhaoOpen] = useState(false);
  const [newTalhaoNome, setNewTalhaoNome] = useState('');
  const [newTalhaoCodigo, setNewTalhaoCodigo] = useState('');
  const [newTalhaoArea, setNewTalhaoArea] = useState('');
  const [newTalhaoUso, setNewTalhaoUso] = useState<TipoUsoTalhao>('lavoura');
  const [newTalhaoCor, setNewTalhaoCor] = useState('#16a34a');
  const [savingNewTalhao, setSavingNewTalhao] = useState(false);

  // Consulta CAR-SP
  const [carQuery, setCarQuery] = useState('');
  const [carApelido, setCarApelido] = useState('');
  const [carLoading, setCarLoading] = useState(false);
  const [carError, setCarError] = useState<string | null>(null);
  const [carResult, setCarResult] = useState<CarSpResult | null>(null);
  const [savingCar, setSavingCar] = useState(false);
  const [deletingCarId, setDeletingCarId] = useState<string | null>(null);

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

  const handleOpenNewTalhao = useCallback(() => {
    setNewTalhaoNome('');
    setNewTalhaoCodigo('');
    setNewTalhaoArea('');
    setNewTalhaoUso('lavoura');
    setNewTalhaoCor(CORES_MAPA_PRESET[panelTalhoes.length % CORES_MAPA_PRESET.length]?.hex ?? '#16a34a');
    setNewTalhaoOpen(true);
    setMobilePanelOpen(false);
  }, [panelTalhoes.length]);

  const handleCreateTalhaoInMap = useCallback(
    async (startDrawingAfter: boolean) => {
      if (!activeFazendaId) return;
      const nome = newTalhaoNome.trim();
      if (!nome) {
        addToast({
          type: 'error',
          title: 'Informe o nome do talhão',
          description: 'Digite um nome para identificar o talhão no mapa.',
        });
        return;
      }

      const areaRaw = newTalhaoArea.trim().replace(',', '.');
      const areaNum = areaRaw ? Number(areaRaw) : 0;
      if (areaRaw && (!Number.isFinite(areaNum) || areaNum < 0)) {
        addToast({
          type: 'error',
          title: 'Área inválida',
          description: 'Informe uma área válida (>= 0) ou deixe em branco.',
        });
        return;
      }

      setSavingNewTalhao(true);
      try {
        const created = await saveTalhao({
          fazenda_id: activeFazendaId,
          nome,
          codigo: newTalhaoCodigo.trim() || null,
          area_ha: areaNum,
          tipo_uso: newTalhaoUso,
          cor_mapa: newTalhaoCor || '#16a34a',
          ativo: true,
        });
        setNewTalhaoOpen(false);
        addToast({
          type: 'success',
          title: 'Talhão criado',
          description: startDrawingAfter
            ? `Clique nos cantos de "${created.nome}" sobre o mapa para desenhar o polígono.`
            : `"${created.nome}" adicionado à propriedade.`,
        });
        if (startDrawingAfter) {
          setDrawTargetTalhao(created);
          setDrawPoints([]);
          setSelectedTalhaoId(null);
        }
      } catch (err) {
        addToast({
          type: 'error',
          title: 'Erro ao criar talhão',
          description: err instanceof Error ? err.message : 'Tente novamente.',
        });
      } finally {
        setSavingNewTalhao(false);
      }
    },
    [
      activeFazendaId,
      newTalhaoNome,
      newTalhaoCodigo,
      newTalhaoArea,
      newTalhaoUso,
      newTalhaoCor,
      saveTalhao,
      addToast,
    ],
  );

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
      const existingCar = activeFazendaCars.find(
        (c) => c.codigo_car.toUpperCase() === carResult.codigo_car.toUpperCase(),
      );
      const areaCar =
        carResult.area_ha ??
        (carResult.poligono_geojson
          ? Number(calculateGeoJsonPolygonAreaHa(carResult.poligono_geojson).toFixed(4))
          : existingCar?.area_ha ?? 0);

      await saveFazendaCar({
        id: existingCar?.id,
        fazenda_id: activeFazenda.id,
        codigo_car: carResult.codigo_car,
        apelido: carApelido.trim() || existingCar?.apelido || null,
        municipio: carResult.municipio ?? existingCar?.municipio ?? activeFazenda.municipio,
        uf: carResult.uf ?? existingCar?.uf ?? activeFazenda.uf ?? 'SP',
        area_ha: areaCar,
        situacao: carResult.situacao ?? existingCar?.situacao ?? null,
        poligono_geojson: carResult.poligono_geojson ?? existingCar?.poligono_geojson ?? null,
      });

      // Mantém metadados principais da fazenda sincronizados (área somada dos CARs + centro se vazio)
      const otherCars = activeFazendaCars.filter((c) => c.id !== existingCar?.id);
      const totalAreaCars = Number(
        (otherCars.reduce((acc, c) => acc + Number(c.area_ha || 0), 0) + Number(areaCar || 0)).toFixed(2),
      );
      const center = carResult.poligono_geojson
        ? getPolygonCenter(carResult.poligono_geojson)
        : null;

      await saveFazenda({
        ...activeFazenda,
        codigo_car: activeFazenda.codigo_car || carResult.codigo_car,
        municipio: activeFazenda.municipio || carResult.municipio || null,
        uf: activeFazenda.uf || carResult.uf || 'SP',
        area_total_ha: totalAreaCars > 0 ? totalAreaCars : activeFazenda.area_total_ha,
        poligono_geojson: activeFazenda.poligono_geojson ?? carResult.poligono_geojson ?? null,
        latitude:
          activeFazenda.latitude ?? (center ? Number(center[0].toFixed(6)) : null),
        longitude:
          activeFazenda.longitude ?? (center ? Number(center[1].toFixed(6)) : null),
      });

      addToast({
        type: 'success',
        title: existingCar ? 'CAR atualizado na propriedade' : 'CAR adicionado à propriedade',
        description: `${activeFazenda.nome} • ${carResult.codigo_car}`,
      });
      setCarResult(null);
      setCarApelido('');
      setCarQuery('');
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Erro ao salvar CAR',
        description: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setSavingCar(false);
    }
  }, [carResult, carApelido, activeFazenda, activeFazendaCars, saveFazendaCar, saveFazenda, addToast]);

  const handleFocusFazendaCar = useCallback((car: FazendaCar) => {
    setCarQuery(car.codigo_car);
    setCarApelido(car.apelido ?? '');
    if (car.poligono_geojson) {
      setFocusGeometry(car.poligono_geojson);
      setFocusSignal((s) => s + 1);
    }
  }, []);

  const handleDeleteFazendaCar = useCallback(
    async (car: FazendaCar) => {
      if (!activeFazenda) return;
      setDeletingCarId(car.id);
      try {
        await deleteFazendaCar(car.id);
        const remaining = activeFazendaCars.filter((c) => c.id !== car.id);
        const totalAreaRemaining = Number(
          remaining.reduce((acc, c) => acc + Number(c.area_ha || 0), 0).toFixed(2),
        );
        await saveFazenda({
          ...activeFazenda,
          codigo_car: remaining[0]?.codigo_car ?? null,
          poligono_geojson: remaining[0]?.poligono_geojson ?? null,
          area_total_ha:
            remaining.length > 0 && totalAreaRemaining > 0
              ? totalAreaRemaining
              : activeFazenda.area_total_ha,
        });
        addToast({
          type: 'info',
          title: 'CAR removido da propriedade',
          description: car.codigo_car,
        });
      } catch (err) {
        addToast({
          type: 'error',
          title: 'Erro ao remover CAR',
          description: err instanceof Error ? err.message : 'Tente novamente.',
        });
      } finally {
        setDeletingCarId(null);
      }
    },
    [activeFazenda, activeFazendaCars, deleteFazendaCar, saveFazenda, addToast],
  );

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
        const geom = importedGeo.combinedPolygon ?? importedGeo.features[0]?.geometry;
        if (!geom) {
          throw new Error('Nenhuma geometria válida encontrada no arquivo importado.');
        }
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
            {activeFazendaCars.length > 1 ? (
              <span className="ml-2 font-semibold text-[11px] text-agro-700">
                {activeFazendaCars.length} CARs vinculados
              </span>
            ) : (
              (activeFazendaCars[0]?.codigo_car || activeFazenda?.codigo_car) && (
                <span className="ml-2 font-mono text-[11px] text-slate-500">
                  CAR: {activeFazendaCars[0]?.codigo_car || activeFazenda?.codigo_car}
                </span>
              )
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
              fazendaCars={activeFazendaCars}
              activeFazendaId={activeFazendaId}
              onSelectFazenda={handleSelectActiveFazenda}
              talhoes={panelTalhoes}
              selectedTalhaoId={selectedTalhaoId}
              onSelectTalhao={handleSelectTalhao}
              onCreateTalhao={handleOpenNewTalhao}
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
              carApelido={carApelido}
              onChangeCarApelido={setCarApelido}
              carLoading={carLoading}
              carError={carError}
              carResult={carResult}
              onSearchCar={() => void handleSearchCar()}
              onSaveCarToFazenda={() => void handleSaveCarToFazenda()}
              onClearCarResult={() => {
                setCarResult(null);
                setCarError(null);
              }}
              onFocusFazendaCar={handleFocusFazendaCar}
              onDeleteFazendaCar={(c) => void handleDeleteFazendaCar(c)}
              deletingCarId={deletingCarId}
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
                fazendaCars={activeFazendaCars}
                activeFazendaId={activeFazendaId}
                onSelectFazenda={handleSelectActiveFazenda}
                talhoes={panelTalhoes}
                selectedTalhaoId={selectedTalhaoId}
                onSelectTalhao={handleSelectTalhao}
                onCreateTalhao={handleOpenNewTalhao}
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
                carApelido={carApelido}
                onChangeCarApelido={setCarApelido}
                carLoading={carLoading}
                carError={carError}
                carResult={carResult}
                onSearchCar={() => void handleSearchCar()}
                onSaveCarToFazenda={() => void handleSaveCarToFazenda()}
                onClearCarResult={() => {
                  setCarResult(null);
                  setCarError(null);
                }}
                onFocusFazendaCar={handleFocusFazendaCar}
                onDeleteFazendaCar={(c) => void handleDeleteFazendaCar(c)}
                deletingCarId={deletingCarId}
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
            fazendaCars={visibleFazendaCars}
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

      {/* Modal de criação rápida de talhão no mapa */}
      <Modal
        open={newTalhaoOpen}
        onClose={() => setNewTalhaoOpen(false)}
        title="Novo Talhão no Mapa"
        subtitle={`Propriedade: ${activeFazenda?.nome ?? 'Selecionada'}`}
        size="md"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setNewTalhaoOpen(false)}
              disabled={savingNewTalhao}
            >
              Cancelar
            </Button>
            <Button
              variant="outline"
              loading={savingNewTalhao}
              onClick={() => void handleCreateTalhaoInMap(false)}
            >
              Apenas salvar
            </Button>
            <Button
              variant="primary"
              loading={savingNewTalhao}
              icon={<PencilRuler className="h-4 w-4" />}
              onClick={() => void handleCreateTalhaoInMap(true)}
            >
              Criar e desenhar
            </Button>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreateTalhaoInMap(true);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Input
                label="Nome do talhão *"
                value={newTalhaoNome}
                onChange={(e) => setNewTalhaoNome(e.target.value)}
                placeholder="Ex.: Talhão 01 — Laranja"
                required
              />
            </div>
            <Input
              label="Código"
              value={newTalhaoCodigo}
              onChange={(e) => setNewTalhaoCodigo(e.target.value)}
              placeholder="Ex.: T-01"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Área (ha)"
              inputMode="decimal"
              value={newTalhaoArea}
              onChange={(e) => setNewTalhaoArea(e.target.value)}
              placeholder="Opcional — calculada ao desenhar"
              hint="Deixe em branco para calcular pelo polígono."
            />
            <Select
              label="Tipo de uso *"
              value={newTalhaoUso}
              onChange={(e) => setNewTalhaoUso(e.target.value as TipoUsoTalhao)}
              options={TIPO_USO_TALHAO_OPTIONS}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Cor no mapa</label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="color"
                value={newTalhaoCor}
                onChange={(e) => setNewTalhaoCor(e.target.value)}
                aria-label="Selecionar cor personalizada"
                className="h-9 w-11 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
              />
              {CORES_MAPA_PRESET.map((preset) => (
                <button
                  key={preset.hex}
                  type="button"
                  title={preset.label}
                  onClick={() => setNewTalhaoCor(preset.hex)}
                  className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                    newTalhaoCor.toLowerCase() === preset.hex.toLowerCase()
                      ? 'border-slate-900 scale-110'
                      : 'border-white shadow'
                  }`}
                  style={{ backgroundColor: preset.hex }}
                />
              ))}
              <span className="text-xs font-mono text-slate-500 ml-1">{newTalhaoCor}</span>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default MapaCarPage;
