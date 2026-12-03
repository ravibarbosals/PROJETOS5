import { describe, expect, it } from 'vitest'
import { nivelInfoDengue, semanaMaisRecente } from '@/modules/indicadores/arboviroses-recife'
import type { ArboviroseRecife } from '@/modules/indicadores/types'

const semana = (periodo: string): ArboviroseRecife => ({
  indicador: 'dengue',
  periodo,
  inicio_semana: '2026-11-08',
  casos: 1,
  casos_estimados: 1,
  casos_estimados_min: 1,
  casos_estimados_max: 1,
  nivel: 1,
  rt: null,
  fonte: 'infodengue',
  fonte_atualizada_em: null,
})

describe('semanaMaisRecente', () => {
  it('pega a semana mais recente, em qualquer ordem e virando o ano', () => {
    const recente = semanaMaisRecente([
      semana('2025-SE52'),
      semana('2026-SE02'),
      semana('2026-SE01'),
    ])

    expect(recente?.periodo).toBe('2026-SE02')
  })

  it('devolve null sem semanas', () => {
    expect(semanaMaisRecente([])).toBeNull()
  })
})

describe('nivelInfoDengue', () => {
  it.each([
    [1, 'Verde'],
    [2, 'Amarelo'],
    [3, 'Laranja'],
    [4, 'Vermelho'],
  ])('nível %i é %s', (nivel, rotulo) => {
    expect(nivelInfoDengue(nivel).rotulo).toBe(rotulo)
  })

  it('mostra o número quando o nível é desconhecido', () => {
    expect(nivelInfoDengue(5).rotulo).toBe('Nível 5')
  })
})
