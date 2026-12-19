import type {
  CategoriaCultura,
  CategoriaInsumo,
  EspecieAnimal,
  StatusLoteAnimal,
  StatusMaquina,
  StatusTalhaoSafra,
  TipoMaquina,
  TipoUsoTalhao,
  UnidadeInsumo,
  UnidadeProducaoAnimal,
  UnidadeProducaoCultura,
} from '../../types/erp';
import type { BadgeVariant, SelectOption } from '../ui';

export const UF_OPTIONS: SelectOption[] = [
  'SP', 'MG', 'PR', 'RS', 'SC', 'GO', 'MT', 'MS', 'BA', 'TO',
  'MA', 'PI', 'PA', 'RO', 'AC', 'AM', 'AP', 'RR', 'ES', 'RJ',
  'DF', 'CE', 'PE', 'RN', 'PB', 'AL', 'SE',
].map((uf) => ({ value: uf, label: uf }));

export const CORES_MAPA_PRESET = [
  { hex: '#16a34a', label: 'Verde Lavoura' },
  { hex: '#eab308', label: 'Amarelo Grãos' },
  { hex: '#0284c7', label: 'Azul Irrigado' },
  { hex: '#ea580c', label: 'Laranja Café/Frutas' },
  { hex: '#84cc16', label: 'Verde Pastagem' },
  { hex: '#0d9488', label: 'Teal Silvicultura' },
  { hex: '#7c3aed', label: 'Roxo Hortifruti' },
  { hex: '#64748b', label: 'Cinza Benfeitoria' },
];

export const CATEGORIA_FORNECEDOR_SUGESTOES = [
  'Insumos Agrícolas',
  'Sementes e Mudas',
  'Adubos e Fertilizantes',
  'Defensivos',
  'Combustível e Lubrificantes',
  'Ração e Nutrição Animal',
  'Medicamentos Veterinários',
  'Peças e Manutenção',
  'Serviços e Frete',
  'Outros',
];

export const TIPO_CLIENTE_SUGESTOES = [
  'Cooperativa',
  'Cerealista / Trading',
  'Laticínio',
  'Frigorífico',
  'Feira / Varejo Local',
  'Indústria',
  'Consumidor Final',
  'Outros',
];

// Categorias de Insumos
export const CATEGORIA_INSUMO_LABELS: Record<CategoriaInsumo, string> = {
  defensivo: 'Defensivo',
  adubo: 'Adubo / Fertilizante',
  semente: 'Semente / Muda',
  combustivel: 'Combustível',
  racao: 'Ração / Sal Mineral',
  medicamento_vet: 'Medicamento Vet.',
  peca: 'Peça / Manutenção',
  produto_colhido: 'Produto Colhido',
  outros: 'Outros',
};

export const CATEGORIA_INSUMO_BADGE: Record<CategoriaInsumo, BadgeVariant> = {
  defensivo: 'red',
  adubo: 'green',
  semente: 'amber',
  combustivel: 'slate',
  racao: 'purple',
  medicamento_vet: 'blue',
  peca: 'slate',
  produto_colhido: 'green',
  outros: 'slate',
};

export const CATEGORIA_INSUMO_OPTIONS: SelectOption[] = (
  Object.keys(CATEGORIA_INSUMO_LABELS) as CategoriaInsumo[]
).map((key) => ({ value: key, label: CATEGORIA_INSUMO_LABELS[key] }));

export const UNIDADE_INSUMO_OPTIONS: SelectOption[] = [
  { value: 'L', label: 'L (Litro)' },
  { value: 'mL', label: 'mL (Mililitro)' },
  { value: 'kg', label: 'kg (Quilograma)' },
  { value: 'g', label: 'g (Grama)' },
  { value: 'saca', label: 'Saca' },
  { value: 'ton', label: 'ton (Tonelada)' },
  { value: 'dose', label: 'Dose' },
  { value: 'un', label: 'un (Unidade)' },
];

export const UNIDADE_INSUMO_LABELS: Record<UnidadeInsumo, string> = {
  L: 'L',
  mL: 'mL',
  kg: 'kg',
  g: 'g',
  saca: 'saca',
  ton: 'ton',
  dose: 'dose',
  un: 'un',
};

// Talhões
export const TIPO_USO_TALHAO_LABELS: Record<TipoUsoTalhao, string> = {
  lavoura: 'Lavoura',
  pastagem: 'Pastagem',
  silvicultura: 'Silvicultura',
  hortifruti: 'Hortifruti',
  reserva: 'Reserva Legal / APP',
  benfeitoria: 'Benfeitoria / Sede',
};

export const TIPO_USO_TALHAO_BADGE: Record<TipoUsoTalhao, BadgeVariant> = {
  lavoura: 'green',
  pastagem: 'amber',
  silvicultura: 'blue',
  hortifruti: 'purple',
  reserva: 'green',
  benfeitoria: 'slate',
};

export const TIPO_USO_TALHAO_OPTIONS: SelectOption[] = (
  Object.keys(TIPO_USO_TALHAO_LABELS) as TipoUsoTalhao[]
).map((key) => ({ value: key, label: TIPO_USO_TALHAO_LABELS[key] }));

// Culturas
export const CATEGORIA_CULTURA_LABELS: Record<CategoriaCultura, string> = {
  graos: 'Grãos',
  perene: 'Perene',
  hortifruti: 'Hortifruti',
  pastagem: 'Pastagem / Forragem',
  outros: 'Outros',
};

export const CATEGORIA_CULTURA_OPTIONS: SelectOption[] = (
  Object.keys(CATEGORIA_CULTURA_LABELS) as CategoriaCultura[]
).map((key) => ({ value: key, label: CATEGORIA_CULTURA_LABELS[key] }));

export const UNIDADE_PRODUCAO_CULTURA_LABELS: Record<UnidadeProducaoCultura, string> = {
  saca: 'Saca',
  ton: 'Tonelada',
  kg: 'Quilo (kg)',
  caixa: 'Caixa',
  litro: 'Litro',
  arroba: 'Arroba (@)',
};

export const UNIDADE_PRODUCAO_CULTURA_SHORT: Record<UnidadeProducaoCultura, string> = {
  saca: 'sc',
  ton: 't',
  kg: 'kg',
  caixa: 'cx',
  litro: 'L',
  arroba: '@',
};

export const UNIDADE_PRODUCAO_CULTURA_OPTIONS: SelectOption[] = (
  Object.keys(UNIDADE_PRODUCAO_CULTURA_LABELS) as UnidadeProducaoCultura[]
).map((key) => ({ value: key, label: UNIDADE_PRODUCAO_CULTURA_LABELS[key] }));

// Talhão × Safra
export const STATUS_TALHAO_SAFRA_LABELS: Record<StatusTalhaoSafra, string> = {
  planejada: 'Planejada',
  em_andamento: 'Em andamento',
  colhida: 'Colhida',
  encerrada: 'Encerrada',
};

export const STATUS_TALHAO_SAFRA_BADGE: Record<StatusTalhaoSafra, BadgeVariant> = {
  planejada: 'blue',
  em_andamento: 'amber',
  colhida: 'green',
  encerrada: 'slate',
};

export const STATUS_TALHAO_SAFRA_OPTIONS: SelectOption[] = (
  Object.keys(STATUS_TALHAO_SAFRA_LABELS) as StatusTalhaoSafra[]
).map((key) => ({ value: key, label: STATUS_TALHAO_SAFRA_LABELS[key] }));

// Animais / Rebanho
export const ESPECIE_ANIMAL_LABELS: Record<EspecieAnimal, string> = {
  bovino_corte: 'Bovino de Corte',
  bovino_leite: 'Bovino de Leite',
  suino: 'Suíno',
  aves: 'Aves',
  ovino: 'Ovino / Caprino',
  equino: 'Equino',
  outros: 'Outros',
};

export const ESPECIE_ANIMAL_BADGE: Record<EspecieAnimal, BadgeVariant> = {
  bovino_corte: 'amber',
  bovino_leite: 'blue',
  suino: 'purple',
  aves: 'amber',
  ovino: 'green',
  equino: 'slate',
  outros: 'slate',
};

export const ESPECIE_ANIMAL_OPTIONS: SelectOption[] = (
  Object.keys(ESPECIE_ANIMAL_LABELS) as EspecieAnimal[]
).map((key) => ({ value: key, label: ESPECIE_ANIMAL_LABELS[key] }));

export const UNIDADE_PRODUCAO_ANIMAL_LABELS: Record<UnidadeProducaoAnimal, string> = {
  arroba: 'Arroba (@)',
  litro: 'Litro (L)',
  kg: 'Quilo (kg)',
  cabeca: 'Cabeça (cab)',
  duzia: 'Dúzia (dz)',
};

export const UNIDADE_PRODUCAO_ANIMAL_SHORT: Record<UnidadeProducaoAnimal, string> = {
  arroba: '@',
  litro: 'L',
  kg: 'kg',
  cabeca: 'cab',
  duzia: 'dz',
};

export const UNIDADE_PRODUCAO_ANIMAL_OPTIONS: SelectOption[] = (
  Object.keys(UNIDADE_PRODUCAO_ANIMAL_LABELS) as UnidadeProducaoAnimal[]
).map((key) => ({ value: key, label: UNIDADE_PRODUCAO_ANIMAL_LABELS[key] }));

export const STATUS_LOTE_ANIMAL_LABELS: Record<StatusLoteAnimal, string> = {
  ativo: 'Ativo',
  vendido: 'Vendido',
  encerrado: 'Encerrado',
};

export const STATUS_LOTE_ANIMAL_BADGE: Record<StatusLoteAnimal, BadgeVariant> = {
  ativo: 'green',
  vendido: 'blue',
  encerrado: 'slate',
};

export const STATUS_LOTE_ANIMAL_OPTIONS: SelectOption[] = (
  Object.keys(STATUS_LOTE_ANIMAL_LABELS) as StatusLoteAnimal[]
).map((key) => ({ value: key, label: STATUS_LOTE_ANIMAL_LABELS[key] }));

// Máquinas
export const TIPO_MAQUINA_LABELS: Record<TipoMaquina, string> = {
  trator: 'Trator',
  pulverizador: 'Pulverizador',
  colheitadeira: 'Colheitadeira',
  plantadeira: 'Plantadeira',
  implemento: 'Implemento',
  caminhao: 'Caminhão / Utilitário',
  ordenha: 'Ordenhadeira',
  outros: 'Outros',
};

export const TIPO_MAQUINA_OPTIONS: SelectOption[] = (
  Object.keys(TIPO_MAQUINA_LABELS) as TipoMaquina[]
).map((key) => ({ value: key, label: TIPO_MAQUINA_LABELS[key] }));

export const STATUS_MAQUINA_LABELS: Record<StatusMaquina, string> = {
  operacional: 'Operacional',
  manutencao: 'Em manutenção',
  inativo: 'Inativo',
};

export const STATUS_MAQUINA_BADGE: Record<StatusMaquina, BadgeVariant> = {
  operacional: 'green',
  manutencao: 'amber',
  inativo: 'slate',
};

export const STATUS_MAQUINA_OPTIONS: SelectOption[] = (
  Object.keys(STATUS_MAQUINA_LABELS) as StatusMaquina[]
).map((key) => ({ value: key, label: STATUS_MAQUINA_LABELS[key] }));
