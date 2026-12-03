import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PessoasEmRiscoPanel } from '@/modules/indicadores/components/PessoasEmRiscoPanel'
import { consultarMapa } from '@/modules/mapa/service/mapa.service'
import type { DistritoMapa, Mapa } from '@/modules/mapa/types'
import { renderWithQuery } from '@/test/render'

vi.mock('@/modules/mapa/service/mapa.service', () => ({ consultarMapa: vi.fn() }))

const consultarMock = vi.mocked(consultarMapa)

const distrito = (
  numero: number,
  nome: string,
  extra: Partial<DistritoMapa> = {},
): DistritoMapa => ({
  nome,
  numero,
  limite: null,
  populacao: 100_000,
  chuva_24h_mm: null,
  pluviometros: 1,
  alerta_nivel: null,
  prioridade: null,
  ...extra,
})

const mapa = (distritos: DistritoMapa[]): Mapa => ({ distritos, areas_risco: [], fontes: [] })

describe('PessoasEmRiscoPanel (REQ-010, RN-017)', () => {
  beforeEach(() => {
    consultarMock.mockReset()
  })

  it('soma a população dos prioritários e lista na ordem da prioridade', async () => {
    consultarMock.mockResolvedValue(
      mapa([
        distrito(1, 'DS I', { populacao: 73_764, alerta_nivel: 'ALTO', prioridade: 2 }),
        distrito(2, 'DS II', { populacao: 210_249 }),
        distrito(6, 'DS VI', { populacao: 244_453, alerta_nivel: 'MODERADO', prioridade: 1 }),
      ]),
    )
    renderWithQuery(<PessoasEmRiscoPanel />)

    expect(await screen.findByText('318.217', { selector: 'p' })).toBeInTheDocument()
    const tabela = screen.getByRole('table', { name: 'Áreas prioritárias' })
    const linhas = within(tabela).getAllByRole('row').map((l) => l.textContent)
    expect(linhas).toEqual([
      'PrioridadeDistritoAlertaPopulação residente',
      '1ªDS VIMODERADO244.453',
      '2ªDS IALTO73.764',
    ])
  })

  it('sem distrito com alerta ativo, zero pessoas em risco', async () => {
    consultarMock.mockResolvedValue(mapa([distrito(1, 'DS I')]))
    renderWithQuery(<PessoasEmRiscoPanel />)

    expect(await screen.findByText('Nenhum distrito com alerta ativo.')).toBeInTheDocument()
    expect(screen.getByText('0', { selector: 'p' })).toBeInTheDocument()
  })

  it('mostra o erro com "Tentar de novo"', async () => {
    consultarMock.mockRejectedValue(new Error('falhou'))
    renderWithQuery(<PessoasEmRiscoPanel />)

    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })
})
