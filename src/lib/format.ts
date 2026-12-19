const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCurrencyBRL(value: number | null | undefined): string {
  const safe = Number(value);
  if (!Number.isFinite(safe)) return 'R$ 0,00';
  return brlFormatter.format(safe);
}

export function formatNumber(value: number | null | undefined, decimals = 2): string {
  const safe = Number(value);
  if (!Number.isFinite(safe)) {
    return (0).toLocaleString('pt-BR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }
  return safe.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Formata uma data `YYYY-MM-DD` (sem deslocamento UTC) ou timestamp ISO/UTC completo (`...T...`)
 * convertido corretamente para a data local do usuário (evita virar o dia após 21h BRT).
 */
export function formatDateBR(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const raw = String(isoDate).trim();
  if (!raw) return '—';

  // Timestamps completos com hora/timezone: converte para o fuso local antes de formatar
  if (raw.includes('T') || (raw.includes(' ') && raw.includes(':'))) {
    const dt = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T'));
    if (!Number.isNaN(dt.getTime())) {
      const day = String(dt.getDate()).padStart(2, '0');
      const month = String(dt.getMonth() + 1).padStart(2, '0');
      const year = dt.getFullYear();
      return `${day}/${month}/${year}`;
    }
  }

  const datePart = raw.slice(0, 10);
  const parts = datePart.split('-');
  if (parts.length !== 3) return raw;
  const [year, month, day] = parts;
  if (!year || !month || !day) return raw;
  return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
}

/**
 * Formata um timestamp ISO/UTC para `DD/MM/YYYY HH:mm` no fuso horário local.
 */
export function formatTimestampBR(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return '—';
  const raw = String(isoTimestamp).trim();
  if (!raw) return '—';
  const dt = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T'));
  if (Number.isNaN(dt.getTime())) return formatDateBR(raw);
  const day = String(dt.getDate()).padStart(2, '0');
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const year = dt.getFullYear();
  const hours = String(dt.getHours()).padStart(2, '0');
  const minutes = String(dt.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

/**
 * Retorna a data local atual no formato `YYYY-MM-DD` sem conversão UTC.
 */
export function todayLocalISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Retorna o mês/ano local `YYYY-MM` atual.
 */
export function currentMonthISO(): string {
  return todayLocalISO().slice(0, 7);
}

/**
 * Soma dias a uma data `YYYY-MM-DD` de forma segura no fuso local.
 */
export function addDaysISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Escapa caracteres especiais HTML para prevenir XSS / HTML injection.
 */
export function escapeHtml(raw: string | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
