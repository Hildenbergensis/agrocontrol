import type { GeoJsonPolygon } from '../../types/erp';
import { calculatePolygonAreaHa } from '../../lib/calculations';

export type LatLngTuple = [number, number];

export interface ParsedGeoFeature {
  name?: string;
  geometry: GeoJsonPolygon;
  areaHa: number;
}

export interface ParseGeoResult {
  features: ParsedGeoFeature[];
  combinedPolygon: GeoJsonPolygon | null;
  totalAreaHa: number;
  discardedCount: number;
  format: 'geojson' | 'kml';
}

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_VERTICES_TOTAL = 80_000;

export function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Normaliza código CAR-SP removendo espaços e pontos opcionais no hash (para envio estrito à Edge Function).
 */
export function normalizeCarCodeSp(raw: string): string {
  return raw.trim().toUpperCase().replace(/\./g, '');
}

/**
 * Fecha um anel linear de coordenadas GeoJSON [lng, lat] e valida todos os vértices.
 */
function normalizeGeoJsonRing(
  ring: unknown,
  counter: { count: number },
): Array<[number, number]> | null {
  if (!Array.isArray(ring) || ring.length < 3) return null;

  const points: Array<[number, number]> = [];
  for (const rawPt of ring) {
    if (!Array.isArray(rawPt) || rawPt.length < 2) return null;
    counter.count += 1;
    if (counter.count > MAX_VERTICES_TOTAL) return null;

    const lng = Number(rawPt[0]);
    const lat = Number(rawPt[1]);
    if (!isValidLatLng(lat, lng)) return null;
    points.push([lng, lat]);
  }

  if (points.length < 3) return null;
  const first = points[0];
  const last = points[points.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    points.push([first[0], first[1]]);
  }
  return points.length >= 4 ? points : null;
}

/**
 * Converte e valida uma geometria GeoJSON Polygon/MultiPolygon descartando coordenadas inválidas/NaN.
 */
export function sanitizeGeoJsonPolygon(
  raw: unknown,
  counter: { count: number } = { count: 0 },
): GeoJsonPolygon | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { type?: unknown; coordinates?: unknown };

  if (obj.type === 'Polygon' && Array.isArray(obj.coordinates)) {
    const rings: Array<Array<[number, number]>> = [];
    for (const ring of obj.coordinates) {
      const validRing = normalizeGeoJsonRing(ring, counter);
      if (validRing) rings.push(validRing);
    }
    return rings.length > 0 ? { type: 'Polygon', coordinates: rings } : null;
  }

  if (obj.type === 'MultiPolygon' && Array.isArray(obj.coordinates)) {
    const polys: Array<Array<Array<[number, number]>>> = [];
    for (const poly of obj.coordinates) {
      if (!Array.isArray(poly)) continue;
      const rings: Array<Array<[number, number]>> = [];
      for (const ring of poly) {
        const validRing = normalizeGeoJsonRing(ring, counter);
        if (validRing) rings.push(validRing);
      }
      if (rings.length > 0) polys.push(rings);
    }
    return polys.length > 0 ? { type: 'MultiPolygon', coordinates: polys } : null;
  }

  return null;
}

/**
 * Calcula área geodésica em hectares de um GeoJsonPolygon (anel externo menos buracos).
 */
export function calculateGeoJsonPolygonAreaHa(geometry: GeoJsonPolygon | null | undefined): number {
  if (!geometry) return 0;

  const ringArea = (ring: number[][]): number => {
    const validPts: LatLngTuple[] = [];
    for (const pt of ring) {
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const lng = Number(pt[0]);
      const lat = Number(pt[1]);
      if (isValidLatLng(lat, lng)) {
        validPts.push([lng, lat]);
      }
    }
    if (validPts.length < 3) return 0;
    return calculatePolygonAreaHa(validPts, 'lngLat');
  };

  if (geometry.type === 'Polygon') {
    const rings = geometry.coordinates as number[][][];
    if (!Array.isArray(rings) || rings.length === 0) return 0;
    const outer = ringArea(rings[0]);
    const holes = rings.slice(1).reduce((sum, r) => sum + ringArea(r), 0);
    return Number(Math.max(0, outer - holes).toFixed(4));
  }

  if (geometry.type === 'MultiPolygon') {
    const polys = geometry.coordinates as number[][][][];
    if (!Array.isArray(polys)) return 0;
    const total = polys.reduce((acc, rings) => {
      if (!Array.isArray(rings) || rings.length === 0) return acc;
      const outer = ringArea(rings[0]);
      const holes = rings.slice(1).reduce((sum, r) => sum + ringArea(r), 0);
      return acc + Math.max(0, outer - holes);
    }, 0);
    return Number(total.toFixed(4));
  }

  return 0;
}

/**
 * Converte pontos desenhados [lat, lng] para GeoJsonPolygon [lng, lat] fechado.
 */
export function latLngPointsToGeoJsonPolygon(points: LatLngTuple[]): GeoJsonPolygon | null {
  if (!Array.isArray(points) || points.length < 3) return null;
  const ring: number[][] = [];
  for (const [lat, lng] of points) {
    if (!isValidLatLng(lat, lng)) return null;
    ring.push([Number(lng.toFixed(7)), Number(lat.toFixed(7))]);
  }
  if (ring.length < 3) return null;
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }
  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}

/**
 * Extrai todos os anéis externos em [lat, lng] para cálculo de centro/bounds no Leaflet.
 */
export function extractLatLngPoints(geometry: GeoJsonPolygon | null | undefined): LatLngTuple[] {
  if (!geometry) return [];
  const pts: LatLngTuple[] = [];

  const collectRing = (ring: number[][]) => {
    for (const pt of ring) {
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const lng = Number(pt[0]);
      const lat = Number(pt[1]);
      if (isValidLatLng(lat, lng)) {
        pts.push([lat, lng]);
      }
    }
  };

  if (geometry.type === 'Polygon') {
    const rings = geometry.coordinates as number[][][];
    if (Array.isArray(rings) && Array.isArray(rings[0])) {
      collectRing(rings[0]);
    }
  } else if (geometry.type === 'MultiPolygon') {
    const polys = geometry.coordinates as number[][][][];
    if (Array.isArray(polys)) {
      for (const poly of polys) {
        if (Array.isArray(poly) && Array.isArray(poly[0])) {
          collectRing(poly[0]);
        }
      }
    }
  }

  return pts;
}

/**
 * Calcula centroide simples (média da bounding box) de um GeoJsonPolygon em [lat, lng].
 */
export function getPolygonCenter(geometry: GeoJsonPolygon | null | undefined): LatLngTuple | null {
  const pts = extractLatLngPoints(geometry);
  if (pts.length === 0) return null;
  let minLat = pts[0][0];
  let maxLat = pts[0][0];
  let minLng = pts[0][1];
  let maxLng = pts[0][1];
  for (const [lat, lng] of pts) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }
  return [(minLat + maxLat) / 2, (minLng + maxLng) / 2];
}

function combinePolygons(features: ParsedGeoFeature[]): GeoJsonPolygon | null {
  if (features.length === 0) return null;
  if (features.length === 1) return features[0].geometry;

  const allPolygons: number[][][][] = [];
  for (const feat of features) {
    if (feat.geometry.type === 'Polygon') {
      allPolygons.push(feat.geometry.coordinates as number[][][]);
    } else if (feat.geometry.type === 'MultiPolygon') {
      allPolygons.push(...(feat.geometry.coordinates as number[][][][]));
    }
  }

  if (allPolygons.length === 0) return null;
  if (allPolygons.length === 1) {
    return { type: 'Polygon', coordinates: allPolygons[0] };
  }
  return { type: 'MultiPolygon', coordinates: allPolygons };
}

/**
 * Parser seguro de GeoJSON (FeatureCollection, Feature ou Geometry Polygon/MultiPolygon).
 */
export function parseGeoJsonText(text: string): ParseGeoResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Arquivo GeoJSON inválido: não foi possível interpretar o JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Arquivo GeoJSON inválido: estrutura raiz inesperada.');
  }

  const counter = { count: 0 };
  const features: ParsedGeoFeature[] = [];
  let discardedCount = 0;

  const pushGeometry = (rawGeom: unknown, rawName?: unknown) => {
    const clean = sanitizeGeoJsonPolygon(rawGeom, counter);
    if (!clean) {
      discardedCount += 1;
      return;
    }
    const areaHa = calculateGeoJsonPolygonAreaHa(clean);
    if (areaHa <= 0) {
      discardedCount += 1;
      return;
    }
    const name = typeof rawName === 'string' && rawName.trim() ? rawName.trim().slice(0, 120) : undefined;
    features.push({ name, geometry: clean, areaHa });
  };

  const root = parsed as Record<string, unknown>;
  if (root.type === 'FeatureCollection' && Array.isArray(root.features)) {
    for (const f of root.features) {
      if (!f || typeof f !== 'object') {
        discardedCount += 1;
        continue;
      }
      const feat = f as { geometry?: unknown; properties?: Record<string, unknown> };
      const props = feat.properties && typeof feat.properties === 'object' ? feat.properties : {};
      const nameCandidate =
        props.nome ?? props.name ?? props.NAME ?? props.cod_imovel ?? props.descricao ?? props.label;
      pushGeometry(feat.geometry, nameCandidate);
    }
  } else if (root.type === 'Feature') {
    const props = root.properties && typeof root.properties === 'object' ? (root.properties as Record<string, unknown>) : {};
    const nameCandidate =
      props.nome ?? props.name ?? props.NAME ?? props.cod_imovel ?? props.descricao ?? props.label;
    pushGeometry(root.geometry, nameCandidate);
  } else if (root.type === 'Polygon' || root.type === 'MultiPolygon') {
    pushGeometry(root);
  } else {
    throw new Error(
      'Formato GeoJSON não suportado. Envie um FeatureCollection, Feature, Polygon ou MultiPolygon.',
    );
  }

  if (features.length === 0) {
    throw new Error(
      'Nenhum polígono válido foi encontrado no arquivo GeoJSON (verifique se possui coordenadas geográficas válidas em EPSG:4326).',
    );
  }

  const combinedPolygon = combinePolygons(features);
  const totalAreaHa = calculateGeoJsonPolygonAreaHa(combinedPolygon);

  return {
    features,
    combinedPolygon,
    totalAreaHa,
    discardedCount,
    format: 'geojson',
  };
}

function getDirectElementsByLocalName(parent: Element, localName: string): Element[] {
  const result: Element[] = [];
  for (let i = 0; i < parent.childNodes.length; i += 1) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1) {
      const el = node as Element;
      if (el.localName === localName || el.tagName === localName) {
        result.push(el);
      }
    }
  }
  return result;
}

function getElementsByLocalNameDeep(parent: Document | Element, localName: string): Element[] {
  const all = parent.getElementsByTagName('*');
  const result: Element[] = [];
  for (let i = 0; i < all.length; i += 1) {
    const el = all[i];
    if (el.localName === localName) {
      result.push(el);
    }
  }
  return result;
}

function parseKmlCoordinatesString(
  rawText: string,
  counter: { count: number },
): Array<[number, number]> | null {
  const tokens = rawText.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 3) return null;

  const ring: Array<[number, number]> = [];
  for (const token of tokens) {
    counter.count += 1;
    if (counter.count > MAX_VERTICES_TOTAL) return null;

    const parts = token.split(',');
    if (parts.length < 2) return null;
    const lng = Number(parts[0]);
    const lat = Number(parts[1]);
    if (!isValidLatLng(lat, lng)) return null;
    ring.push([lng, lat]);
  }

  if (ring.length < 3) return null;
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }
  return ring.length >= 4 ? ring : null;
}

function parseKmlPolygonElement(
  polygonEl: Element,
  counter: { count: number },
): number[][][] | null {
  const outerBoundaries = getElementsByLocalNameDeep(polygonEl, 'outerBoundaryIs');
  if (outerBoundaries.length === 0) return null;

  const outerCoordsEl = getElementsByLocalNameDeep(outerBoundaries[0], 'coordinates')[0];
  if (!outerCoordsEl || !outerCoordsEl.textContent) return null;

  const outerRing = parseKmlCoordinatesString(outerCoordsEl.textContent, counter);
  if (!outerRing) return null;

  const rings: number[][][] = [outerRing];

  const innerBoundaries = getElementsByLocalNameDeep(polygonEl, 'innerBoundaryIs');
  for (const inner of innerBoundaries) {
    const innerCoordsEl = getElementsByLocalNameDeep(inner, 'coordinates')[0];
    if (!innerCoordsEl || !innerCoordsEl.textContent) continue;
    const innerRing = parseKmlCoordinatesString(innerCoordsEl.textContent, counter);
    if (innerRing) rings.push(innerRing);
  }

  return rings;
}

/**
 * Parser seguro de KML usando DOMParser com 'text/xml' (nunca executa HTML ou scripts).
 */
export function parseKmlText(text: string): ParseGeoResult {
  if (typeof DOMParser === 'undefined') {
    throw new Error('DOMParser não está disponível neste ambiente para leitura de KML.');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'text/xml');

  const parserErrors = doc.getElementsByTagName('parsererror');
  if (parserErrors.length > 0) {
    throw new Error('Arquivo KML malformado: erro de sintaxe XML.');
  }

  const counter = { count: 0 };
  const features: ParsedGeoFeature[] = [];
  let discardedCount = 0;

  const placemarks = getElementsByLocalNameDeep(doc, 'Placemark');

  if (placemarks.length > 0) {
    for (const placemark of placemarks) {
      const nameEl = getDirectElementsByLocalName(placemark, 'name')[0];
      const name = nameEl?.textContent?.trim().slice(0, 120) || undefined;
      const polygonEls = getElementsByLocalNameDeep(placemark, 'Polygon');

      if (polygonEls.length === 0) {
        continue;
      }

      const validPolys: number[][][][] = [];
      for (const polyEl of polygonEls) {
        const rings = parseKmlPolygonElement(polyEl, counter);
        if (rings) {
          validPolys.push(rings);
        } else {
          discardedCount += 1;
        }
      }

      if (validPolys.length === 0) continue;

      const geometry: GeoJsonPolygon =
        validPolys.length === 1
          ? { type: 'Polygon', coordinates: validPolys[0] }
          : { type: 'MultiPolygon', coordinates: validPolys };

      const areaHa = calculateGeoJsonPolygonAreaHa(geometry);
      if (areaHa <= 0) {
        discardedCount += 1;
        continue;
      }

      features.push({ name, geometry, areaHa });
    }
  } else {
    // Fallback para KMLs com <Polygon> direto sem <Placemark>
    const polygonEls = getElementsByLocalNameDeep(doc, 'Polygon');
    for (const polyEl of polygonEls) {
      const rings = parseKmlPolygonElement(polyEl, counter);
      if (!rings) {
        discardedCount += 1;
        continue;
      }
      const geometry: GeoJsonPolygon = { type: 'Polygon', coordinates: rings };
      const areaHa = calculateGeoJsonPolygonAreaHa(geometry);
      if (areaHa <= 0) {
        discardedCount += 1;
        continue;
      }
      features.push({ geometry, areaHa });
    }
  }

  if (features.length === 0) {
    throw new Error(
      'Nenhum polígono válido foi encontrado no arquivo KML (verifique se o arquivo contém áreas/polígonos do SICAR ou DataGEO).',
    );
  }

  const combinedPolygon = combinePolygons(features);
  const totalAreaHa = calculateGeoJsonPolygonAreaHa(combinedPolygon);

  return {
    features,
    combinedPolygon,
    totalAreaHa,
    discardedCount,
    format: 'kml',
  };
}

/**
 * Lê e valida um arquivo GeoJSON ou KML selecionado pelo usuário.
 */
export async function parseGeoFile(file: File): Promise<ParseGeoResult> {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error('Arquivo muito grande. O limite máximo permitido é 10 MB.');
  }

  const lowerName = file.name.toLowerCase();
  const isKml = lowerName.endsWith('.kml') || file.type === 'application/vnd.google-earth.kml+xml';
  const isGeoJson =
    lowerName.endsWith('.geojson') ||
    lowerName.endsWith('.json') ||
    file.type === 'application/geo+json' ||
    file.type === 'application/json';

  if (!isKml && !isGeoJson) {
    throw new Error('Formato não suportado. Selecione um arquivo .geojson, .json ou .kml.');
  }

  const content = await file.text();
  if (!content.trim()) {
    throw new Error('O arquivo selecionado está vazio.');
  }

  if (isKml) {
    return parseKmlText(content);
  }
  return parseGeoJsonText(content);
}
