// Edge Function Supabase (Deno Runtime): Proxy seguro para consulta de imóveis CAR-SP (SICAR WFS)
// Variáveis de ambiente esperadas:
//   - SUPABASE_URL (fornecida automaticamente pelo Supabase)
//   - SUPABASE_ANON_KEY (fornecida automaticamente pelo Supabase)
//   - ALLOWED_ORIGIN (opcional; ex.: "https://agrocontrol.com.br" ou lista separada por vírgulas)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const SICAR_WFS_URL = 'https://geoserver.car.gov.br/geoserver/sicar/wfs';
const SICAR_LAYER = 'sicar:sicar_imoveis_sp';
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_COORDINATE_POINTS = 50_000;
const MAX_WFS_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB
const CAR_SP_STRICT_REGEX = /^SP-\d{7}-[A-F0-9]{32}$/i;

type GeoJsonPolygon = {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: number[][][] | number[][][][];
};

function buildCorsHeaders(req: Request): Record<string, string> {
  const rawAllowed = Deno.env.get('ALLOWED_ORIGIN')?.trim() ?? '';
  const baseHeaders: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  };

  if (!rawAllowed) {
    // Em desenvolvimento local sem ALLOWED_ORIGIN definido, permite '*'
    baseHeaders['Access-Control-Allow-Origin'] = '*';
    return baseHeaders;
  }

  const allowedList = rawAllowed
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (allowedList.includes('*')) {
    baseHeaders['Access-Control-Allow-Origin'] = '*';
    return baseHeaders;
  }

  const reqOrigin = req.headers.get('Origin')?.trim() ?? '';
  baseHeaders['Vary'] = 'Origin';

  // Nunca reflete Origin arbitrário sem correspondência exata na allowlist
  if (reqOrigin && allowedList.includes(reqOrigin)) {
    baseHeaders['Access-Control-Allow-Origin'] = reqOrigin;
  }

  return baseHeaders;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders,
  });
}

function isValidLngLatPair(pair: unknown): pair is [number, number] {
  if (!Array.isArray(pair) || pair.length < 2) return false;
  const lng = Number(pair[0]);
  const lat = Number(pair[1]);
  return (
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= -180 &&
    lng <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

function sanitizeRing(ring: unknown, counter: { count: number }): number[][] | null {
  if (!Array.isArray(ring) || ring.length < 3) return null;
  const clean: number[][] = [];
  for (const pt of ring) {
    counter.count += 1;
    if (counter.count > MAX_COORDINATE_POINTS) return null;
    if (!isValidLngLatPair(pt)) return null;
    clean.push([Number(pt[0]), Number(pt[1])]);
  }
  if (clean.length < 3) return null;
  const first = clean[0];
  const last = clean[clean.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    clean.push([first[0], first[1]]);
  }
  return clean.length >= 4 ? clean : null;
}

function sanitizeGeometry(raw: unknown): GeoJsonPolygon | null {
  if (!raw || typeof raw !== 'object') return null;
  const geom = raw as { type?: unknown; coordinates?: unknown };
  const counter = { count: 0 };

  if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
    const rings: number[][][] = [];
    for (const ring of geom.coordinates) {
      const cleanRing = sanitizeRing(ring, counter);
      if (cleanRing) rings.push(cleanRing);
    }
    return rings.length > 0 ? { type: 'Polygon', coordinates: rings } : null;
  }

  if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
    const polygons: number[][][][] = [];
    for (const poly of geom.coordinates) {
      if (!Array.isArray(poly)) continue;
      const rings: number[][][] = [];
      for (const ring of poly) {
        const cleanRing = sanitizeRing(ring, counter);
        if (cleanRing) rings.push(cleanRing);
      }
      if (rings.length > 0) polygons.push(rings);
    }
    return polygons.length > 0 ? { type: 'MultiPolygon', coordinates: polygons } : null;
  }

  return null;
}

function safeString(value: unknown, maxLen = 160): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function safePositiveNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Number(n.toFixed(4));
}

async function readResponseTextWithLimit(res: Response, maxBytes: number): Promise<string> {
  const declaredLen = Number(res.headers.get('content-length') ?? '');
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    throw new Error('WFS_RESPONSE_TOO_LARGE');
  }

  if (!res.body) {
    const text = await res.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) {
      throw new Error('WFS_RESPONSE_TOO_LARGE');
    }
    return text;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error('WFS_RESPONSE_TOO_LARGE');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8').decode(merged);
}

Deno.serve(async (req: Request): Promise<Response> => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    // Se ALLOWED_ORIGIN está definido e não houve correspondência, bloqueia preflight
    const allowedEnv = Deno.env.get('ALLOWED_ORIGIN')?.trim() ?? '';
    if (allowedEnv && !corsHeaders['Access-Control-Allow-Origin']) {
      return new Response(null, { status: 403, headers: { Vary: 'Origin' } });
    }
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse(
      { error: 'Método não permitido. Utilize POST.' },
      405,
      corsHeaders,
    );
  }

  // 1. Autenticação obrigatória via JWT Supabase
  const authHeader = req.headers.get('Authorization')?.trim() ?? '';
  if (!authHeader.toLowerCase().startsWith('bearer ') || authHeader.length <= 10) {
    return jsonResponse(
      { error: 'Autenticação necessária. Token Bearer ausente ou inválido.' },
      401,
      corsHeaders,
    );
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return jsonResponse(
      { error: 'Configuração de autenticação do servidor incompleta.' },
      500,
      corsHeaders,
    );
  }

  try {
    const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !userData?.user) {
      return jsonResponse(
        { error: 'Sessão inválida ou expirada. Faça login novamente.' },
        401,
        corsHeaders,
      );
    }
  } catch {
    return jsonResponse(
      { error: 'Falha ao validar credenciais do usuário.' },
      401,
      corsHeaders,
    );
  }

  // 2. Leitura e validação estrita do payload
  let payload: Record<string, unknown>;
  try {
    const rawText = await req.text();
    if (rawText.length > 2048) {
      return jsonResponse(
        { error: 'Requisição muito grande.' },
        400,
        corsHeaders,
      );
    }
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse(
        { error: 'Corpo JSON inválido.' },
        400,
        corsHeaders,
      );
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: 'Não foi possível interpretar o corpo da requisição como JSON.' },
      400,
      corsHeaders,
    );
  }

  // Anti-SSRF: nunca aceitar URL externa do cliente
  const rawCodigo = typeof payload.codigo_car === 'string' ? payload.codigo_car.trim() : '';
  if (!CAR_SP_STRICT_REGEX.test(rawCodigo)) {
    return jsonResponse(
      {
        error:
          'Código CAR-SP inválido. Use exatamente o formato SP-XXXXXXX-XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX (sem pontos ou caracteres especiais).',
      },
      400,
      corsHeaders,
    );
  }

  const codigoCar = rawCodigo.toUpperCase();

  // 3. Construção segura da URL WFS fixa (proteção contra SSRF e CQL injection)
  const wfsUrl = new URL(SICAR_WFS_URL);
  wfsUrl.searchParams.set('service', 'WFS');
  wfsUrl.searchParams.set('version', '1.0.0');
  wfsUrl.searchParams.set('request', 'GetFeature');
  wfsUrl.searchParams.set('typeName', SICAR_LAYER);
  wfsUrl.searchParams.set('outputFormat', 'application/json');
  wfsUrl.searchParams.set('srsName', 'EPSG:4326');
  wfsUrl.searchParams.set('maxFeatures', '1');
  wfsUrl.searchParams.set('cql_filter', `cod_imovel='${codigoCar}'`);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const upstreamRes = await fetch(wfsUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AgroControl-ERP-CAR-SP-Proxy/1.0',
      },
    });

    if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
      return jsonResponse(
        {
          error:
            'Redirecionamento inesperado bloqueado por segurança ao consultar o GeoServer público do SICAR-SP. Utilize a importação direta de GeoJSON/KML.',
        },
        502,
        corsHeaders,
      );
    }

    if (!upstreamRes.ok) {
      return jsonResponse(
        {
          error:
            'O servidor público do SICAR/GeoServer está temporariamente indisponível. Tente novamente em instantes ou importe o arquivo GeoJSON/KML baixado em consulta.car.gov.br.',
        },
        502,
        corsHeaders,
      );
    }

    const contentType = upstreamRes.headers.get('content-type') ?? '';
    if (!contentType.includes('json')) {
      return jsonResponse(
        {
          error:
            'Resposta inesperada do GeoServer público do SICAR (formato não JSON). Use a importação direta de GeoJSON/KML como alternativa.',
        },
        502,
        corsHeaders,
      );
    }

    const rawBody = await readResponseTextWithLimit(upstreamRes, MAX_WFS_RESPONSE_BYTES);
    const data = JSON.parse(rawBody) as {
      type?: string;
      features?: Array<{
        geometry?: unknown;
        properties?: Record<string, unknown>;
      }>;
    };

    const features = Array.isArray(data?.features) ? data.features : [];
    if (features.length === 0) {
      return jsonResponse(
        {
          error:
            'Imóvel não encontrado na camada pública do SICAR-SP para o código informado. Confira o código ou importe o arquivo KML/GeoJSON diretamente do portal consulta.car.gov.br.',
        },
        404,
        corsHeaders,
      );
    }

    const feature = features[0];
    const props = (feature.properties && typeof feature.properties === 'object'
      ? feature.properties
      : {}) as Record<string, unknown>;

    const geometry = sanitizeGeometry(feature.geometry);
    if (!geometry) {
      return jsonResponse(
        {
          error:
            'O registro foi localizado no SICAR-SP, mas a geometria retornada é inválida ou complexa demais para exibição.',
        },
        502,
        corsHeaders,
      );
    }

    const municipio = safeString(props.nom_municipio ?? props.municipio ?? props.nm_municip);
    const uf = safeString(props.cod_estado ?? props.uf, 2)?.toUpperCase() ?? 'SP';
    const areaHa = safePositiveNumber(props.num_area ?? props.area_ha ?? props.area);
    const situacao = safeString(props.ind_status ?? props.des_condic ?? props.situacao, 80);

    return jsonResponse(
      {
        codigo_car: codigoCar,
        municipio,
        uf,
        area_ha: areaHa,
        situacao,
        fonte: 'SICAR Nacional WFS (sicar:sicar_imoveis_sp)',
        poligono_geojson: geometry,
      },
      200,
      corsHeaders,
    );
  } catch (err) {
    if (err instanceof Error && err.message === 'WFS_RESPONSE_TOO_LARGE') {
      return jsonResponse(
        {
          error:
            'A resposta do SICAR-SP excedeu o limite de segurança (5 MB). Baixe e importe o arquivo GeoJSON/KML simplificado pelo portal consulta.car.gov.br ou DataGEO.',
        },
        502,
        corsHeaders,
      );
    }

    if (err instanceof Error && err.name === 'AbortError') {
      return jsonResponse(
        {
          error:
            'Tempo limite excedido (12s) ao consultar o GeoServer público do SICAR-SP. Você pode importar o arquivo GeoJSON/KML baixado do portal consulta.car.gov.br ou DataGEO.',
        },
        504,
        corsHeaders,
      );
    }

    return jsonResponse(
      {
        error:
          'Falha de conexão com o servidor público do SICAR-SP. Verifique a disponibilidade do serviço ou importe o arquivo GeoJSON/KML diretamente.',
      },
      502,
      corsHeaders,
    );
  } finally {
    clearTimeout(timeoutId);
  }
});
