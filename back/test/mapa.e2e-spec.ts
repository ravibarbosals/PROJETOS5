import request from 'supertest';
import { Papel } from '@/modules/acesso/enums/papel.enum';
import { MotivoEncerramento } from '@/modules/alertas/enums/motivo-encerramento.enum';
import { NivelAlerta } from '@/modules/alertas/enums/nivel-alerta.enum';
import { StatusAlerta } from '@/modules/alertas/enums/status-alerta.enum';
import { criarAlerta } from './helpers/e2e-alertas';
import { type AppE2e, criarAppE2e, limparBanco } from './helpers/e2e-app';
import {
  gravarLimite,
  inserirAreaRisco,
  inserirLeitura,
  inserirPopulacao,
  limparGold,
  registrarColeta,
} from './helpers/e2e-gold';
import { logado } from './helpers/e2e-usuarios';

const horasAtras = (horas: number) =>
  new Date(Date.now() - horas * 60 * 60 * 1000);

interface DistritoMapa {
  nome: string;
  numero: number;
  limite: unknown;
  populacao: number | null;
  chuva_24h_mm: number | null;
  pluviometros: number;
  alerta_nivel: string | null;
  prioridade: number | null;
}

const NOMES = [
  'DS I',
  'DS II',
  'DS III',
  'DS IV',
  'DS V',
  'DS VI',
  'DS VII',
  'DS VIII',
];

// MOD-005, DEC-038, DEC-034, DEC-048, DEC-049, PR-030, PER-011 (TASK-062,
// TASK-085). As somas e o join com os alertas só rodam num banco de verdade.
describe('Mapa da EST-01 (e2e)', () => {
  let app: AppE2e;
  let token: string;

  beforeAll(async () => {
    app = await criarAppE2e();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await limparBanco(app);
    await limparGold(app);
    ({ token } = await logado(app, [Papel.Tecnico]));
  });

  const get = () =>
    request(app.getHttpServer())
      .get('/mapa')
      .set('Authorization', `Bearer ${token}`);

  const distritos = async (): Promise<DistritoMapa[]> => {
    const res = await get().expect(200);
    return (res.body as { distritos: DistritoMapa[] }).distritos;
  };

  const distrito = async (numero: number): Promise<DistritoMapa> =>
    (await distritos())[numero - 1];

  it('lists the 8 districts in order, empty while the pipeline has not run', async () => {
    const res = await get().expect(200);

    expect(res.body).toEqual({
      distritos: NOMES.map((nome, i) => ({
        nome,
        numero: i + 1,
        limite: null,
        populacao: null,
        chuva_24h_mm: null,
        pluviometros: 0,
        alerta_nivel: null,
        prioridade: null,
      })),
      areas_risco: [],
      fontes: [],
    });
  });

  it('brings the district boundary and the population summed by bairro (PR-030)', async () => {
    const limite = {
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [-34.95, -8.12],
            [-34.94, -8.12],
            [-34.94, -8.11],
            [-34.95, -8.12],
          ],
        ],
      ],
    };
    await gravarLimite(app, 8, limite);
    await inserirPopulacao(app, 'IBURA', 50_000);
    await inserirPopulacao(app, 'JORDAO', 20_000);
    await inserirPopulacao(app, 'SANTO AMARO', 27_103);

    expect(await distrito(8)).toEqual(
      expect.objectContaining({ limite, populacao: 70_000 }),
    );
    expect((await distrito(1)).populacao).toBe(27_103);
  });

  it('rain: accumulates 24h per station and keeps the largest (DEC-034)', async () => {
    const chuva = (estacao: string, valor: number, horas: number) =>
      inserirLeitura(app, {
        estacao,
        territorio: 'DS II',
        variavel: 'precipitacao_mm',
        valor,
        lidaEm: horasAtras(horas),
      });
    await chuva('a', 3, 1);
    await chuva('a', 4.5, 10);
    await chuva('a', 50, 30);
    await chuva('b', 6, 2);
    await inserirLeitura(app, {
      estacao: 'a',
      territorio: 'DS II',
      variavel: 'temperatura_c',
      valor: 30,
      lidaEm: horasAtras(1),
    });

    expect((await distrito(2)).chuva_24h_mm).toBe(7.5);
    expect((await distrito(3)).chuva_24h_mm).toBeNull();
  });

  it('counts the Cemaden rain gauges read in 7 days; zero means no gauge (DEC-049)', async () => {
    const pluviometro = (estacao: string, territorio: string, horas: number) =>
      inserirLeitura(app, {
        fonte: 'cemaden',
        estacao,
        territorio,
        variavel: 'precipitacao_mm',
        valor: 0,
        lidaEm: horasAtras(horas),
      });
    await pluviometro('p1', 'DS II', 1);
    await pluviometro('p1', 'DS II', 2);
    await pluviometro('p2', 'DS II', 100);
    // Parado há mais de 7 dias: não conta
    await pluviometro('p3', 'DS II', 24 * 8);
    await pluviometro('p4', 'DS VI', 3);
    // Open-Meteo não é pluviômetro
    await inserirLeitura(app, {
      estacao: 'ds8',
      territorio: 'DS VIII',
      variavel: 'temperatura_c',
      valor: 30,
      lidaEm: horasAtras(1),
    });

    expect((await distritos()).map((d) => d.pluviometros)).toEqual([
      0, 2, 0, 0, 0, 1, 0, 0,
    ]);
  });

  it('alert: the highest active level of the district itself (DEC-029)', async () => {
    const disparadoEm = horasAtras(1);
    await criarAlerta(app, {
      disparadoEm,
      territorio: 'DS IV',
      nivel: NivelAlerta.Moderado,
    });
    await criarAlerta(app, {
      disparadoEm,
      territorio: 'DS IV',
      variavel: 'precipitacao_mm',
      nivel: NivelAlerta.Alto,
    });
    await criarAlerta(app, {
      disparadoEm,
      territorio: 'DS V',
      nivel: NivelAlerta.Moderado,
    });
    await criarAlerta(app, {
      disparadoEm,
      territorio: 'DS VI',
      nivel: NivelAlerta.Alto,
      status: StatusAlerta.Encerrado,
      motivoEncerramento: MotivoEncerramento.Normalizado,
    });
    await criarAlerta(app, {
      disparadoEm,
      territorio: 'Recife',
      nivel: NivelAlerta.Alto,
    });

    expect((await distritos()).map((d) => d.alerta_nivel)).toEqual([
      null,
      null,
      null,
      'ALTO',
      'MODERADO',
      null,
      null,
      null,
    ]);
  });

  it('priority: districts with an active alert, largest population first; a Recife alert marks none (RN-017)', async () => {
    await inserirPopulacao(app, 'SANTO AMARO', 27_103);
    await inserirPopulacao(app, 'IBURA', 50_000);
    await inserirPopulacao(app, 'JORDAO', 20_000);
    await inserirPopulacao(app, 'BOA VIAGEM', 120_000);
    const disparadoEm = horasAtras(1);
    for (const territorio of ['DS I', 'DS VI', 'DS VIII']) {
      await criarAlerta(app, { disparadoEm, territorio });
    }
    await criarAlerta(app, {
      disparadoEm,
      territorio: 'DS III',
      nivel: NivelAlerta.Moderado,
    });
    await criarAlerta(app, { disparadoEm, territorio: 'Recife' });

    expect((await distritos()).map((d) => [d.populacao, d.prioridade])).toEqual(
      [
        [27_103, 3],
        [null, null],
        [null, 4],
        [null, null],
        [null, null],
        [120_000, 1],
        [null, null],
        [70_000, 2],
      ],
    );
  });

  it('lists the risk points and the dates of the map sources (RN-007)', async () => {
    await inserirAreaRisco(app, {
      territorio: 'DS VIII',
      bairro: 'JORDAO',
      nivel: 3,
      latitude: -8.128689,
      longitude: -34.950349,
    });
    await inserirAreaRisco(app, {
      territorio: 'DS VIII',
      bairro: 'IBURA',
      nivel: null,
      latitude: -8.12,
      longitude: -34.94,
    });
    const coletadoEm = horasAtras(2);
    await registrarColeta(app, 'recife_areas_risco', coletadoEm);
    await registrarColeta(app, 'recife_limites_ds', coletadoEm);
    await registrarColeta(app, 'recife_arboviroses', coletadoEm);

    const res = await get().expect(200);

    expect(res.body).toEqual(
      expect.objectContaining({
        areas_risco: [
          expect.objectContaining({ bairro: 'IBURA', nivel: null }),
          {
            id: expect.any(Number) as number,
            territorio: 'DS VIII',
            bairro: 'JORDAO',
            localidade: 'Localidade E2E',
            endereco: 'Rua E2E, 1',
            descricao: 'Área de Risco E2E',
            nivel: 3,
            latitude: -8.128689,
            longitude: -34.950349,
          },
        ],
        fontes: [
          {
            fonte: 'recife_areas_risco',
            ultima_atualizacao: coletadoEm.toISOString(),
          },
          {
            fonte: 'recife_limites_ds',
            ultima_atualizacao: coletadoEm.toISOString(),
          },
        ],
      }),
    );
  });

  it('answers 403 to Comunicação and 401 without login (PER-011)', async () => {
    const { token: comunicacao } = await logado(app, [Papel.Comunicacao]);

    await request(app.getHttpServer())
      .get('/mapa')
      .set('Authorization', `Bearer ${comunicacao}`)
      .expect(403);
    await request(app.getHttpServer()).get('/mapa').expect(401);
  });
});
