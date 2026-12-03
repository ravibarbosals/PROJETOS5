import type { Territorio } from '@/modules/territorios/types'

// Catálogo do gold (DEC-048), como o GET /territorios devolve.
export const TERRITORIOS: Territorio[] = [
  { nome: 'Recife', tipo: 'MUNICIPIO', pai: null },
  { nome: 'DS I', tipo: 'DS', pai: 'Recife' },
  { nome: 'DS II', tipo: 'DS', pai: 'Recife' },
  { nome: 'DS III', tipo: 'DS', pai: 'Recife' },
  { nome: 'DS IV', tipo: 'DS', pai: 'Recife' },
  { nome: 'DS V', tipo: 'DS', pai: 'Recife' },
  { nome: 'DS VI', tipo: 'DS', pai: 'Recife' },
  { nome: 'DS VII', tipo: 'DS', pai: 'Recife' },
  { nome: 'DS VIII', tipo: 'DS', pai: 'Recife' },
]
