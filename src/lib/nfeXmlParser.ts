// Parser de XML da NF-e brasileira (modelos 55/65 — v3.10 e v4.00)
// Executa 100% no navegador via DOMParser sem dependências externas.

export interface ParsedNfeItem {
  codigoProduto: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
  lote: string | null;
  validade: string | null;
}

export interface ParsedNfeXml {
  numero: string;
  serie: string;
  chaveAcesso: string;
  dataEmissao: string;
  emitente: {
    cpfCnpj: string;
    nome: string;
    fantasia: string | null;
  };
  destinatario: {
    cpfCnpj: string;
    nome: string;
  };
  valorProdutos: number;
  valorFrete: number;
  valorOutros: number;
  valorTotal: number;
  dataVencimento: string | null;
  itens: ParsedNfeItem[];
  observacoes: string | null;
}

export function onlyDigits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '');
}

export function formatCpfCnpj(raw: string | null | undefined): string {
  const digits = onlyDigits(raw);
  if (digits.length === 11) {
    return digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  }
  if (digits.length === 14) {
    return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  }
  return raw?.trim() || '';
}

function firstByTag(parent: Document | Element, tagName: string): Element | null {
  const nsList = parent.getElementsByTagNameNS('*', tagName);
  if (nsList.length > 0) return nsList[0];
  const plainList = parent.getElementsByTagName(tagName);
  return plainList.length > 0 ? plainList[0] : null;
}

function allByTag(parent: Document | Element, tagName: string): Element[] {
  const nsList = parent.getElementsByTagNameNS('*', tagName);
  if (nsList.length > 0) return Array.from(nsList);
  return Array.from(parent.getElementsByTagName(tagName));
}

function textOf(parent: Document | Element | null, tagName: string): string {
  if (!parent) return '';
  const el = firstByTag(parent, tagName);
  return el?.textContent?.trim() ?? '';
}

function parseXmlNumber(raw: string): number {
  const n = Number(raw.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

function extractIsoDate(raw: string): string {
  if (!raw) return '';
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

export function parseNfeXml(xmlText: string): ParsedNfeXml {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');

  const parseError = doc.getElementsByTagName('parsererror')[0];
  if (parseError) {
    throw new Error('O arquivo selecionado não é um XML válido.');
  }

  const infNFe = firstByTag(doc, 'infNFe');
  if (!infNFe) {
    throw new Error(
      'XML não reconhecido como NF-e brasileira (tag <infNFe> não encontrada).',
    );
  }

  const ide = firstByTag(infNFe, 'ide');
  const emit = firstByTag(infNFe, 'emit');
  const dest = firstByTag(infNFe, 'dest');
  const icmsTot = firstByTag(infNFe, 'ICMSTot');
  const infProt = firstByTag(doc, 'infProt');
  const cobr = firstByTag(infNFe, 'cobr');
  const infAdic = firstByTag(infNFe, 'infAdic');

  const numero = textOf(ide, 'nNF');
  const serie = textOf(ide, 'serie') || '1';
  const dataEmissao = extractIsoDate(textOf(ide, 'dhEmi') || textOf(ide, 'dEmi'));

  // Chave de acesso: prioriza <chNFe> do protocolo, depois atributo Id="NFe..." de <infNFe>
  const chNFe = onlyDigits(textOf(infProt, 'chNFe'));
  const attrId = onlyDigits(infNFe.getAttribute('Id') ?? '');
  const chaveAcesso = chNFe.length === 44 ? chNFe : attrId.length === 44 ? attrId : '';

  const emitDoc = onlyDigits(textOf(emit, 'CNPJ') || textOf(emit, 'CPF'));
  const emitNome = textOf(emit, 'xNome');
  const emitFantasia = textOf(emit, 'xFant') || null;

  const destDoc = onlyDigits(textOf(dest, 'CNPJ') || textOf(dest, 'CPF'));
  const destNome = textOf(dest, 'xNome');

  const valorProdutos = parseXmlNumber(textOf(icmsTot, 'vProd'));
  const valorFrete = parseXmlNumber(textOf(icmsTot, 'vFrete'));
  const valorOutros = parseXmlNumber(textOf(icmsTot, 'vOutro'));
  const valorTotal = parseXmlNumber(textOf(icmsTot, 'vNF'));

  // Primeiro vencimento de duplicata, se houver
  const firstDup = cobr ? firstByTag(cobr, 'dup') : null;
  const dataVencimento = extractIsoDate(textOf(firstDup, 'dVenc')) || null;

  // Itens (<det>)
  const detElements = allByTag(infNFe, 'det');
  const itens: ParsedNfeItem[] = detElements
    .map((det) => {
      const prod = firstByTag(det, 'prod');
      if (!prod) return null;
      const rastro = firstByTag(prod, 'rastro');
      const med = firstByTag(prod, 'med');
      const quantidade = parseXmlNumber(textOf(prod, 'qCom'));
      const valorUnitario = parseXmlNumber(textOf(prod, 'vUnCom'));
      const vProd = parseXmlNumber(textOf(prod, 'vProd'));

      return {
        codigoProduto: textOf(prod, 'cProd'),
        descricao: textOf(prod, 'xProd'),
        unidade: textOf(prod, 'uCom'),
        quantidade,
        valorUnitario:
          valorUnitario > 0
            ? valorUnitario
            : quantidade > 0
              ? Number((vProd / quantidade).toFixed(4))
              : 0,
        valorTotal: vProd > 0 ? vProd : Number((quantidade * valorUnitario).toFixed(2)),
        lote: textOf(rastro, 'nLote') || textOf(med, 'nLote') || null,
        validade: extractIsoDate(textOf(rastro, 'dVal') || textOf(med, 'dVal')) || null,
      };
    })
    .filter((item): item is ParsedNfeItem => item !== null && item.quantidade > 0);

  const infCpl = textOf(infAdic, 'infCpl');
  const observacoes = infCpl ? infCpl.slice(0, 500) : null;

  return {
    numero,
    serie,
    chaveAcesso,
    dataEmissao,
    emitente: {
      cpfCnpj: emitDoc,
      nome: emitNome,
      fantasia: emitFantasia,
    },
    destinatario: {
      cpfCnpj: destDoc,
      nome: destNome,
    },
    valorProdutos,
    valorFrete,
    valorOutros,
    valorTotal,
    dataVencimento,
    itens,
    observacoes,
  };
}
