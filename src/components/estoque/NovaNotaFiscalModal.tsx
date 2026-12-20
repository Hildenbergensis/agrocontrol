import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileCode2,
  FileText,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CentroCustoTipo, NotaFiscalEntradaItemInput } from '../../types/erp';
import { useErp } from '../../contexts/ErpContext';
import { calcularCustoMedioPonderado } from '../../lib/calculations';
import {
  addDaysISO,
  formatCurrencyBRL,
  formatNumber,
  generateUuid,
  todayLocalISO,
} from '../../lib/format';
import {
  formatCpfCnpj,
  onlyDigits,
  parseNfeXml,
  type ParsedNfeXml,
} from '../../lib/nfeXmlParser';
import { Badge, Button, Input, Modal, Select, Textarea } from '../ui';

interface DraftNfItem {
  key: string;
  insumo_id: string;
  quantidade: string;
  valor_unitario: string;
  lote_fabricante: string;
  validade: string;
  xmlDescricao?: string;
  xmlUnidade?: string;
}

interface NovaNotaFiscalModalProps {
  open: boolean;
  initialCotacaoId?: string | null;
  onClose: () => void;
  onSuccess?: () => void;
}

const CENTRO_CUSTO_OPTIONS: Array<{ value: CentroCustoTipo; label: string }> = [
  { value: 'fazenda', label: 'Fazenda' },
  { value: 'talhao', label: 'Talhão' },
  { value: 'cultura_safra', label: 'Cultura / Safra' },
  { value: 'lote_animal', label: 'Lote Animal' },
  { value: 'maquina', label: 'Máquina / Equipamento' },
  { value: 'administrativo', label: 'Administrativo / Geral' },
];

const FORMA_PAGAMENTO_OPTIONS = [
  { value: 'Boleto Bancário', label: 'Boleto Bancário' },
  { value: 'PIX', label: 'PIX' },
  { value: 'Transferência / TED', label: 'Transferência / TED' },
  { value: 'Dinheiro', label: 'Dinheiro' },
  { value: 'Cheque', label: 'Cheque' },
  { value: 'Cartão / Financiamento', label: 'Cartão / Financiamento' },
  { value: 'Prazo / Safra (Barter)', label: 'Prazo / Safra (Barter)' },
];

function createEmptyItem(): DraftNfItem {
  return {
    key: generateUuid(),
    insumo_id: '',
    quantidade: '',
    valor_unitario: '',
    lote_fabricante: '',
    validade: '',
  };
}

export function NovaNotaFiscalModal({
  open,
  initialCotacaoId,
  onClose,
  onSuccess,
}: NovaNotaFiscalModalProps) {
  const {
    organizacao,
    fornecedores,
    fazendas,
    talhoes,
    talhaoSafras,
    culturas,
    safras,
    lotesAnimais,
    maquinas,
    insumos,
    cotacoes,
    cotacaoItens,
    registrarNotaFiscalEntrada,
    addToast,
  } = useErp();

  const [fornecedorId, setFornecedorId] = useState('');
  const [fazendaId, setFazendaId] = useState('');
  const [cotacaoId, setCotacaoId] = useState('');
  const [numero, setNumero] = useState('');
  const [serie, setSerie] = useState('1');
  const [chaveAcesso, setChaveAcesso] = useState('');
  const [dataEmissao, setDataEmissao] = useState(todayLocalISO());
  const [dataEntrada, setDataEntrada] = useState(todayLocalISO());
  const [valorFrete, setValorFrete] = useState('');
  const [valorOutros, setValorOutros] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [itens, setItens] = useState<DraftNfItem[]>([createEmptyItem()]);

  const [gerarContaPagar, setGerarContaPagar] = useState(true);
  const [dataVencimento, setDataVencimento] = useState(addDaysISO(todayLocalISO(), 30));
  const [formaPagamento, setFormaPagamento] = useState('Boleto Bancário');
  const [centroCustoTipo, setCentroCustoTipo] = useState<CentroCustoTipo>('fazenda');
  const [centroCustoAlvoId, setCentroCustoAlvoId] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsedXml, setParsedXml] = useState<ParsedNfeXml | null>(null);
  const [xmlFileName, setXmlFileName] = useState<string | null>(null);
  const [confirmMismatchOpen, setConfirmMismatchOpen] = useState(false);
  const xmlInputRef = useRef<HTMLInputElement | null>(null);
  const appliedInitialCotacaoRef = useRef<string | null>(null);

  const insumosMap = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);
  const ativosInsumos = useMemo(() => insumos.filter((i) => i.ativo), [insumos]);
  const ativosFornecedores = useMemo(() => fornecedores.filter((f) => f.ativo), [fornecedores]);
  const cotacoesDisponiveis = useMemo(
    () => cotacoes.filter((c) => c.status !== 'cancelada'),
    [cotacoes],
  );

  const aplicarItensDaCotacao = (targetCotacaoId: string, silent = false) => {
    const cot = cotacoes.find((c) => c.id === targetCotacaoId);
    if (!cot) return;
    if (cot.fornecedor_id) setFornecedorId(cot.fornecedor_id);
    if (cot.fazenda_id) setFazendaId(cot.fazenda_id);

    const linkedItems = cotacaoItens.filter((ci) => ci.cotacao_id === targetCotacaoId);
    if (linkedItems.length > 0) {
      const mapped: DraftNfItem[] = linkedItems.map((ci) => ({
        key: generateUuid(),
        insumo_id: ci.insumo_id ?? '',
        quantidade: String(ci.quantidade ?? ''),
        valor_unitario: ci.valor_unitario > 0 ? String(ci.valor_unitario) : '',
        lote_fabricante: '',
        validade: '',
      }));
      setItens(mapped);
      if (!silent) {
        const semInsumo = mapped.filter((m) => !m.insumo_id).length;
        addToast({
          type: semInsumo > 0 ? 'warning' : 'info',
          title: 'Itens carregados da cotação/pedido',
          description:
            semInsumo > 0
              ? `${mapped.length} item(ns) preenchido(s). Selecione o insumo correspondente para ${semInsumo} item(ns).`
              : `${mapped.length} item(ns) preenchido(s) automaticamente.`,
        });
      }
    }
  };

  useEffect(() => {
    if (!open) {
      appliedInitialCotacaoRef.current = null;
      return;
    }
    const hoje = todayLocalISO();
    setNumero('');
    setSerie('1');
    setChaveAcesso('');
    setDataEmissao(hoje);
    setDataEntrada(hoje);
    setValorFrete('');
    setValorOutros('');
    setObservacoes('');
    setGerarContaPagar(true);
    setDataVencimento(addDaysISO(hoje, 30));
    setFormaPagamento('Boleto Bancário');
    setCentroCustoTipo('fazenda');
    setCentroCustoAlvoId('');
    setError(null);
    setParsedXml(null);
    setXmlFileName(null);
    setConfirmMismatchOpen(false);
    appliedInitialCotacaoRef.current = null;

    if (initialCotacaoId) {
      setCotacaoId(initialCotacaoId);
      setFornecedorId(ativosFornecedores[0]?.id || '');
      setFazendaId(fazendas[0]?.id || '');
      setItens([createEmptyItem()]);
    } else {
      setCotacaoId('');
      setFornecedorId(ativosFornecedores[0]?.id || '');
      setFazendaId(fazendas[0]?.id || '');
      setItens([createEmptyItem()]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCotacaoId]);

  // L3: Aguarda cotacoes/cotacaoItens carregarem no deep-link /estoque?cotacaoId=...
  useEffect(() => {
    if (!open || !initialCotacaoId) return;
    if (appliedInitialCotacaoRef.current === initialCotacaoId) return;
    const cot = cotacoes.find((c) => c.id === initialCotacaoId);
    if (!cot) return;

    const linkedItems = cotacaoItens.filter((ci) => ci.cotacao_id === initialCotacaoId);
    setCotacaoId(initialCotacaoId);
    if (cot.fornecedor_id) setFornecedorId(cot.fornecedor_id);
    if (cot.fazenda_id) setFazendaId(cot.fazenda_id);
    if (linkedItems.length > 0) {
      aplicarItensDaCotacao(initialCotacaoId, true);
      appliedInitialCotacaoRef.current = initialCotacaoId;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCotacaoId, cotacoes, cotacaoItens]);

  const totais = useMemo(() => {
    const produtos = itens.reduce((acc, item) => {
      const q = Number(item.quantidade.replace(',', '.'));
      const u = Number(item.valor_unitario.replace(',', '.'));
      if (!Number.isFinite(q) || !Number.isFinite(u) || q <= 0 || u < 0) return acc;
      return acc + q * u;
    }, 0);
    const frete = Number(valorFrete.replace(',', '.')) || 0;
    const outros = Number(valorOutros.replace(',', '.')) || 0;
    return {
      produtos: Number(produtos.toFixed(2)),
      frete: Number(Math.max(0, frete).toFixed(2)),
      outros: Number(Math.max(0, outros).toFixed(2)),
      total: Number((produtos + Math.max(0, frete) + Math.max(0, outros)).toFixed(2)),
    };
  }, [itens, valorFrete, valorOutros]);

  const targetOptions = useMemo(() => {
    if (centroCustoTipo === 'talhao') {
      return talhoes
        .filter((t) => !fazendaId || t.fazenda_id === fazendaId)
        .map((t) => ({ value: t.id, label: t.nome }));
    }
    if (centroCustoTipo === 'cultura_safra') {
      const talMap = new Map(talhoes.map((t) => [t.id, t]));
      const culMap = new Map(culturas.map((c) => [c.id, c.nome]));
      const safMap = new Map(safras.map((s) => [s.id, s.nome]));
      return talhaoSafras
        .filter((ts) => {
          const tal = talMap.get(ts.talhao_id);
          return !fazendaId || tal?.fazenda_id === fazendaId;
        })
        .map((ts) => ({
          value: ts.id,
          label: `${talMap.get(ts.talhao_id)?.nome ?? 'Talhão'} — ${culMap.get(ts.cultura_id) ?? 'Cultura'} (${safMap.get(ts.safra_id) ?? 'Safra'})`,
        }));
    }
    if (centroCustoTipo === 'lote_animal') {
      return lotesAnimais
        .filter((l) => !fazendaId || l.fazenda_id === fazendaId)
        .map((l) => ({ value: l.id, label: l.nome }));
    }
    if (centroCustoTipo === 'maquina') {
      return maquinas.map((m) => ({ value: m.id, label: m.nome }));
    }
    return [];
  }, [centroCustoTipo, talhoes, talhaoSafras, culturas, safras, lotesAnimais, maquinas, fazendaId]);

  const updateItem = (key: string, patch: Partial<DraftNfItem>) => {
    setItens((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  };

  const removeItem = (key: string) => {
    setItens((prev) => (prev.length <= 1 ? prev : prev.filter((it) => it.key !== key)));
  };

  const selectedFazenda = useMemo(
    () => fazendas.find((f) => f.id === fazendaId) ?? null,
    [fazendas, fazendaId],
  );

  // Validação de CPF/CNPJ do destinatário da NF-e contra a fazenda (ou organização)
  const destinatarioCheck = useMemo(() => {
    if (!parsedXml) return null;
    const destDoc = onlyDigits(parsedXml.destinatario.cpfCnpj);
    if (!destDoc) return null;

    const fazDoc = onlyDigits(selectedFazenda?.cpf_cnpj);
    const orgDoc = onlyDigits(organizacao?.cnpj_cpf);
    const refDoc = fazDoc || orgDoc;
    const refLabel = fazDoc
      ? `propriedade "${selectedFazenda?.nome ?? 'Selecionada'}"`
      : orgDoc
        ? `organização "${organizacao?.nome ?? 'Produtor'}"`
        : '';

    if (!refDoc) {
      return {
        status: 'no_ref' as const,
        destDoc,
        destNome: parsedXml.destinatario.nome,
        refDoc: '',
        refLabel: '',
      };
    }

    if (refDoc !== destDoc) {
      return {
        status: 'mismatch' as const,
        destDoc,
        destNome: parsedXml.destinatario.nome,
        refDoc,
        refLabel,
      };
    }

    return {
      status: 'match' as const,
      destDoc,
      destNome: parsedXml.destinatario.nome,
      refDoc,
      refLabel,
    };
  }, [parsedXml, selectedFazenda, organizacao]);

  const handleImportXmlFile = async (file: File) => {
    setError(null);
    try {
      const xmlText = await file.text();
      const parsed = parseNfeXml(xmlText);
      setParsedXml(parsed);
      setXmlFileName(file.name);

      if (parsed.numero) setNumero(parsed.numero);
      if (parsed.serie) setSerie(parsed.serie);
      if (parsed.chaveAcesso) setChaveAcesso(parsed.chaveAcesso);
      if (parsed.dataEmissao) setDataEmissao(parsed.dataEmissao);
      setValorFrete(parsed.valorFrete > 0 ? String(parsed.valorFrete) : '');
      setValorOutros(parsed.valorOutros > 0 ? String(parsed.valorOutros) : '');
      if (parsed.dataVencimento) setDataVencimento(parsed.dataVencimento);
      if (parsed.observacoes) setObservacoes(parsed.observacoes);

      // Tenta localizar fornecedor pelo CNPJ/CPF ou nome
      const emitDoc = onlyDigits(parsed.emitente.cpfCnpj);
      const norm = (s: string) =>
        s
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .trim();

      const matchedForn =
        ativosFornecedores.find((f) => emitDoc && onlyDigits(f.cpf_cnpj) === emitDoc) ??
        ativosFornecedores.find((f) => {
          const fn = norm(f.nome_razao_social);
          const ff = norm(f.nome_fantasia ?? '');
          const en = norm(parsed.emitente.nome);
          const ef = norm(parsed.emitente.fantasia ?? '');
          return (en && (fn.includes(en) || en.includes(fn))) || (ef && ff && (ff.includes(ef) || ef.includes(ff)));
        });
      if (matchedForn) {
        setFornecedorId(matchedForn.id);
      }

      // Tenta localizar fazenda de destino pelo CPF/CNPJ do destinatário
      const destDoc = onlyDigits(parsed.destinatario.cpfCnpj);
      if (destDoc) {
        const matchedFaz = fazendas.find((f) => onlyDigits(f.cpf_cnpj) === destDoc);
        if (matchedFaz) {
          setFazendaId(matchedFaz.id);
        }
      }

      // Preenche itens tentando casar código interno ou nome com os insumos cadastrados
      if (parsed.itens.length > 0) {
        const mappedItems: DraftNfItem[] = parsed.itens.map((xmlItem) => {
          const xmlDescNorm = norm(xmlItem.descricao);
          const xmlCodNorm = norm(xmlItem.codigoProduto);
          const matchedIns =
            ativosInsumos.find(
              (ins) => xmlCodNorm && ins.codigo_interno && norm(ins.codigo_interno) === xmlCodNorm,
            ) ??
            ativosInsumos.find((ins) => {
              const insNorm = norm(ins.nome);
              return insNorm && (xmlDescNorm.includes(insNorm) || insNorm.includes(xmlDescNorm));
            });

          return {
            key: generateUuid(),
            insumo_id: matchedIns?.id ?? '',
            quantidade: String(xmlItem.quantidade),
            valor_unitario: String(xmlItem.valorUnitario),
            lote_fabricante: xmlItem.lote ?? '',
            validade: xmlItem.validade ?? '',
            xmlDescricao: xmlItem.descricao,
            xmlUnidade: xmlItem.unidade,
          };
        });
        setItens(mappedItems);

        const semMatch = mappedItems.filter((m) => !m.insumo_id).length;
        addToast({
          type: semMatch > 0 || !matchedForn ? 'warning' : 'success',
          title: `XML da NF ${parsed.numero || ''} importado`,
          description:
            semMatch > 0
              ? `${mappedItems.length} item(ns) lido(s). Selecione o insumo correspondente em ${semMatch} item(ns).`
              : `${mappedItems.length} item(ns) preenchido(s) automaticamente.`,
        });
      } else {
        addToast({
          type: 'info',
          title: `XML da NF ${parsed.numero || ''} importado`,
          description: 'Cabeçalho preenchido. Adicione os itens manualmente.',
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível ler o arquivo XML.';
      setError(msg);
      addToast({ type: 'error', title: 'Erro ao importar XML', description: msg });
    }
  };

  const persistNotaFiscal = async (itensValidados: NotaFiscalEntradaItemInput[], chaveLimpa: string) => {
    const selectedTalhaoSafra =
      centroCustoTipo === 'cultura_safra' && centroCustoAlvoId
        ? talhaoSafras.find((ts) => ts.id === centroCustoAlvoId) ?? null
        : null;

    setSaving(true);
    try {
      await registrarNotaFiscalEntrada({
        fornecedor_id: fornecedorId,
        fazenda_id: fazendaId || null,
        cotacao_id: cotacaoId || null,
        numero: numero.trim(),
        serie: serie.trim() || '1',
        chave_acesso: chaveLimpa || null,
        data_emissao: dataEmissao,
        data_entrada: dataEntrada,
        valor_frete: totais.frete,
        valor_outros: totais.outros,
        xml_referencia: xmlFileName || null,
        observacoes: observacoes.trim() || null,
        gerar_conta_pagar: gerarContaPagar,
        data_vencimento_conta: gerarContaPagar ? dataVencimento : undefined,
        forma_pagamento: gerarContaPagar ? formaPagamento : undefined,
        centro_custo_tipo: gerarContaPagar ? centroCustoTipo : undefined,
        talhao_id:
          gerarContaPagar && centroCustoTipo === 'talhao'
            ? centroCustoAlvoId || null
            : gerarContaPagar && centroCustoTipo === 'cultura_safra'
              ? selectedTalhaoSafra?.talhao_id ?? null
              : null,
        talhao_safra_id:
          gerarContaPagar && centroCustoTipo === 'cultura_safra'
            ? centroCustoAlvoId || null
            : null,
        lote_animal_id:
          gerarContaPagar && centroCustoTipo === 'lote_animal'
            ? centroCustoAlvoId || null
            : null,
        maquina_id:
          gerarContaPagar && centroCustoTipo === 'maquina'
            ? centroCustoAlvoId || null
            : null,
        itens: itensValidados,
      });

      addToast({
        type: 'success',
        title: `NF ${numero.trim()} registrada com sucesso`,
        description: gerarContaPagar
          ? `Estoque e custo médio atualizados. Conta a pagar de ${formatCurrencyBRL(totais.total)} gerada.`
          : 'Estoque e custo médio ponderado atualizados.',
      });
      setConfirmMismatchOpen(false);
      onSuccess?.();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao registrar Nota Fiscal.';
      setError(msg);
      addToast({ type: 'error', title: 'Falha ao salvar NF', description: msg });
    } finally {
      setSaving(false);
    }
  };

  const validateAndBuildItems = (): { itensValidados: NotaFiscalEntradaItemInput[]; chaveLimpa: string } | null => {
    setError(null);

    if (!fornecedorId) {
      setError('Selecione um fornecedor.');
      return null;
    }
    if (!numero.trim()) {
      setError('Informe o número da Nota Fiscal.');
      return null;
    }
    const chaveLimpa = chaveAcesso.replace(/\D/g, '');
    if (chaveAcesso.trim() && chaveLimpa.length !== 44) {
      setError('A chave de acesso da NF-e deve ter exatamente 44 dígitos numéricos.');
      return null;
    }
    if (itens.length === 0) {
      setError('Adicione pelo menos um item na Nota Fiscal.');
      return null;
    }

    const itensValidados: NotaFiscalEntradaItemInput[] = [];

    for (let i = 0; i < itens.length; i += 1) {
      const it = itens[i];
      const ins = insumosMap.get(it.insumo_id);
      if (!ins) {
        setError(`Item ${i + 1}: selecione um insumo válido.`);
        return null;
      }
      const qtd = Number(it.quantidade.replace(',', '.'));
      const valUnit = Number(it.valor_unitario.replace(',', '.'));
      if (!Number.isFinite(qtd) || qtd <= 0) {
        setError(`Item ${i + 1} (${ins.nome}): quantidade deve ser maior que zero.`);
        return null;
      }
      if (!Number.isFinite(valUnit) || valUnit < 0) {
        setError(`Item ${i + 1} (${ins.nome}): valor unitário deve ser zero ou positivo.`);
        return null;
      }
      itensValidados.push({
        insumo_id: ins.id,
        descricao: ins.nome,
        unidade: ins.unidade,
        quantidade: qtd,
        valor_unitario: valUnit,
        lote_fabricante: it.lote_fabricante.trim() || null,
        data_validade: it.validade.trim() || null,
      });
    }

    return { itensValidados, chaveLimpa };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validated = validateAndBuildItems();
    if (!validated) return;

    // Se houver divergência entre o CPF/CNPJ do destinatário no XML e o da propriedade, pede confirmação
    if (destinatarioCheck?.status === 'mismatch') {
      setConfirmMismatchOpen(true);
      return;
    }

    await persistNotaFiscal(validated.itensValidados, validated.chaveLimpa);
  };

  const handleConfirmMismatchContinue = async () => {
    const validated = validateAndBuildItems();
    if (!validated) {
      setConfirmMismatchOpen(false);
      return;
    }
    await persistNotaFiscal(validated.itensValidados, validated.chaveLimpa);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova Entrada de Nota Fiscal"
      subtitle="Atualiza saldo de estoque, custo médio ponderado e opcionalmente gera Conta a Pagar."
      size="2xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="text-left">
            <span className="text-xs text-slate-500">Total da NF: </span>
            <span className="text-base font-bold text-agro-800">
              {formatCurrencyBRL(totais.total)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" form="nova-nf-form" loading={saving} icon={<CheckCircle2 className="h-4 w-4" />}>
              Registrar Entrada da NF
            </Button>
          </div>
        </div>
      }
    >
      <form id="nova-nf-form" onSubmit={handleSubmit} className="space-y-6">
        {/* Importação de XML da NF-e */}
        <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 space-y-2.5">
          <input
            ref={xmlInputRef}
            type="file"
            accept=".xml,application/xml,text/xml"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void handleImportXmlFile(file);
              }
              e.target.value = '';
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-sky-900">
              <FileCode2 className="h-4 w-4 text-sky-700 shrink-0" />
              <span>Importar XML da NF-e (preenchimento automático)</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="border-sky-300 bg-white text-sky-900 hover:bg-sky-100"
              icon={<Upload className="h-3.5 w-3.5" />}
              onClick={() => xmlInputRef.current?.click()}
            >
              {xmlFileName ? 'Trocar XML' : 'Selecionar XML (.xml)'}
            </Button>
          </div>

          {parsedXml ? (
            <div className="rounded-lg border border-sky-200 bg-white/90 p-2.5 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 truncate">
                  Arquivo: {xmlFileName}
                </span>
                <Badge variant="blue">{parsedXml.itens.length} item(ns) no XML</Badge>
              </div>
              <p className="text-[11px] text-slate-600">
                <strong>Emitente:</strong> {parsedXml.emitente.nome || '—'}
                {parsedXml.emitente.cpfCnpj && ` (${formatCpfCnpj(parsedXml.emitente.cpfCnpj)})`}
              </p>
              <p className="text-[11px] text-slate-600">
                <strong>Destinatário:</strong> {parsedXml.destinatario.nome || '—'}
                {parsedXml.destinatario.cpfCnpj &&
                  ` (${formatCpfCnpj(parsedXml.destinatario.cpfCnpj)})`}
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-sky-800/90">
              Envie o arquivo <code className="font-mono">.xml</code> da NF-e para preencher
              número, série, chave, fornecedor, itens, frete e validar o CPF/CNPJ do destinatário.
            </p>
          )}

          {destinatarioCheck?.status === 'mismatch' && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">
                  Atenção: NF-e emitida para outro CPF/CNPJ!
                </p>
                <p className="text-[11px] leading-relaxed">
                  O destinatário da nota é{' '}
                  <strong>
                    {destinatarioCheck.destNome || 'não informado'} (
                    {formatCpfCnpj(destinatarioCheck.destDoc)})
                  </strong>
                  , diferente do documento cadastrado na {destinatarioCheck.refLabel} (
                  <strong>{formatCpfCnpj(destinatarioCheck.refDoc)}</strong>). Você poderá confirmar
                  se deseja continuar mesmo assim ao salvar.
                </p>
              </div>
            </div>
          )}

          {destinatarioCheck?.status === 'match' && (
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>
                Destinatário validado ({formatCpfCnpj(destinatarioCheck.destDoc)}) — corresponde ao
                CPF/CNPJ cadastrado na {destinatarioCheck.refLabel}.
              </span>
            </div>
          )}

          {destinatarioCheck?.status === 'no_ref' && (
            <p className="text-[11px] text-slate-500">
              Dica: cadastre o CPF/CNPJ na propriedade em <strong>Cadastros → Fazendas</strong> para
              ativar a validação automática do destinatário da NF-e.
            </p>
          )}
        </div>

        {/* Vínculo opcional com Cotação / Pedido */}
        <div className="rounded-xl border border-agro-200 bg-agro-50/60 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-agro-900">
            <Sparkles className="h-4 w-4 text-agro-700" />
            Vincular a uma Cotação / Pedido de Compra (opcional)
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="flex-1">
              <Select
                value={cotacaoId}
                onChange={(e) => setCotacaoId(e.target.value)}
                options={[
                  { value: '', label: 'Sem vínculo com cotação/pedido' },
                  ...cotacoesDisponiveis.map((c) => {
                    const forn = fornecedores.find((f) => f.id === c.fornecedor_id);
                    const prefix = c.tipo === 'pedido' ? 'Pedido' : 'Cotação';
                    return {
                      value: c.id,
                      label: `${prefix} #${String(c.numero_sequencial).padStart(4, '0')} — ${forn?.nome_fantasia || forn?.nome_razao_social || 'Fornecedor'} (${formatCurrencyBRL(c.valor_total_estimado)})`,
                    };
                  }),
                ]}
              />
            </div>
            {cotacaoId && (
              <Button
                type="button"
                variant="outline"
                onClick={() => aplicarItensDaCotacao(cotacaoId)}
                icon={<FileText className="h-4 w-4" />}
              >
                Preencher Itens
              </Button>
            )}
          </div>
        </div>

        {/* Dados Principais da NF */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <Select
            label="Fornecedor *"
            value={fornecedorId}
            onChange={(e) => setFornecedorId(e.target.value)}
            required
            options={[
              { value: '', label: 'Selecione o fornecedor…' },
              ...ativosFornecedores.map((f) => ({
                value: f.id,
                label: f.nome_fantasia || f.nome_razao_social,
              })),
            ]}
          />
          <Select
            label="Fazenda de destino"
            value={fazendaId}
            onChange={(e) => {
              setFazendaId(e.target.value);
              setCentroCustoAlvoId('');
            }}
            options={[
              { value: '', label: 'Geral / Não especificada' },
              ...fazendas.map((f) => ({ value: f.id, label: f.nome })),
            ]}
          />
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <Input
                label="Número da NF *"
                placeholder="Ex.: 001234"
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                required
              />
            </div>
            <Input
              label="Série"
              placeholder="1"
              value={serie}
              onChange={(e) => setSerie(e.target.value)}
            />
          </div>

          <Input
            label="Data de emissão *"
            type="date"
            value={dataEmissao}
            onChange={(e) => setDataEmissao(e.target.value)}
            required
          />
          <Input
            label="Data de entrada *"
            type="date"
            value={dataEntrada}
            onChange={(e) => setDataEntrada(e.target.value)}
            required
          />
          <Input
            label="Chave de acesso NF-e (44 dígitos)"
            placeholder="Opcional"
            value={chaveAcesso}
            onChange={(e) => setChaveAcesso(e.target.value)}
            maxLength={54}
            hint={
              chaveAcesso.trim()
                ? `${chaveAcesso.replace(/\D/g, '').length}/44 dígitos`
                : 'Opcional — apenas números'
            }
          />
        </div>

        {/* Itens da Nota Fiscal */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">Itens da Nota Fiscal</h4>
              <p className="text-xs text-slate-500">
                Informe quantidade e valor unitário para ver a prévia do novo custo médio ponderado.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => setItens((prev) => [...prev, createEmptyItem()])}
            >
              Adicionar Item
            </Button>
          </div>

          <div className="space-y-3">
            {itens.map((item, idx) => {
              const ins = insumosMap.get(item.insumo_id);
              const qtd = Number(item.quantidade.replace(',', '.'));
              const valUnit = Number(item.valor_unitario.replace(',', '.'));
              const validNums = Number.isFinite(qtd) && qtd > 0 && Number.isFinite(valUnit) && valUnit >= 0;
              const subtotal = validNums ? qtd * valUnit : 0;
              const novoCustoMedio =
                ins && validNums
                  ? calcularCustoMedioPonderado(ins.estoque_atual, ins.custo_medio, qtd, valUnit)
                  : null;
              const novoSaldo =
                ins && Number.isFinite(qtd) && qtd > 0 ? ins.estoque_atual + qtd : null;

              return (
                <div
                  key={item.key}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-slate-700">Item #{idx + 1}</span>
                      {item.xmlDescricao && (
                        <span className="ml-2 text-[11px] text-sky-700 font-medium">
                          XML: {item.xmlDescricao}
                          {item.xmlUnidade ? ` (${item.xmlUnidade})` : ''}
                        </span>
                      )}
                    </div>
                    {itens.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeItem(item.key)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remover
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-5">
                      <Select
                        label="Insumo *"
                        value={item.insumo_id}
                        onChange={(e) => {
                          const chosen = insumosMap.get(e.target.value);
                          updateItem(item.key, {
                            insumo_id: e.target.value,
                            valor_unitario:
                              item.valor_unitario ||
                              (chosen && chosen.custo_medio > 0
                                ? String(chosen.custo_medio)
                                : ''),
                          });
                        }}
                        required
                        options={[
                          { value: '', label: 'Selecione o insumo…' },
                          ...ativosInsumos.map((i) => ({
                            value: i.id,
                            label: `${i.nome} (${i.unidade})`,
                          })),
                        ]}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        label={`Qtd. ${ins ? `(${ins.unidade})` : ''} *`}
                        type="number"
                        min="0.0001"
                        step="any"
                        inputMode="decimal"
                        placeholder="0"
                        value={item.quantidade}
                        onChange={(e) => updateItem(item.key, { quantidade: e.target.value })}
                        required
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <Input
                        label="Valor unitário (R$) *"
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        placeholder="0,00"
                        value={item.valor_unitario}
                        onChange={(e) => updateItem(item.key, { valor_unitario: e.target.value })}
                        required
                      />
                    </div>
                    <div className="sm:col-span-2 flex flex-col justify-end">
                      <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-right min-h-[40px] flex flex-col justify-center">
                        <span className="text-[10px] uppercase tracking-wide text-slate-400">
                          Subtotal
                        </span>
                        <span className="text-xs font-bold text-slate-900">
                          {formatCurrencyBRL(subtotal)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <Input
                      label="Lote do fabricante (opcional)"
                      placeholder="Ex.: LT-2026-08"
                      value={item.lote_fabricante}
                      onChange={(e) => updateItem(item.key, { lote_fabricante: e.target.value })}
                    />
                    <Input
                      label="Validade (opcional)"
                      type="date"
                      value={item.validade}
                      onChange={(e) => updateItem(item.key, { validade: e.target.value })}
                    />
                  </div>

                  {ins && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-white border border-slate-200/80 px-3 py-2 text-xs text-slate-600">
                      <span>
                        Saldo atual:{' '}
                        <strong className="text-slate-900">
                          {formatNumber(ins.estoque_atual, 2)} {ins.unidade}
                        </strong>
                      </span>
                      {novoSaldo !== null && (
                        <span>
                          Novo saldo:{' '}
                          <strong className="text-emerald-700">
                            {formatNumber(novoSaldo, 2)} {ins.unidade}
                          </strong>
                        </span>
                      )}
                      <span>
                        CM atual:{' '}
                        <strong className="text-slate-900">
                          {formatCurrencyBRL(ins.custo_medio)}
                        </strong>
                      </span>
                      {novoCustoMedio !== null && (
                        <span className="inline-flex items-center gap-1.5">
                          Novo CM ponderado:{' '}
                          <Badge variant="green">{formatCurrencyBRL(novoCustoMedio)}</Badge>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Frete, Outros e Resumo */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
          <Input
            label="Valor do frete (R$)"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder="0,00"
            value={valorFrete}
            onChange={(e) => setValorFrete(e.target.value)}
          />
          <Input
            label="Outras despesas (R$)"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder="0,00"
            value={valorOutros}
            onChange={(e) => setValorOutros(e.target.value)}
          />
          <div className="rounded-xl border border-agro-200 bg-agro-50 px-3.5 py-2.5 text-right">
            <p className="text-[11px] font-medium text-agro-700">
              Produtos: {formatCurrencyBRL(totais.produtos)}
            </p>
            <p className="text-base font-bold text-agro-900">
              Total NF: {formatCurrencyBRL(totais.total)}
            </p>
          </div>
        </div>

        {/* Integração Financeira */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
          <label className="flex items-start gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={gerarContaPagar}
              onChange={(e) => setGerarContaPagar(e.target.checked)}
              className="mt-0.5 h-5 w-5 rounded border-slate-300 text-agro-700 focus:ring-agro-600"
            />
            <div>
              <span className="block text-sm font-semibold text-slate-900">
                Gerar Conta a Pagar automaticamente no Financeiro
              </span>
              <span className="block text-xs text-slate-500">
                Cria um lançamento pendente no valor total de {formatCurrencyBRL(totais.total)} vinculado a esta NF.
              </span>
            </div>
          </label>

          {gerarContaPagar && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <Input
                label="Data de vencimento *"
                type="date"
                value={dataVencimento}
                onChange={(e) => setDataVencimento(e.target.value)}
                required={gerarContaPagar}
              />
              <Select
                label="Forma de pagamento"
                value={formaPagamento}
                onChange={(e) => setFormaPagamento(e.target.value)}
                options={FORMA_PAGAMENTO_OPTIONS}
              />
              <Select
                label="Centro de custo"
                value={centroCustoTipo}
                onChange={(e) => {
                  setCentroCustoTipo(e.target.value as CentroCustoTipo);
                  setCentroCustoAlvoId('');
                }}
                options={CENTRO_CUSTO_OPTIONS}
              />
              {targetOptions.length > 0 && (
                <Select
                  label="Vincular a"
                  value={centroCustoAlvoId}
                  onChange={(e) => setCentroCustoAlvoId(e.target.value)}
                  options={[{ value: '', label: 'Selecione…' }, ...targetOptions]}
                />
              )}
            </div>
          )}
        </div>

        <Textarea
          label="Observações da NF"
          placeholder="Condições de entrega, referência ao pedido, avarias ou notas internas…"
          value={observacoes}
          onChange={(e) => setObservacoes(e.target.value)}
          rows={2}
        />

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </form>

      {/* Confirmação quando o CPF/CNPJ do destinatário da NF-e diverge da fazenda */}
      <Modal
        open={confirmMismatchOpen}
        onClose={() => setConfirmMismatchOpen(false)}
        title="CPF/CNPJ divergente na Nota Fiscal"
        subtitle="Esta NF-e não foi emitida contra o CPF/CNPJ da propriedade selecionada."
        size="sm"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setConfirmMismatchOpen(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={saving}
              onClick={() => void handleConfirmMismatchContinue()}
            >
              Continuar mesmo assim
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs sm:text-sm text-slate-700">
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p>
                <strong>Destinatário da NF-e:</strong>{' '}
                {destinatarioCheck?.destNome || '—'} (
                {formatCpfCnpj(destinatarioCheck?.destDoc)})
              </p>
              <p>
                <strong>Cadastrado na {destinatarioCheck?.refLabel}:</strong>{' '}
                {formatCpfCnpj(destinatarioCheck?.refDoc)}
              </p>
            </div>
          </div>
          <p className="text-xs text-slate-600">
            Deseja registrar a entrada desta Nota Fiscal no estoque e financeiro mesmo assim?
          </p>
        </div>
      </Modal>
    </Modal>
  );
}
