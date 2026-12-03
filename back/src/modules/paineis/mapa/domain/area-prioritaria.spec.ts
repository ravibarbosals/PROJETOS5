import { NivelAlerta } from '@/modules/alertas/enums/nivel-alerta.enum';
import {
  areasPrioritarias,
  type DistritoComAlerta,
} from '@/modules/paineis/mapa/domain/area-prioritaria';

const distrito = (
  numero: number,
  populacao: number | null,
  alerta_nivel: NivelAlerta | null = NivelAlerta.Moderado,
): DistritoComAlerta => ({ numero, populacao, alerta_nivel });

// RN-017.
describe('areasPrioritarias', () => {
  it('only districts with an active alert are priority (RN-017 #1)', () => {
    const prioridades = areasPrioritarias([
      distrito(1, 80_000, null),
      distrito(2, 50_000),
      distrito(3, 90_000, null),
    ]);

    expect([...prioridades]).toEqual([[2, 1]]);
  });

  it('orders by resident population, largest first, whatever the level (RN-017 #3)', () => {
    const prioridades = areasPrioritarias([
      distrito(1, 80_000, NivelAlerta.Alto),
      distrito(4, 280_000, NivelAlerta.Moderado),
      distrito(6, 244_453, NivelAlerta.Moderado),
    ]);

    expect([...prioridades]).toEqual([
      [4, 1],
      [6, 2],
      [1, 3],
    ]);
  });

  it('puts a district without population last and breaks ties by number', () => {
    const prioridades = areasPrioritarias([
      distrito(8, null),
      distrito(7, 100_000),
      distrito(2, 100_000),
    ]);

    expect([...prioridades]).toEqual([
      [2, 1],
      [7, 2],
      [8, 3],
    ]);
  });

  it('is empty without any active alert', () => {
    expect(areasPrioritarias([distrito(1, 80_000, null)]).size).toBe(0);
  });
});
