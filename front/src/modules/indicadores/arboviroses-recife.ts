import type { ArboviroseRecife } from '@/modules/indicadores/types'

export interface NivelInfoDengue {
  rotulo: string
  // Classes do selo: as cores são as do próprio InfoDengue
  classe: string
}

// Nível de alerta do InfoDengue (DEC-047), de 1 a 4
const NIVEIS: Record<number, NivelInfoDengue> = {
  1: { rotulo: 'Verde', classe: 'bg-green-100 text-green-800' },
  2: { rotulo: 'Amarelo', classe: 'bg-yellow-100 text-yellow-800' },
  3: { rotulo: 'Laranja', classe: 'bg-orange-100 text-orange-800' },
  4: { rotulo: 'Vermelho', classe: 'bg-red-100 text-red-800' },
}

export const nivelInfoDengue = (nivel: number): NivelInfoDengue =>
  NIVEIS[nivel] ?? { rotulo: `Nível ${nivel}`, classe: 'bg-muted text-foreground' }

// A semana mais recente; null sem semanas. O período "AAAA-SEnn" ordena como
// texto.
export function semanaMaisRecente(semanas: ArboviroseRecife[]): ArboviroseRecife | null {
  return semanas.reduce<ArboviroseRecife | null>(
    (maior, s) => (maior === null || s.periodo > maior.periodo ? s : maior),
    null,
  )
}
