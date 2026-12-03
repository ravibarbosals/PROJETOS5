import { describe, expect, it } from 'vitest'
import {
  areasPrioritarias,
  atualizacaoDaFonte,
  corDaChuva,
  corDoAlerta,
  corDoRisco,
  enquadramento,
  LEGENDA_ALERTA,
  LEGENDA_CHUVA,
  LEGENDA_RISCO,
  pessoasEmRisco,
  populacaoTotal,
  rotuloDaChuva,
  rotuloDaPrioridade,
  rotuloDoRisco,
} from '@/modules/mapa/camadas'
import type { DistritoMapa } from '@/modules/mapa/types'

const distrito = (populacao: number | null, extra: Partial<DistritoMapa> = {}): DistritoMapa => ({
  nome: 'DS I',
  numero: 1,
  limite: null,
  populacao,
  chuva_24h_mm: null,
  pluviometros: 2,
  alerta_nivel: null,
  prioridade: null,
  ...extra,
})

const cor = (legenda: { rotulo: string; cor: string }[], rotulo: string) =>
  legenda.find((i) => i.rotulo === rotulo)!.cor

describe('camadas do mapa (DEC-038)', () => {
  it('pinta o alerta pelo nível, e cinza sem alerta ativo', () => {
    expect(corDoAlerta('ALTO')).toBe(cor(LEGENDA_ALERTA, 'Alerta alto'))
    expect(corDoAlerta('MODERADO')).toBe(cor(LEGENDA_ALERTA, 'Alerta moderado'))
    expect(corDoAlerta(null)).toBe(cor(LEGENDA_ALERTA, 'Sem alerta ativo'))
  })

  it.each([
    [0, 'Sem chuva'],
    [0.1, 'Até 5 mm'],
    [4.9, 'Até 5 mm'],
    [5, '5 a 25 mm'],
    [25, '25 a 50 mm'],
    [50, '50 mm ou mais'],
    [180, '50 mm ou mais'],
    [null, 'Sem leitura ou sem pluviômetro'],
  ])('chuva de %s mm cai na faixa "%s" (PR-031)', (mm, faixa) => {
    expect(corDaChuva(mm)).toBe(cor(LEGENDA_CHUVA, faixa))
  })

  it('diz "sem pluviômetro" no distrito sem estação, e não "sem leitura" (DEC-049)', () => {
    expect(rotuloDaChuva(distrito(1, { pluviometros: 0 }))).toBe('sem pluviômetro')
    expect(rotuloDaChuva(distrito(1, { pluviometros: 0, chuva_24h_mm: 3 }))).toBe(
      'sem pluviômetro',
    )
    expect(rotuloDaChuva(distrito(1))).toBe('sem leitura')
    expect(rotuloDaChuva(distrito(1, { chuva_24h_mm: 12.4 }))).toBe('12,4 mm')
    expect(rotuloDaChuva(distrito(1, { chuva_24h_mm: 0 }))).toBe('0 mm')
  })

  it('pinta o ponto de risco pelo nível da Defesa Civil', () => {
    expect(corDoRisco(4)).toBe(cor(LEGENDA_RISCO, 'Nível 4'))
    expect(corDoRisco(1)).toBe(cor(LEGENDA_RISCO, 'Nível 1'))
    expect(corDoRisco(null)).toBe(LEGENDA_RISCO[4].cor)
    expect(rotuloDoRisco(3)).toBe('Nível 3')
    expect(rotuloDoRisco(null)).toBe('Sem nível')
  })

  it('soma a população do Recife só com todos os distritos (PR-030)', () => {
    expect(populacaoTotal([distrito(73_764), distrito(244_453)])).toBe(318_217)
    expect(populacaoTotal([distrito(73_764), distrito(null)])).toBeNull()
    expect(populacaoTotal([])).toBeNull()
  })

  it('fonte sem coleta fica sem data, nunca a hora atual (RN-007 #2)', () => {
    const fontes = [{ fonte: 'openmeteo', ultima_atualizacao: '2026-11-21T10:00:00Z' }]

    expect(atualizacaoDaFonte(fontes, 'openmeteo')).toBe('2026-11-21T10:00:00Z')
    expect(atualizacaoDaFonte(fontes, 'ibge_populacao')).toBeNull()
  })

  it('enquadra os limites dos distritos, e null sem limite gravado', () => {
    const comLimite = (coordenadas: number[][]): DistritoMapa =>
      distrito(1, { limite: { type: 'MultiPolygon', coordinates: [[coordenadas]] } })

    expect(
      enquadramento([
        comLimite([
          [-34.95, -8.15],
          [-34.9, -8.1],
        ]),
        comLimite([[-34.87, -7.93]]),
        distrito(1),
      ]),
    ).toEqual([
      [-8.15, -34.95],
      [-7.93, -34.87],
    ])
    expect(enquadramento([distrito(1)])).toBeNull()
  })

  it('lista os prioritários na ordem da API e soma a população deles (RN-017)', () => {
    const distritos: DistritoMapa[] = [
      distrito(73_764, { numero: 1, prioridade: 2 }),
      distrito(210_249, { numero: 2 }),
      distrito(null, { numero: 3, prioridade: 3 }),
      distrito(244_453, { numero: 6, prioridade: 1 }),
    ]

    expect(areasPrioritarias(distritos).map((d) => d.numero)).toEqual([6, 1, 3])
    expect(pessoasEmRisco(distritos)).toBe(318_217)
    expect(pessoasEmRisco([distrito(100)])).toBe(0)
  })

  it('escreve a prioridade como ordinal, e travessão sem prioridade', () => {
    expect(rotuloDaPrioridade(1)).toBe('1ª')
    expect(rotuloDaPrioridade(null)).toBe('—')
  })
})
