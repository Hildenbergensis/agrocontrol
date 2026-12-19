import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface QuotationItemRow {
  descricao: string;
  unidade: string;
  quantidade: number;
  valor_unitario: number;
}

interface StructuredQuotationPayload {
  cotacao_id?: string;
  to?: string;
  replyTo?: string;
  subject?: string;
  text?: string;
  /** Nota complementar opcional em texto plano (sempre escapada no servidor). */
  nota_complementar?: string;
  /** Campos estruturados usados apenas quando cotacao_id não é informado. */
  tipo?: 'cotacao' | 'pedido';
  numero_sequencial?: number;
  organizacao_nome?: string;
  fazenda_nome?: string | null;
  fornecedor_nome?: string;
  data_emissao?: string;
  validade_dias?: number;
  prazo_entrega?: string | null;
  condicao_pagamento?: string | null;
  observacoes?: string | null;
  contato_email?: string | null;
  contato_telefone?: string | null;
  itens?: QuotationItemRow[];
}

const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

const MAX_SUBJECT_LENGTH = 200;
const MAX_EMAIL_LENGTH = 254;
const MAX_TEXT_LENGTH = 20_000;
const RESEND_TIMEOUT_MS = 10_000;

function getCorsHeaders(req: Request): Record<string, string> {
  const configuredOrigin = Deno.env.get('ALLOWED_ORIGIN')?.trim();
  const requestOrigin = req.headers.get('origin')?.trim() || '';

  let allowOrigin = '*';
  if (configuredOrigin && configuredOrigin !== '*') {
    const allowedList = configuredOrigin
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);
    if (allowedList.includes(requestOrigin)) {
      allowOrigin = requestOrigin;
    } else if (allowedList.length > 0) {
      allowOrigin = allowedList[0];
    }
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function containsHeaderInjection(value: string): boolean {
  if (/[\r\n\0]/.test(value)) return true;
  if (/%0[ad]/i.test(value)) return true;
  try {
    const decoded = decodeURIComponent(value);
    if (/[\r\n\0]/.test(decoded)) return true;
  } catch {
    // Se não for uma sequência URI válida, ainda bloqueamos literais acima.
  }
  return false;
}

function isValidStrictEmail(email: string): boolean {
  if (!email || email.length > MAX_EMAIL_LENGTH) return false;
  if (containsHeaderInjection(email)) return false;
  return EMAIL_REGEX.test(email);
}

function escapeHtml(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeNum(value));
}

function formatQty(value: number): string {
  return safeNum(value).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDateBR(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const datePart = String(isoDate).slice(0, 10);
  const parts = datePart.split('-');
  if (parts.length !== 3) return String(isoDate);
  const [y, m, d] = parts;
  return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
}

function buildSafeEmailFromStructured(input: {
  tipo: 'cotacao' | 'pedido';
  numeroSequencial: number;
  organizacaoNome: string;
  fazendaNome?: string | null;
  fornecedorNome: string;
  dataEmissao: string;
  validadeDias?: number | null;
  prazoEntrega?: string | null;
  condicaoPagamento?: string | null;
  observacoes?: string | null;
  notaComplementar?: string | null;
  contatoEmail?: string | null;
  contatoTelefone?: string | null;
  itens: QuotationItemRow[];
}): { defaultSubject: string; text: string; html: string } {
  const docLabel = input.tipo === 'pedido' ? 'Pedido de Compra' : 'Solicitação de Cotação';
  const numFmt = String(input.numeroSequencial || 1).padStart(4, '0');
  const defaultSubject = `${docLabel} #${numFmt} — ${input.organizacaoNome}`;

  const total = input.itens.reduce(
    (acc, item) => acc + safeNum(item.quantidade) * safeNum(item.valor_unitario),
    0,
  );
  const showPrices = input.itens.some((i) => safeNum(i.valor_unitario) > 0);

  const lines = input.itens
    .map((item, idx) => {
      const qtd = formatQty(item.quantidade);
      const subtotal = safeNum(item.quantidade) * safeNum(item.valor_unitario);
      const pricePart = showPrices
        ? ` | Unit.: ${formatBRL(item.valor_unitario)} | Subtotal: ${formatBRL(subtotal)}`
        : '';
      return `${idx + 1}. ${item.descricao} — ${qtd} ${item.unidade}${pricePart}`;
    })
    .join('\n');

  const text = [
    `Olá, ${input.fornecedorNome}.`,
    ``,
    `Segue ${docLabel.toLowerCase()} #${numFmt} emitida por ${input.organizacaoNome}${input.fazendaNome ? ` (${input.fazendaNome})` : ''}.`,
    `Data de emissão: ${formatDateBR(input.dataEmissao)}`,
    input.validadeDias ? `Validade: ${input.validadeDias} dia(s)` : null,
    input.prazoEntrega ? `Prazo de entrega desejado: ${input.prazoEntrega}` : null,
    input.condicaoPagamento ? `Condição de pagamento: ${input.condicaoPagamento}` : null,
    ``,
    `ITENS:`,
    lines || '(Nenhum item informado)',
    showPrices ? `\nTotal estimado: ${formatBRL(total)}` : null,
    input.observacoes ? `\nObservações:\n${input.observacoes}` : null,
    input.notaComplementar ? `\nMensagem adicional:\n${input.notaComplementar}` : null,
    ``,
    `Agradecemos o retorno.`,
    `${input.organizacaoNome}`,
    input.contatoTelefone ? `Telefone: ${input.contatoTelefone}` : null,
    input.contatoEmail ? `E-mail: ${input.contatoEmail}` : null,
  ]
    .filter((l): l is string => l !== null)
    .join('\n');

  const rowsHtml = input.itens
    .map((item) => {
      const subtotal = safeNum(item.quantidade) * safeNum(item.valor_unitario);
      return `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#0f172a;">${escapeHtml(item.descricao)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;color:#334155;">${escapeHtml(formatQty(item.quantidade))} ${escapeHtml(item.unidade)}</td>
          ${
            showPrices
              ? `<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;color:#334155;">${escapeHtml(formatBRL(item.valor_unitario))}</td>
                 <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;color:#0f172a;">${escapeHtml(formatBRL(subtotal))}</td>`
              : ''
          }
        </tr>`;
    })
    .join('');

  const colSpan = showPrices ? 4 : 2;
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:16px;background:#f8fafc;">
<div style="font-family:Inter,Arial,sans-serif;max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
  <div style="background:#15803d;color:#ffffff;padding:20px 24px;">
    <h1 style="margin:0;font-size:20px;font-weight:700;">${escapeHtml(docLabel)} #${escapeHtml(numFmt)}</h1>
    <p style="margin:4px 0 0;font-size:13px;opacity:0.9;">${escapeHtml(input.organizacaoNome)}${input.fazendaNome ? ` &bull; ${escapeHtml(input.fazendaNome)}` : ''}</p>
  </div>
  <div style="padding:20px 24px;color:#334155;font-size:14px;line-height:1.5;">
    <p style="margin:0 0 12px;">Olá, <strong>${escapeHtml(input.fornecedorNome)}</strong>.</p>
    <p style="margin:0 0 16px;">Encaminhamos os itens referentes a ${escapeHtml(docLabel.toLowerCase())}:</p>
    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;margin-bottom:16px;font-size:13px;">
      <div><strong>Emissão:</strong> ${escapeHtml(formatDateBR(input.dataEmissao))}</div>
      ${input.validadeDias ? `<div><strong>Validade:</strong> ${escapeHtml(input.validadeDias)} dia(s)</div>` : ''}
      ${input.prazoEntrega ? `<div><strong>Prazo de entrega:</strong> ${escapeHtml(input.prazoEntrega)}</div>` : ''}
      ${input.condicaoPagamento ? `<div><strong>Condição de pagamento:</strong> ${escapeHtml(input.condicaoPagamento)}</div>` : ''}
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px;">
      <thead>
        <tr style="background:#f0fdf4;color:#14532d;">
          <th style="padding:8px 10px;text-align:left;border-bottom:2px solid #bbf7d0;">Item</th>
          <th style="padding:8px 10px;text-align:right;border-bottom:2px solid #bbf7d0;">Qtd.</th>
          ${
            showPrices
              ? `<th style="padding:8px 10px;text-align:right;border-bottom:2px solid #bbf7d0;">Unitário</th>
                 <th style="padding:8px 10px;text-align:right;border-bottom:2px solid #bbf7d0;">Subtotal</th>`
              : ''
          }
        </tr>
      </thead>
      <tbody>
        ${rowsHtml || `<tr><td colspan="${colSpan}" style="padding:12px;text-align:center;color:#64748b;">Nenhum item listado</td></tr>`}
      </tbody>
    </table>
    ${showPrices ? `<p style="text-align:right;font-size:15px;font-weight:700;color:#14532d;margin:0 0 16px;">Total estimado: ${escapeHtml(formatBRL(total))}</p>` : ''}
    ${input.observacoes ? `<div style="background:#fdf8f3;border:1px solid #faeedf;border-radius:8px;padding:12px;margin-bottom:16px;"><strong>Observações:</strong><br/>${escapeHtml(input.observacoes).replace(/\r?\n/g, '<br/>')}</div>` : ''}
    ${input.notaComplementar ? `<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px;margin-bottom:16px;"><strong>Mensagem adicional:</strong><br/>${escapeHtml(input.notaComplementar).replace(/\r?\n/g, '<br/>')}</div>` : ''}
    <p style="margin:16px 0 0;font-size:13px;color:#475569;">
      Atenciosamente,<br/>
      <strong>${escapeHtml(input.organizacaoNome)}</strong>
      ${input.contatoTelefone ? `<br/>Tel.: ${escapeHtml(input.contatoTelefone)}` : ''}
      ${input.contatoEmail ? `<br/>E-mail: ${escapeHtml(input.contatoEmail)}` : ''}
    </p>
  </div>
</div>
</body>
</html>`;

  return { defaultSubject, text, html };
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (req: Request) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Método não permitido. Use POST.' }, 405, corsHeaders);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return jsonResponse(
      { ok: false, error: 'Configuração interna do Supabase ausente no servidor.' },
      500,
      corsHeaders,
    );
  }

  // 1. Autenticação obrigatória via JWT
  const authHeader = req.headers.get('Authorization')?.trim() || '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return jsonResponse(
      { ok: false, error: 'Token de autenticação ausente ou inválido.' },
      401,
      corsHeaders,
    );
  }

  const jwt = authHeader.slice(7).trim();
  if (!jwt) {
    return jsonResponse(
      { ok: false, error: 'Token de autenticação ausente ou inválido.' },
      401,
      corsHeaders,
    );
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user },
    error: authError,
  } = await userClient.auth.getUser(jwt);

  if (authError || !user) {
    return jsonResponse(
      { ok: false, error: 'Sessão inválida ou expirada. Faça login novamente.' },
      401,
      corsHeaders,
    );
  }

  // 2. Parse seguro do payload JSON
  let payload: StructuredQuotationPayload;
  try {
    payload = (await req.json()) as StructuredQuotationPayload;
  } catch {
    return jsonResponse({ ok: false, error: 'Corpo JSON inválido.' }, 400, corsHeaders);
  }

  if (!payload || typeof payload !== 'object') {
    return jsonResponse({ ok: false, error: 'Payload inválido.' }, 400, corsHeaders);
  }

  const toEmail = typeof payload.to === 'string' ? payload.to.trim() : '';
  const replyToEmail = typeof payload.replyTo === 'string' ? payload.replyTo.trim() : '';
  const requestedSubject = typeof payload.subject === 'string' ? payload.subject.trim() : '';
  const notaComplementar =
    typeof payload.nota_complementar === 'string'
      ? payload.nota_complementar.trim().slice(0, MAX_TEXT_LENGTH)
      : '';
  const customText =
    typeof payload.text === 'string' ? payload.text.trim().slice(0, MAX_TEXT_LENGTH) : '';

  // 3. Validação estrita anti Header Injection e formato de e-mail
  if (!isValidStrictEmail(toEmail)) {
    return jsonResponse(
      { ok: false, error: 'Endereço de e-mail do destinatário inválido.' },
      400,
      corsHeaders,
    );
  }

  if (replyToEmail && !isValidStrictEmail(replyToEmail)) {
    return jsonResponse(
      { ok: false, error: 'Endereço de e-mail de resposta (replyTo) inválido.' },
      400,
      corsHeaders,
    );
  }

  if (requestedSubject) {
    if (containsHeaderInjection(requestedSubject)) {
      return jsonResponse(
        { ok: false, error: 'Assunto contém caracteres não permitidos (Header Injection bloqueado).' },
        400,
        corsHeaders,
      );
    }
    if (requestedSubject.length > MAX_SUBJECT_LENGTH) {
      return jsonResponse(
        { ok: false, error: `Assunto excede o limite de ${MAX_SUBJECT_LENGTH} caracteres.` },
        400,
        corsHeaders,
      );
    }
  }

  // 4. Reconstrução segura no servidor + verificação de organização/RLS
  const cotacaoId = typeof payload.cotacao_id === 'string' ? payload.cotacao_id.trim() : '';
  let cotacaoDb: {
    id: string;
    organizacao_id: string;
    numero_sequencial: number;
    tipo: 'cotacao' | 'pedido';
    status: string;
    fazenda_id: string | null;
    fornecedor_id: string;
    data_emissao: string;
    validade_dias: number;
    prazo_entrega: string | null;
    condicao_pagamento: string | null;
    observacoes: string | null;
  } | null = null;

  let emailContent: { defaultSubject: string; text: string; html: string };
  let effectiveReplyTo = replyToEmail;

  if (cotacaoId) {
    if (!isUuid(cotacaoId)) {
      return jsonResponse({ ok: false, error: 'Identificador cotacao_id inválido.' }, 400, corsHeaders);
    }

    // Consulta usando o client do usuário autenticado (RLS garantida)
    const { data: cotacao, error: cotErr } = await userClient
      .from('cotacoes')
      .select(
        'id, organizacao_id, numero_sequencial, tipo, status, fazenda_id, fornecedor_id, data_emissao, validade_dias, prazo_entrega, condicao_pagamento, observacoes',
      )
      .eq('id', cotacaoId)
      .maybeSingle();

    if (cotErr) {
      return jsonResponse(
        { ok: false, error: 'Erro ao validar a cotação solicitada.' },
        500,
        corsHeaders,
      );
    }

    if (!cotacao) {
      return jsonResponse(
        { ok: false, error: 'Cotação não encontrada ou acesso negado.' },
        404,
        corsHeaders,
      );
    }

    // Verificação explícita de vínculo na organização dona da cotação
    const { data: membro, error: membroErr } = await userClient
      .from('membros_organizacao')
      .select('id, papel')
      .eq('organizacao_id', cotacao.organizacao_id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (membroErr || !membro) {
      return jsonResponse(
        { ok: false, error: 'Usuário não pertence à organização desta cotação.' },
        403,
        corsHeaders,
      );
    }

    if (membro.papel !== 'admin' && membro.papel !== 'gestor') {
      return jsonResponse(
        { ok: false, error: 'Apenas administradores ou gestores podem enviar cotações/pedidos.' },
        403,
        corsHeaders,
      );
    }

    const [orgRes, fazRes, fornRes, itensRes] = await Promise.all([
      userClient
        .from('organizacoes')
        .select('nome, email_contato, telefone')
        .eq('id', cotacao.organizacao_id)
        .single(),
      cotacao.fazenda_id
        ? userClient.from('fazendas').select('nome').eq('id', cotacao.fazenda_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      userClient
        .from('fornecedores')
        .select('nome_razao_social, nome_fantasia')
        .eq('id', cotacao.fornecedor_id)
        .maybeSingle(),
      userClient
        .from('cotacao_itens')
        .select('descricao, unidade, quantidade, valor_unitario')
        .eq('cotacao_id', cotacao.id)
        .eq('organizacao_id', cotacao.organizacao_id),
    ]);

    const orgNome = orgRes.data?.nome || 'Produtor Rural';
    const fornNome =
      fornRes.data?.nome_fantasia || fornRes.data?.nome_razao_social || 'Fornecedor';
    const contatoEmail = orgRes.data?.email_contato || null;

    if (!effectiveReplyTo && contatoEmail && isValidStrictEmail(contatoEmail)) {
      effectiveReplyTo = contatoEmail;
    }

    cotacaoDb = {
      ...cotacao,
      tipo: cotacao.tipo === 'pedido' ? 'pedido' : 'cotacao',
    };

    emailContent = buildSafeEmailFromStructured({
      tipo: cotacaoDb.tipo,
      numeroSequencial: cotacaoDb.numero_sequencial,
      organizacaoNome: orgNome,
      fazendaNome: fazRes.data?.nome || null,
      fornecedorNome: fornNome,
      dataEmissao: cotacaoDb.data_emissao,
      validadeDias: cotacaoDb.validade_dias,
      prazoEntrega: cotacaoDb.prazo_entrega,
      condicaoPagamento: cotacaoDb.condicao_pagamento,
      observacoes: cotacaoDb.observacoes,
      notaComplementar: notaComplementar || null,
      contatoEmail,
      contatoTelefone: orgRes.data?.telefone || null,
      itens: (itensRes.data ?? []) as QuotationItemRow[],
    });
  } else {
    // Fallback estruturado (nunca aceita HTML cru do cliente)
    const itensSeguros = Array.isArray(payload.itens)
      ? payload.itens.slice(0, 100).map((it) => ({
          descricao: String(it?.descricao ?? '').slice(0, 200),
          unidade: String(it?.unidade ?? 'un').slice(0, 20),
          quantidade: safeNum(it?.quantidade),
          valor_unitario: safeNum(it?.valor_unitario),
        }))
      : [];

    emailContent = buildSafeEmailFromStructured({
      tipo: payload.tipo === 'pedido' ? 'pedido' : 'cotacao',
      numeroSequencial: Math.max(1, Math.floor(safeNum(payload.numero_sequencial) || 1)),
      organizacaoNome: String(payload.organizacao_nome ?? 'AgroControl ERP').slice(0, 120),
      fazendaNome: payload.fazenda_nome ? String(payload.fazenda_nome).slice(0, 120) : null,
      fornecedorNome: String(payload.fornecedor_nome ?? 'Fornecedor').slice(0, 120),
      dataEmissao: String(payload.data_emissao ?? new Date().toISOString().slice(0, 10)),
      validadeDias: payload.validade_dias ? safeNum(payload.validade_dias) : null,
      prazoEntrega: payload.prazo_entrega ? String(payload.prazo_entrega).slice(0, 120) : null,
      condicaoPagamento: payload.condicao_pagamento
        ? String(payload.condicao_pagamento).slice(0, 120)
        : null,
      observacoes: payload.observacoes ? String(payload.observacoes).slice(0, 2000) : null,
      notaComplementar: notaComplementar || null,
      contatoEmail: payload.contato_email ? String(payload.contato_email).slice(0, 200) : null,
      contatoTelefone: payload.contato_telefone
        ? String(payload.contato_telefone).slice(0, 60)
        : null,
      itens: itensSeguros,
    });
  }

  const finalSubject = (requestedSubject || emailContent.defaultSubject).slice(0, MAX_SUBJECT_LENGTH);
  if (containsHeaderInjection(finalSubject)) {
    return jsonResponse(
      { ok: false, error: 'Assunto final contém caracteres não permitidos.' },
      400,
      corsHeaders,
    );
  }

  const finalText = customText || emailContent.text;

  // 5. Verificação de configuração do provedor Resend
  const resendApiKey = Deno.env.get('RESEND_API_KEY')?.trim();
  const mailFrom = Deno.env.get('MAIL_FROM')?.trim();

  if (!resendApiKey) {
    return jsonResponse(
      {
        ok: false,
        configured: false,
        error:
          'RESEND_API_KEY não configurada no servidor. Utilize "Abrir no Meu E-mail (mailto:)" ou "Copiar Texto Padronizado".',
      },
      503,
      corsHeaders,
    );
  }

  if (!mailFrom || containsHeaderInjection(mailFrom)) {
    return jsonResponse(
      {
        ok: false,
        configured: false,
        error:
          'MAIL_FROM não configurado ou inválido no servidor. Configure um remetente verificado na Resend.',
      },
      503,
      corsHeaders,
    );
  }

  // 6. Envio via Resend API com timeout AbortController de 10s
  const resendPayload: Record<string, unknown> = {
    from: mailFrom,
    to: [toEmail],
    subject: finalSubject,
    html: emailContent.html,
    text: finalText,
  };
  if (effectiveReplyTo) {
    resendPayload.reply_to = effectiveReplyTo;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);

  let resendRes: Response;
  try {
    resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(resendPayload),
      signal: controller.signal,
    });
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return jsonResponse(
      {
        ok: false,
        error: isAbort
          ? 'Tempo limite excedido ao contatar o provedor de e-mail (10s).'
          : 'Erro de rede ao enviar e-mail pelo servidor.',
      },
      504,
      corsHeaders,
    );
  } finally {
    clearTimeout(timer);
  }

  let resendData: { id?: string; message?: string; name?: string } = {};
  try {
    resendData = (await resendRes.json()) as { id?: string; message?: string; name?: string };
  } catch {
    // Mantém objeto vazio
  }

  if (!resendRes.ok) {
    return jsonResponse(
      {
        ok: false,
        error: resendData.message || `Falha no envio pela Resend (HTTP ${resendRes.status}).`,
      },
      502,
      corsHeaders,
    );
  }

  // 7. Atualizar banco somente após sucesso no envio
  let updatedStatus: string | undefined;
  if (cotacaoDb) {
    const nextStatus = cotacaoDb.status === 'rascunho' ? 'enviada' : cotacaoDb.status;
    updatedStatus = nextStatus;

    const { error: updErr } = await userClient
      .from('cotacoes')
      .update({
        email_destinatario: toEmail,
        email_enviado_em: new Date().toISOString(),
        assunto_email: finalSubject,
        corpo_email: finalText,
        status: nextStatus,
      })
      .eq('id', cotacaoDb.id)
      .eq('organizacao_id', cotacaoDb.organizacao_id);

    if (updErr) {
      return jsonResponse(
        {
          ok: true,
          warning: 'E-mail enviado, mas houve falha ao registrar o histórico na cotação.',
          id: resendData.id ?? null,
          message: `E-mail enviado para ${toEmail}.`,
        },
        200,
        corsHeaders,
      );
    }
  }

  return jsonResponse(
    {
      ok: true,
      configured: true,
      id: resendData.id ?? null,
      status: updatedStatus,
      message: `E-mail enviado com sucesso para ${toEmail}.`,
    },
    200,
    corsHeaders,
  );
});
