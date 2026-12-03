import { Activity, TrendingUp } from 'lucide-react'
import { QueryResult } from '@/components/QueryResult'
import { StatCard } from '@/components/StatCard'
import { formatarDataHora, formatarNumero } from '@/lib/format'
import { nivelInfoDengue, semanaMaisRecente } from '@/modules/indicadores/arboviroses-recife'
import { rotuloSemana } from '@/modules/indicadores/arboviroses'
import { useArbovirosesRecifeQuery } from '@/modules/indicadores/hooks/useIndicadores'
import type { AgravoInfoDengue, ArboviroseRecife } from '@/modules/indicadores/types'

// DEC-047 (TASK-084): situação da semana mais recente no Recife inteiro, do
// InfoDengue, ao lado dos casos por bairro dos Dados Abertos.
export function SituacaoRecifePanel({ agravo }: { agravo: AgravoInfoDengue }) {
  const query = useArbovirosesRecifeQuery(agravo)

  return (
    <section className="grid gap-3 rounded-xl border p-4" aria-labelledby="titulo-situacao-recife">
      <h3 id="titulo-situacao-recife" className="text-sm font-medium">
        Situação atual no Recife · InfoDengue
      </h3>
      <QueryResult query={query}>{(semanas) => <Situacao semanas={semanas} />}</QueryResult>
    </section>
  )
}

function Situacao({ semanas }: { semanas: ArboviroseRecife[] }) {
  const atual = semanaMaisRecente(semanas)
  if (!atual) {
    return <p className="text-sm text-muted-foreground">Sem semanas do InfoDengue ainda.</p>
  }
  const nivel = nivelInfoDengue(atual.nivel)
  const semana = `${rotuloSemana(atual.periodo)} de ${atual.periodo.slice(0, 4)}`

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>Nível de alerta na {semana}:</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${nivel.classe}`}>
          {nivel.rotulo}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard
          icon={Activity}
          label="Casos notificados"
          value={formatarNumero(atual.casos)}
          hint={`${semana}; ainda chegam notificações`}
        />
        <StatCard
          icon={TrendingUp}
          label="Casos estimados"
          value={formatarNumero(Math.round(atual.casos_estimados))}
          hint={`Estimativa do InfoDengue: ${formatarNumero(atual.casos_estimados_min)} a ${formatarNumero(atual.casos_estimados_max)}`}
        />
      </div>

      {/* RN-007: nunca a hora atual quando a data da fonte é desconhecida. */}
      <p className="text-xs text-muted-foreground">
        Fonte: InfoDengue (Fiocruz/FGV), Recife inteiro, sem recorte por bairro ·{' '}
        {atual.fonte_atualizada_em
          ? `atualizada em ${formatarDataHora(atual.fonte_atualizada_em)}`
          : 'sem informação de atualização'}
      </p>
    </>
  )
}
