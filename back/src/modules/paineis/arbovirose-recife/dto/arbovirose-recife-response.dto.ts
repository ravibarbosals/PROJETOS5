import { AgravoInfoDengue } from '@/modules/paineis/arbovirose-recife/enums/agravo-infodengue.enum';

// Contrato do MOD-005 (DEC-047): uma semana do InfoDengue no Recife inteiro.
export class ArboviroseRecifeResponseDto {
  indicador!: AgravoInfoDengue;
  /** Semana epidemiológica: 2026-SE46 */
  periodo!: string;
  /** Domingo que abre a semana, AAAA-MM-DD */
  inicio_semana!: string;
  /** Casos notificados até agora */
  casos!: number;
  /** Estimativa do InfoDengue (nowcasting), não é contagem */
  casos_estimados!: number;
  casos_estimados_min!: number;
  casos_estimados_max!: number;
  /** Nível de alerta do InfoDengue: 1 verde, 2 amarelo, 3 laranja, 4 vermelho */
  nivel!: number;
  /** Número de reprodução; nulo quando o InfoDengue não calcula */
  rt!: number | null;
  fonte!: string;
  /** Última atualização da fonte (RN-007); nula se a fonte não tem registro */
  fonte_atualizada_em!: Date | null;
}
