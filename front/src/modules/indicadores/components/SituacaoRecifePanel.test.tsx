import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SituacaoRecifePanel } from '@/modules/indicadores/components/SituacaoRecifePanel'
import { listarArbovirosesRecife } from '@/modules/indicadores/service/indicadores.service'
import type { ArboviroseRecife } from '@/modules/indicadores/types'
import { renderWithQuery } from '@/test/render'

vi.mock('@/modules/indicadores/service/indicadores.service', () => ({
  listarArbovirosesRecife: vi.fn(),
}))

const listarMock = vi.mocked(listarArbovirosesRecife)

const semana = (periodo: string, dados: Partial<ArboviroseRecife> = {}): ArboviroseRecife => ({
  indicador: 'dengue',
  periodo,
  inicio_semana: '2026-11-08',
  casos: 12,
  casos_estimados: 14.6,
  casos_estimados_min: 10,
  casos_estimados_max: 1200,
  nivel: 3,
  rt: 1.2,
  fonte: 'infodengue',
  fonte_atualizada_em: '2026-11-28T13:00:00Z',
  ...dados,
})

const cartao = (rotulo: string) => screen.getByText(rotulo).closest('div')!.parentElement!

describe('SituacaoRecifePanel (DEC-047)', () => {
  beforeEach(() => {
    listarMock.mockReset()
  })

  it('mostra a semana mais recente com nível, casos e a estimativa rotulada', async () => {
    listarMock.mockResolvedValue([semana('2026-SE46'), semana('2026-SE45', { nivel: 1 })])

    renderWithQuery(<SituacaoRecifePanel agravo="chikungunya" />)

    expect(await screen.findByText('Laranja')).toBeInTheDocument()
    expect(listarMock).toHaveBeenCalledWith('chikungunya')
    expect(screen.getByText('Nível de alerta na SE46 de 2026:')).toBeInTheDocument()
    expect(within(cartao('Casos notificados')).getByText('12')).toBeInTheDocument()
    expect(within(cartao('Casos estimados')).getByText('15')).toBeInTheDocument()
    expect(
      within(cartao('Casos estimados')).getByText('Estimativa do InfoDengue: 10 a 1.200'),
    ).toBeInTheDocument()
  })

  it('mostra a fonte com a data no horário do Recife (RN-007)', async () => {
    listarMock.mockResolvedValue([semana('2026-SE46')])

    renderWithQuery(<SituacaoRecifePanel agravo="dengue" />)

    expect(
      await screen.findByText(
        'Fonte: InfoDengue (Fiocruz/FGV), Recife inteiro, sem recorte por bairro · atualizada em 28/11/2026 10:00',
      ),
    ).toBeInTheDocument()
  })

  it('não inventa data quando a fonte não tem registro (RN-007)', async () => {
    listarMock.mockResolvedValue([semana('2026-SE46', { fonte_atualizada_em: null })])

    renderWithQuery(<SituacaoRecifePanel agravo="dengue" />)

    expect(await screen.findByText(/sem informação de atualização/)).toBeInTheDocument()
  })

  it('avisa quando ainda não há semanas', async () => {
    listarMock.mockResolvedValue([])

    renderWithQuery(<SituacaoRecifePanel agravo="dengue" />)

    expect(await screen.findByText('Sem semanas do InfoDengue ainda.')).toBeInTheDocument()
  })
})
