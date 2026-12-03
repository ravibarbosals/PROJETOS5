import { http } from '@/lib/http'
import type { Intervalo } from '@/lib/periodo'
import type {
  AgravoInfoDengue,
  ArboviroseRecife,
  DecisoesPendentes,
  FiltrosIndicadores,
  IndicadorTerritorio,
  TempoAcionamento,
} from '@/modules/indicadores/types'

export async function consultarTempoAcionamento(intervalo: Intervalo): Promise<TempoAcionamento> {
  const { data } = await http.get<TempoAcionamento>('/indicadores/tempo-acionamento', {
    params: intervalo,
  })
  return data
}

export async function consultarDecisoesPendentes(): Promise<DecisoesPendentes> {
  const { data } = await http.get<DecisoesPendentes>('/indicadores/decisoes-pendentes')
  return data
}

export async function listarIndicadores(
  filtros: FiltrosIndicadores,
): Promise<IndicadorTerritorio[]> {
  const { data } = await http.get<IndicadorTerritorio[]>('/indicadores', { params: filtros })
  return data
}

// Sem ano: o último ano com dado (MOD-005)
export async function listarArbovirosesRecife(
  indicador: AgravoInfoDengue,
): Promise<ArboviroseRecife[]> {
  const { data } = await http.get<ArboviroseRecife[]>('/arboviroses/recife', {
    params: { indicador },
  })
  return data
}
