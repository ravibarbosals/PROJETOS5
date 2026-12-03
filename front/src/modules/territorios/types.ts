// GET /territorios (MOD-005, DEC-048): o Recife e os 8 Distritos Sanitários.
export type TipoTerritorio = 'MUNICIPIO' | 'DS'

export interface Territorio {
  nome: string
  tipo: TipoTerritorio
  /** O Recife para os distritos; null no município */
  pai: string | null
}

// Território da visão geral (DEC-048), usado enquanto o catálogo carrega.
export const TERRITORIO_PADRAO = 'Recife'
