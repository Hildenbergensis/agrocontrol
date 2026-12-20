// Tipos canônicos do AgroControl ERP Rural Familiar
// Alinhados 1:1 com o schema PostgreSQL de 20 tabelas (supabase/migrations/001_initial_schema.sql).

export type PapelOrganizacao = 'admin' | 'gestor' | 'operador_campo' | 'visualizador';

export type TipoUsoTalhao =
  | 'lavoura'
  | 'pastagem'
  | 'silvicultura'
  | 'hortifruti'
  | 'reserva'
  | 'benfeitoria';

export type CategoriaCultura = 'graos' | 'perene' | 'hortifruti' | 'pastagem' | 'outros';

export type UnidadeProducaoCultura = 'saca' | 'ton' | 'kg' | 'caixa' | 'litro' | 'arroba';

export type StatusTalhaoSafra = 'planejada' | 'em_andamento' | 'colhida' | 'encerrada';

export type EspecieAnimal =
  | 'bovino_corte'
  | 'bovino_leite'
  | 'suino'
  | 'aves'
  | 'ovino'
  | 'equino'
  | 'outros';

export type UnidadeProducaoAnimal = 'arroba' | 'litro' | 'kg' | 'cabeca' | 'duzia';

export type StatusLoteAnimal = 'ativo' | 'vendido' | 'encerrado';

export type TipoMaquina =
  | 'trator'
  | 'pulverizador'
  | 'colheitadeira'
  | 'plantadeira'
  | 'implemento'
  | 'caminhao'
  | 'ordenha'
  | 'outros';

export type StatusMaquina = 'operacional' | 'manutencao' | 'inativo';

export type CategoriaInsumo =
  | 'defensivo'
  | 'adubo'
  | 'semente'
  | 'combustivel'
  | 'racao'
  | 'medicamento_vet'
  | 'peca'
  | 'produto_colhido'
  | 'outros';

export type UnidadeInsumo = 'L' | 'mL' | 'kg' | 'g' | 'saca' | 'ton' | 'dose' | 'un';

export type TipoCotacao = 'cotacao' | 'pedido';

export type StatusCotacao =
  | 'rascunho'
  | 'enviada'
  | 'respondida'
  | 'aprovada'
  | 'pedido_emitido'
  | 'recebida'
  | 'cancelada';

export type TipoAtividade =
  | 'pulverizacao_defensivo'
  | 'adubacao'
  | 'plantio'
  | 'colheita'
  | 'preparo_solo'
  | 'irrigacao'
  | 'manejo_animal'
  | 'vacinacao'
  | 'ordenha'
  | 'manutencao_maquina'
  | 'outros';

export type StatusAtividade = 'planejada' | 'realizada' | 'cancelada';

export type SyncStatus = 'local' | 'synced' | 'pending';

export type TipoMovimentacaoEstoque =
  | 'entrada_nf'
  | 'saida_atividade'
  | 'ajuste_positivo'
  | 'ajuste_negativo'
  | 'devolucao';

export type TipoLancamentoFinanceiro = 'pagar' | 'receber';

export type StatusLancamentoFinanceiro = 'pendente' | 'pago' | 'recebido' | 'atrasado' | 'cancelado';

export type CentroCustoTipo =
  | 'fazenda'
  | 'talhao'
  | 'cultura_safra'
  | 'lote_animal'
  | 'maquina'
  | 'administrativo';

export type GeoJsonPolygon = {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: number[][][] | number[][][][];
};

// 1. organizacoes
export interface Organizacao {
  id: string;
  nome: string;
  cnpj_cpf: string | null;
  email_contato: string | null;
  telefone: string | null;
  cidade: string | null;
  uf: string;
  created_at: string;
}

// 2. membros_organizacao
export interface MembroOrganizacao {
  id: string;
  organizacao_id: string;
  user_id: string;
  nome: string;
  papel: PapelOrganizacao;
  created_at: string;
}

// 3. fazendas
export interface Fazenda {
  id: string;
  organizacao_id: string;
  nome: string;
  cpf_cnpj: string | null;
  codigo_car: string | null;
  municipio: string | null;
  uf: string;
  area_total_ha: number;
  latitude: number | null;
  longitude: number | null;
  poligono_geojson: GeoJsonPolygon | null;
  observacoes: string | null;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

// 3.1. fazenda_cars (múltiplos CARs / divisões por propriedade)
export interface FazendaCar {
  id: string;
  organizacao_id: string;
  fazenda_id: string;
  codigo_car: string;
  apelido: string | null;
  municipio: string | null;
  uf: string;
  area_ha: number;
  situacao: string | null;
  poligono_geojson: GeoJsonPolygon | null;
  created_at: string;
  updated_at: string;
}

// 4. talhoes
export interface Talhao {
  id: string;
  organizacao_id: string;
  fazenda_id: string;
  nome: string;
  codigo: string | null;
  area_ha: number;
  tipo_uso: TipoUsoTalhao;
  cor_mapa: string;
  poligono_geojson: GeoJsonPolygon | null;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

// 5. safras
export interface Safra {
  id: string;
  organizacao_id: string;
  nome: string;
  data_inicio: string; // YYYY-MM-DD
  data_fim: string | null; // YYYY-MM-DD | null (safra em aberto)
  ativa: boolean;
  created_at: string;
}

// 6. culturas
export interface Cultura {
  id: string;
  organizacao_id: string;
  nome: string;
  categoria: CategoriaCultura;
  unidade_producao: UnidadeProducaoCultura;
  peso_saca_kg: number;
  created_at: string;
}

// 7. talhao_safras
export interface TalhaoSafra {
  id: string;
  organizacao_id: string;
  talhao_id: string;
  safra_id: string;
  cultura_id: string;
  area_plantada_ha: number;
  data_plantio: string | null;
  data_colheita_prevista: string | null;
  data_colheita_real: string | null;
  producao_estimada: number;
  producao_realizada: number;
  unidade_producao: UnidadeProducaoCultura;
  status: StatusTalhaoSafra;
  created_at: string;
  updated_at: string;
}

// 8. lotes_animais
export interface LoteAnimal {
  id: string;
  organizacao_id: string;
  fazenda_id: string;
  talhao_id: string | null;
  safra_id: string | null;
  nome: string;
  especie: EspecieAnimal;
  raca: string | null;
  quantidade_cabecas: number;
  peso_medio_kg: number | null;
  producao_unidade: UnidadeProducaoAnimal;
  producao_acumulada: number;
  status: StatusLoteAnimal;
  observacoes: string | null;
  created_at: string;
  updated_at: string;
}

// 9. fornecedores
export interface Fornecedor {
  id: string;
  organizacao_id: string;
  nome_razao_social: string;
  nome_fantasia: string | null;
  cpf_cnpj: string | null;
  email: string | null;
  telefone: string | null;
  cidade: string | null;
  uf: string | null;
  categoria: string | null;
  observacoes: string | null;
  ativo: boolean;
  created_at: string;
}

// 10. clientes
export interface Cliente {
  id: string;
  organizacao_id: string;
  nome_razao_social: string;
  cpf_cnpj: string | null;
  inscricao_estadual: string | null;
  email: string | null;
  telefone: string | null;
  cidade: string | null;
  uf: string | null;
  tipo: string | null;
  observacoes: string | null;
  ativo: boolean;
  created_at: string;
}

// 11. maquinas
export interface Maquina {
  id: string;
  organizacao_id: string;
  fazenda_id: string | null;
  nome: string;
  tipo: TipoMaquina;
  marca_modelo: string | null;
  ano: number | null;
  placa_serie: string | null;
  horimetro_atual: number;
  custo_hora_estimado: number;
  status: StatusMaquina;
  created_at: string;
}

export type TipoCategoriaPersonalizada = 'insumo' | 'despesa' | 'receita';

export interface CategoriaPersonalizada {
  id: string;
  organizacao_id: string;
  parent_id: string | null;
  nome: string;
  tipo: TipoCategoriaPersonalizada;
  descricao: string | null;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

// 12. insumos
export interface Insumo {
  id: string;
  organizacao_id: string;
  nome: string;
  codigo_interno: string | null;
  categoria: CategoriaInsumo;
  subcategoria_id?: string | null;
  unidade: UnidadeInsumo;
  estoque_atual: number;
  estoque_minimo: number;
  custo_medio: number;
  principio_ativo: string | null;
  carencia_dias: number;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

// 13. cotacoes
export interface Cotacao {
  id: string;
  organizacao_id: string;
  numero_sequencial: number;
  tipo: TipoCotacao;
  fazenda_id: string | null;
  fornecedor_id: string;
  data_emissao: string; // YYYY-MM-DD
  validade_dias: number;
  prazo_entrega: string | null;
  condicao_pagamento: string | null;
  status: StatusCotacao;
  email_destinatario: string | null;
  email_enviado_em: string | null;
  assunto_email: string | null;
  corpo_email: string | null;
  valor_total_estimado: number;
  observacoes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// 14. cotacao_itens
export interface CotacaoItem {
  id: string;
  organizacao_id: string;
  cotacao_id: string;
  insumo_id: string | null;
  descricao: string;
  unidade: string;
  quantidade: number;
  valor_unitario: number;
  valor_total: number;
}

// 15. notas_fiscais_entrada
export interface NotaFiscalEntrada {
  id: string;
  organizacao_id: string;
  fazenda_id: string | null;
  fornecedor_id: string;
  cotacao_id: string | null;
  numero: string;
  serie: string | null;
  chave_acesso: string | null;
  data_emissao: string; // YYYY-MM-DD
  data_entrada: string; // YYYY-MM-DD
  valor_produtos: number;
  valor_frete: number;
  valor_outros: number;
  valor_total: number;
  xml_referencia: string | null;
  observacoes: string | null;
  gerar_conta_pagar: boolean;
  created_by: string | null;
  created_at: string;
}

// 16. notas_fiscais_entrada_itens
export interface NotaFiscalEntradaItem {
  id: string;
  organizacao_id: string;
  nota_fiscal_id: string;
  insumo_id: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  valor_unitario: number;
  valor_total: number;
  lote_fabricante?: string | null;
  data_validade?: string | null;
}

// 17. atividades
export interface Atividade {
  id: string;
  organizacao_id: string;
  client_uuid: string;
  tipo: TipoAtividade;
  titulo: string;
  data_atividade: string; // YYYY-MM-DD
  fazenda_id: string;
  talhao_id: string | null;
  talhao_safra_id: string | null;
  lote_animal_id: string | null;
  maquina_id: string | null;
  horas_maquina: number;
  custo_maquina_estimado: number;
  area_trabalhada_ha: number | null;
  responsavel: string | null;
  clima: string | null;
  condicao_aplicacao: string | null;
  observacoes: string | null;
  status: StatusAtividade;
  sync_status: SyncStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// 18. atividade_insumos
export interface AtividadeInsumo {
  id: string;
  organizacao_id: string;
  atividade_id: string;
  insumo_id: string;
  quantidade: number;
  unidade: string;
  dose_por_ha: number | null;
  custo_unitario_momento: number;
  custo_total: number;
}

// 19. movimentacoes_estoque
export interface MovimentacaoEstoque {
  id: string;
  organizacao_id: string;
  insumo_id: string;
  tipo: TipoMovimentacaoEstoque;
  quantidade: number;
  custo_unitario: number;
  valor_total: number;
  nota_fiscal_item_id: string | null;
  atividade_insumo_id: string | null;
  observacao: string | null;
  data_movimentacao: string;
  created_by: string | null;
}

// 20. financeiro_lancamentos
export interface FinanceiroLancamento {
  id: string;
  organizacao_id: string;
  tipo: TipoLancamentoFinanceiro;
  descricao: string;
  categoria: string;
  valor: number;
  data_emissao: string; // YYYY-MM-DD
  data_vencimento: string; // YYYY-MM-DD
  data_liquidacao: string | null;
  status: StatusLancamentoFinanceiro;
  forma_pagamento: string | null;
  fornecedor_id: string | null;
  cliente_id: string | null;
  nota_fiscal_entrada_id: string | null;
  nf_emitida_numero: string | null;
  nf_emitida_serie: string | null;
  nf_emitida_chave: string | null;
  nf_emitida_data: string | null;
  quantidade_vendida: number | null;
  unidade_vendida: string | null;
  centro_custo_tipo: CentroCustoTipo;
  fazenda_id: string | null;
  talhao_id: string | null;
  talhao_safra_id: string | null;
  lote_animal_id: string | null;
  maquina_id: string | null;
  observacoes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// Tipos derivados / analíticos
export interface CustoTalhaoSafra {
  talhao_safra_id: string;
  fazenda_id: string;
  fazenda_nome: string;
  talhao_id: string;
  talhao_nome: string;
  safra_id: string;
  safra_nome: string;
  cultura_id: string;
  cultura_nome: string;
  unidade_producao: UnidadeProducaoCultura;
  area_plantada_ha: number;
  producao_estimada: number;
  producao_realizada: number;
  custo_insumos: number;
  custo_maquinas: number;
  custo_financeiro_direto: number;
  custo_total: number;
  custo_por_hectare: number;
  custo_por_unidade_estimada: number;
  custo_por_unidade_realizada: number;
  receita_total: number;
  margem_bruta: number;
}

export interface CustoLoteAnimal {
  lote_animal_id: string;
  fazenda_id: string;
  fazenda_nome: string;
  lote_nome: string;
  especie: EspecieAnimal;
  quantidade_cabecas: number;
  producao_unidade: UnidadeProducaoAnimal;
  producao_acumulada: number;
  custo_insumos_manejo: number;
  custo_financeiro_direto: number;
  custo_total: number;
  custo_por_cabeca: number;
  custo_por_unidade_producao: number;
  receita_total: number;
  margem_bruta: number;
}

export type TipoEventoCalendario =
  | 'pagar'
  | 'receber'
  | 'defensivo'
  | 'adubo'
  | 'manejo_animal'
  | 'outra_atividade';

export interface EventoCalendario {
  id: string;
  data: string; // YYYY-MM-DD
  titulo: string;
  subtitulo: string;
  tipo: TipoEventoCalendario;
  valor?: number;
  status?: string;
  origemId: string;
  origemTipo: 'financeiro' | 'atividade';
}

export interface ApontamentoInsumoInput {
  insumo_id: string;
  quantidade: number;
  unidade?: string;
  dose_por_ha?: number | null;
  custo_unitario_momento?: number;
}

export interface RegistrarApontamentoInput {
  client_uuid?: string;
  origem_offline?: boolean;
  tipo: TipoAtividade;
  titulo: string;
  data_atividade: string;
  fazenda_id: string;
  talhao_id?: string | null;
  talhao_safra_id?: string | null;
  lote_animal_id?: string | null;
  maquina_id?: string | null;
  horas_maquina?: number;
  custo_maquina_estimado?: number;
  area_trabalhada_ha?: number | null;
  responsavel?: string | null;
  clima?: string | null;
  condicao_aplicacao?: string | null;
  observacoes?: string | null;
  status?: StatusAtividade;
  insumos: ApontamentoInsumoInput[];
}

export interface PendingOfflineApontamento {
  client_uuid: string;
  organizacao_id?: string;
  created_at: string;
  payload: RegistrarApontamentoInput;
  tentativas: number;
  ultimo_erro?: string;
}

export interface NotaFiscalEntradaItemInput {
  insumo_id: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  valor_unitario: number;
  lote_fabricante?: string | null;
  data_validade?: string | null;
}

export interface RegistrarNotaFiscalInput {
  fazenda_id?: string | null;
  fornecedor_id: string;
  cotacao_id?: string | null;
  numero: string;
  serie?: string | null;
  chave_acesso?: string | null;
  data_emissao: string;
  data_entrada: string;
  valor_frete?: number;
  valor_outros?: number;
  xml_referencia?: string | null;
  observacoes?: string | null;
  gerar_conta_pagar: boolean;
  data_vencimento_conta?: string;
  forma_pagamento?: string;
  centro_custo_tipo?: CentroCustoTipo;
  talhao_id?: string | null;
  talhao_safra_id?: string | null;
  lote_animal_id?: string | null;
  maquina_id?: string | null;
  itens: NotaFiscalEntradaItemInput[];
}

export interface SnapshotDadosErp {
  organizacao: Organizacao | null;
  membros: MembroOrganizacao[];
  fazendas: Fazenda[];
  fazendaCars: FazendaCar[];
  categoriasPersonalizadas: CategoriaPersonalizada[];
  talhoes: Talhao[];
  safras: Safra[];
  culturas: Cultura[];
  talhaoSafras: TalhaoSafra[];
  lotesAnimais: LoteAnimal[];
  fornecedores: Fornecedor[];
  clientes: Cliente[];
  maquinas: Maquina[];
  insumos: Insumo[];
  cotacoes: Cotacao[];
  cotacaoItens: CotacaoItem[];
  notasFiscaisEntrada: NotaFiscalEntrada[];
  notasFiscaisEntradaItens: NotaFiscalEntradaItem[];
  atividades: Atividade[];
  atividadeInsumos: AtividadeInsumo[];
  movimentacoesEstoque: MovimentacaoEstoque[];
  financeiroLancamentos: FinanceiroLancamento[];
  updatedAt: string;
}

export interface CarSpResult {
  codigo_car: string;
  municipio?: string;
  uf?: string;
  area_ha?: number;
  situacao?: string;
  fonte?: string;
  poligono_geojson?: GeoJsonPolygon | null;
  aviso?: string;
}
