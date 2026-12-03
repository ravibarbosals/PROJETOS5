import { NivelAlerta } from '@/modules/alertas/enums/nivel-alerta.enum';

export interface DistritoComAlerta {
  /** Número do Distrito Sanitário, 1 a 8 */
  numero: number;
  populacao: number | null;
  /** Maior nível entre os alertas ativos do próprio distrito; nulo sem alerta */
  alerta_nivel: NivelAlerta | null;
}

// RN-017 (PR-032, PR-034): prioritário é o distrito com alerta ativo nele, sem
// critério de risco no MVP. Ordem: maior população residente primeiro
// (PR-030), sem população no fim, empate pelo número do distrito. Devolve a
// posição de cada prioritário (1 = primeiro); os outros ficam fora do mapa.
export function areasPrioritarias(
  distritos: DistritoComAlerta[],
): Map<number, number> {
  const prioritarios = distritos
    .filter((d) => d.alerta_nivel !== null)
    .sort(
      (a, b) =>
        (b.populacao ?? -1) - (a.populacao ?? -1) || a.numero - b.numero,
    );
  return new Map(prioritarios.map((d, i) => [d.numero, i + 1]));
}
