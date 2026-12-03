import type { NivelAlerta } from '@/modules/alertas/types'

// GET /mapa (MOD-005, DEC-038, DEC-048, TASK-062, TASK-085).
export interface LimiteDistrito {
  type: 'MultiPolygon'
  /** Longitude/latitude, na ordem do GeoJSON */
  coordinates: number[][][][]
}

export interface DistritoMapa {
  /** "DS I" a "DS VIII" */
  nome: string
  /** Número do Distrito Sanitário, 1 a 8 */
  numero: number
  /** null enquanto a pipeline não gravou o limite */
  limite: LimiteDistrito | null
  /** População residente, Censo 2022 (PR-030) */
  populacao: number | null
  /** Maior acumulado de 24 h entre os pluviômetros do distrito (DEC-034) */
  chuva_24h_mm: number | null
  /** Pluviômetros com leitura em 7 dias; 0 = distrito sem pluviômetro (DEC-049) */
  pluviometros: number
  /** Maior nível entre os alertas ativos do próprio distrito */
  alerta_nivel: NivelAlerta | null
  /** Posição entre as áreas prioritárias (RN-017), 1 = maior população; null se não é */
  prioridade: number | null
}

export interface AreaRisco {
  id: number
  territorio: string
  bairro: string
  localidade: string
  endereco: string
  descricao: string
  /** 1 a 4; null em ponto de lona, deslizamento ou não informado */
  nivel: number | null
  latitude: number
  longitude: number
}

export interface FonteDoMapa {
  fonte: string
  ultima_atualizacao: string
}

export interface Mapa {
  distritos: DistritoMapa[]
  areas_risco: AreaRisco[]
  fontes: FonteDoMapa[]
}

// O que pinta os distritos (DEC-038)
export type CamadaDistrito = 'alerta' | 'chuva'
