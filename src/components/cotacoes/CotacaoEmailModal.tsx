import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Mail,
  Printer,
  RotateCcw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import type { Cotacao, CotacaoItem } from '../../types/erp';
import { useErp } from '../../contexts/ErpContext';
import { buildQuotationEmailContent } from '../../lib/calculations';
import { formatCurrencyBRL, formatDateBR, formatNumber } from '../../lib/format';
import { Badge, Button, Input, Modal, Textarea } from '../ui';
import { formatCotacaoNumero, isValidEmailClient } from './cotacoesMeta';

export interface CotacaoEmailModalProps {
  open: boolean;
  onClose: () => void;
  cotacao: Cotacao | null;
  itens: CotacaoItem[];
}

export function CotacaoEmailModal({ open, onClose, cotacao, itens }: CotacaoEmailModalProps) {
  const { organizacao, fazendas, fornecedores, isDemoMode, enviarEmailCotacao, addToast } =
    useErp();

  const [destinatario, setDestinatario] = useState<string>('');
  const [assuntoEditado, setAssuntoEditado] = useState<string>('');
  const [textoComplementar, setTextoComplementar] = useState<string>('');
  const [previewMode, setPreviewMode] = useState<'html' | 'texto'>('html');
  const [sending, setSending] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const fornecedor = useMemo(
    () => (cotacao ? fornecedores.find((f) => f.id === cotacao.fornecedor_id) ?? null : null),
    [cotacao, fornecedores],
  );

  const fazenda = useMemo(
    () =>
      cotacao?.fazenda_id
        ? fazendas.find((f) => f.id === cotacao.fazenda_id) ?? null
        : null,
    [cotacao, fazendas],
  );

  const emailData = useMemo(() => {
    if (!cotacao) return null;
    const obsCombinada = [cotacao.observacoes?.trim(), textoComplementar.trim()]
      .filter(Boolean)
      .join('\n\n');

    return buildQuotationEmailContent({
      numeroSequencial: cotacao.numero_sequencial,
      tipo: cotacao.tipo,
      organizacaoNome: organizacao?.nome || 'Produtor Rural',
      fazendaNome: fazenda?.nome ?? null,
      fornecedorNome:
        fornecedor?.nome_fantasia || fornecedor?.nome_razao_social || 'Fornecedor',
      dataEmissao: cotacao.data_emissao,
      validadeDias: cotacao.validade_dias,
      prazoEntrega: cotacao.prazo_entrega,
      condicaoPagamento: cotacao.condicao_pagamento,
      observacoes: obsCombinada || null,
      contatoEmail: organizacao?.email_contato ?? null,
      contatoTelefone: organizacao?.telefone ?? null,
      itens: itens.map((it) => ({
        descricao: it.descricao,
        unidade: it.unidade,
        quantidade: it.quantidade,
        valor_unitario: it.valor_unitario,
      })),
    });
  }, [cotacao, itens, organizacao, fazenda, fornecedor, textoComplementar]);

  const prevOpenRef = useRef<boolean>(false);
  const prevCotacaoIdRef = useRef<string | null>(null);

  useEffect(() => {
    const currentId = cotacao?.id ?? null;
    const justOpened = open && !prevOpenRef.current;
    const switchedRecord = open && currentId !== prevCotacaoIdRef.current;

    prevOpenRef.current = open;
    prevCotacaoIdRef.current = currentId;

    if (!justOpened && !switchedRecord) return;
    if (!cotacao) return;

    setServerError(null);
    setCopied(false);
    setPreviewMode('html');
    setDestinatario(cotacao.email_destinatario ?? fornecedor?.email ?? '');
    setTextoComplementar('');
    const docTitle = cotacao.tipo === 'pedido' ? 'Pedido de Compra' : 'Solicitação de Cotação';
    const defaultSubject = `${docTitle} #${String(cotacao.numero_sequencial).padStart(4, '0')} — ${organizacao?.nome || 'Produtor Rural'}`;
    setAssuntoEditado(cotacao.assunto_email || defaultSubject);
  }, [open, cotacao, fornecedor?.email, organizacao?.nome]);

  if (!cotacao || !emailData) return null;

  const effectiveSubject = (assuntoEditado || emailData.assunto).trim();
  const destTrimmed = destinatario.trim();
  const emailValido = isValidEmailClient(destTrimmed);

  // Documento HTML completo seguro para o iframe com sandbox=""
  const iframeSrcDoc = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  body { margin: 0; padding: 14px; background: #f8fafc; font-family: Inter, Arial, sans-serif; }
</style>
</head>
<body>${emailData.htmlSeguro}</body>
</html>`;

  const mailtoHref = (() => {
    const safeTo = emailValido ? encodeURIComponent(destTrimmed) : '';
    const safeSub = encodeURIComponent(effectiveSubject.replace(/[\r\n]+/g, ' '));
    const safeBody = encodeURIComponent(emailData.textoPlano.slice(0, 1800));
    return `mailto:${safeTo}?subject=${safeSub}&body=${safeBody}`;
  })();

  const handleCopyText = async () => {
    const fullText = `Assunto: ${effectiveSubject}\n\n${emailData.textoPlano}`;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(fullText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = fullText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      addToast({
        type: 'success',
        title: 'Texto padronizado copiado',
        description: 'Cole diretamente no WhatsApp ou no seu aplicativo de e-mail.',
      });
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      addToast({
        type: 'error',
        title: 'Não foi possível copiar automaticamente',
        description: 'Selecione o texto na aba "Texto Plano" e copie manualmente.',
      });
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleSendServer = async () => {
    setServerError(null);
    if (!emailValido) {
      setServerError('Informe um e-mail de destino válido antes de enviar.');
      return;
    }
    if (/[\r\n]/.test(effectiveSubject)) {
      setServerError('O assunto contém quebras de linha não permitidas.');
      return;
    }

    setSending(true);
    try {
      const notaTrimmed = textoComplementar.trim();
      const res = await enviarEmailCotacao({
        cotacao_id: cotacao.id,
        destinatario: destTrimmed,
        assunto: effectiveSubject,
        html: emailData.htmlSeguro,
        texto: emailData.textoPlano,
        ...(notaTrimmed ? { nota_complementar: notaTrimmed } : {}),
      });

      addToast({
        type: res.modo === 'simulado' ? 'info' : 'success',
        title: res.modo === 'simulado' ? 'E-mail simulado (Modo Demo)' : 'E-mail enviado!',
        description: res.mensagem,
      });
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível enviar pelo servidor no momento.';
      setServerError(msg);
      addToast({
        type: 'warning',
        title: 'Falha no envio via servidor',
        description: 'Você pode usar "Abrir no Meu E-mail (mailto:)" ou "Copiar Texto".',
      });
    } finally {
      setSending(false);
    }
  };

  const total = itens.reduce(
    (acc, it) => acc + Number(it.quantidade || 0) * Number(it.valor_unitario || 0),
    0,
  );
  const docLabel = cotacao.tipo === 'pedido' ? 'Pedido de Compra' : 'Solicitação de Cotação';

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        size="2xl"
        title={`Enviar ${docLabel} ${formatCotacaoNumero(cotacao.numero_sequencial)}`}
        subtitle={`Fornecedor: ${fornecedor?.nome_fantasia || fornecedor?.nome_razao_social || '—'}`}
        footer={
          <div className="flex flex-wrap items-center gap-2 w-full justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={mailtoHref}
                className="inline-flex items-center justify-center min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg gap-1.5 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Abrir no Meu E-mail (mailto:)
              </a>
              <Button
                type="button"
                variant="outline"
                size="sm"
                icon={copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                onClick={handleCopyText}
              >
                {copied ? 'Copiado!' : 'Copiar Texto Padronizado'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                icon={<Printer className="h-3.5 w-3.5" />}
                onClick={handlePrint}
              >
                Imprimir / Salvar PDF
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onClose} disabled={sending}>
                Fechar
              </Button>
              <Button
                type="button"
                size="sm"
                loading={sending}
                disabled={!emailValido}
                icon={<Send className="h-4 w-4" />}
                onClick={handleSendServer}
              >
                Enviar E-mail via Servidor
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {isDemoMode && (
            <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
              <Mail className="h-4 w-4 shrink-0 text-sky-700" />
              <span>
                <strong>Modo Demonstração:</strong> o botão &ldquo;Enviar E-mail via Servidor&rdquo;
                registra o envio simulado localmente. Você também pode testar{' '}
                <em>mailto:</em>, copiar o texto ou imprimir/salvar PDF.
              </span>
            </div>
          )}

          {serverError && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs sm:text-sm text-amber-900 space-y-1">
              <div className="flex items-start gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <span>Envio pelo servidor indisponível</span>
              </div>
              <p className="text-xs text-amber-800 pl-6">{serverError}</p>
              <p className="text-xs text-amber-800 pl-6">
                Use as alternativas imediatas no rodapé: <strong>Abrir no Meu E-mail (mailto:)</strong>,{' '}
                <strong>Copiar Texto Padronizado</strong> ou <strong>Imprimir / Salvar PDF</strong>.
              </p>
            </div>
          )}

          {!fornecedor?.email && !destTrimmed && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Este fornecedor não possui e-mail cadastrado. Digite o endereço de destino abaixo.
              </span>
            </div>
          )}

          {/* Campos editáveis */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="E-mail de Destino *"
              type="email"
              placeholder="vendas@fornecedor.com.br"
              value={destinatario}
              onChange={(e) => setDestinatario(e.target.value)}
              error={destTrimmed && !emailValido ? 'Endereço de e-mail inválido.' : undefined}
            />
            <div className="flex items-end gap-1.5">
              <Input
                label="Assunto"
                value={assuntoEditado}
                onChange={(e) => setAssuntoEditado(e.target.value)}
              />
              <button
                type="button"
                title="Restaurar assunto padrão"
                onClick={() => setAssuntoEditado(emailData.assunto)}
                className="mb-0.5 inline-flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 transition-colors"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>

          <Textarea
            label="Texto Complementar (opcional)"
            placeholder="Ex: Favor confirmar se consegue entregar ainda esta semana na entrada principal do sítio."
            value={textoComplementar}
            onChange={(e) => setTextoComplementar(e.target.value)}
            rows={2}
          />

          {/* Pré-visualização */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Pré-visualização do E-mail
                </span>
                <Badge variant="green">
                  <ShieldCheck className="h-3 w-3" />
                  HTML Protegido
                </Badge>
              </div>

              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewMode('html')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    previewMode === 'html'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Visual
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('texto')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    previewMode === 'texto'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Texto Plano
                </button>
              </div>
            </div>

            {previewMode === 'html' ? (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                <iframe
                  title={`Pré-visualização ${docLabel} ${formatCotacaoNumero(cotacao.numero_sequencial)}`}
                  sandbox=""
                  srcDoc={iframeSrcDoc}
                  className="w-full h-[360px] sm:h-[400px] border-0 bg-slate-50"
                />
              </div>
            ) : (
              <pre className="whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:text-sm font-mono text-slate-800 max-h-[380px] overflow-y-auto">
                {`Assunto: ${effectiveSubject}\n\n${emailData.textoPlano}`}
              </pre>
            )}
          </div>
        </div>
      </Modal>

      {/* Área dedicada de impressão via React JSX puro (zero XSS / sem window.open) */}
      {open && (
        <>
          <style>{`
            @media print {
              body * { visibility: hidden !important; }
              #cotacao-print-area, #cotacao-print-area * { visibility: visible !important; }
              #cotacao-print-area {
                position: fixed !important;
                left: 0 !important;
                top: 0 !important;
                width: 100% !important;
                padding: 24px !important;
                background: #ffffff !important;
                z-index: 99999 !important;
              }
            }
          `}</style>
          <div id="cotacao-print-area" className="hidden print:block text-slate-900">
            <div className="border-b-2 border-agro-700 pb-4 mb-4 flex items-start justify-between">
              <div>
                <h1 className="text-xl font-bold text-agro-900">
                  {docLabel} {formatCotacaoNumero(cotacao.numero_sequencial)}
                </h1>
                <p className="text-sm text-slate-600">
                  {organizacao?.nome || 'Produtor Rural'}
                  {fazenda?.nome ? ` • ${fazenda.nome}` : ''}
                </p>
              </div>
              <div className="text-right text-xs text-slate-600">
                <div>Emissão: {formatDateBR(cotacao.data_emissao)}</div>
                <div>Validade: {cotacao.validade_dias} dia(s)</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3 mb-4">
              <div>
                <strong>Fornecedor:</strong>{' '}
                {fornecedor?.nome_fantasia || fornecedor?.nome_razao_social || '—'}
              </div>
              <div>
                <strong>E-mail:</strong> {destTrimmed || '—'}
              </div>
              <div>
                <strong>Prazo de entrega:</strong> {cotacao.prazo_entrega || 'A combinar'}
              </div>
              <div>
                <strong>Pagamento:</strong> {cotacao.condicao_pagamento || 'A combinar'}
              </div>
            </div>

            <table className="w-full text-xs border-collapse mb-4">
              <thead>
                <tr className="bg-agro-50 text-agro-900 border-b-2 border-agro-200">
                  <th className="py-2 px-2 text-left">Item</th>
                  <th className="py-2 px-2 text-right">Qtd.</th>
                  <th className="py-2 px-2 text-right">Unitário</th>
                  <th className="py-2 px-2 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {itens.map((it) => (
                  <tr key={it.id} className="border-b border-slate-200">
                    <td className="py-2 px-2">{it.descricao}</td>
                    <td className="py-2 px-2 text-right">
                      {formatNumber(it.quantidade, 2)} {it.unidade}
                    </td>
                    <td className="py-2 px-2 text-right">{formatCurrencyBRL(it.valor_unitario)}</td>
                    <td className="py-2 px-2 text-right font-semibold">
                      {formatCurrencyBRL(it.quantidade * it.valor_unitario)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="text-right text-sm font-bold text-agro-900 mb-4">
              Total Estimado: {formatCurrencyBRL(total)}
            </div>

            {(cotacao.observacoes || textoComplementar) && (
              <div className="text-xs border border-slate-200 rounded-lg p-3 mb-4 whitespace-pre-line">
                <strong>Observações:</strong>
                {'\n'}
                {[cotacao.observacoes?.trim(), textoComplementar.trim()]
                  .filter(Boolean)
                  .join('\n\n')}
              </div>
            )}

            <div className="text-xs text-slate-600 pt-4 border-t border-slate-200">
              {organizacao?.nome || 'Produtor Rural'}
              {organizacao?.telefone ? ` • Tel.: ${organizacao.telefone}` : ''}
              {organizacao?.email_contato ? ` • ${organizacao.email_contato}` : ''}
            </div>
          </div>
        </>
      )}
    </>
  );
}
