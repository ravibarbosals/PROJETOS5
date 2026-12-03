import request from 'supertest';
import { Papel } from '@/modules/acesso/enums/papel.enum';
import { type AppE2e, criarAppE2e, limparBanco } from './helpers/e2e-app';
import { camposInvalidos } from './helpers/e2e-erro';
import {
  inserirArboviroseRecife,
  limparGold,
  registrarColeta,
} from './helpers/e2e-gold';
import { logado } from './helpers/e2e-usuarios';

// MOD-005 (TASK-084), DEC-047, RN-007, PER-010: o GET /arboviroses/recife
// sobre o gold do InfoDengue, criado com o mesmo SQL da pipeline.
describe('Arboviroses no Recife, InfoDengue (e2e)', () => {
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
    ({ token } = await logado(app, [Papel.Comunicacao]));
  });

  const get = (url: string) =>
    request(app.getHttpServer())
      .get(url)
      .set('Authorization', `Bearer ${token}`);

  const semanas = async () => {
    for (const [indicador, periodo, inicioSemana, casos, nivel] of [
      ['dengue', '2025-SE52', '2025-12-21', 40, 2],
      ['dengue', '2026-SE45', '2026-11-01', 30, 1],
      ['dengue', '2026-SE46', '2026-11-08', 12, 3],
      ['chikungunya', '2026-SE46', '2026-11-08', 4, 1],
    ] as const) {
      await inserirArboviroseRecife(app, {
        indicador,
        periodo,
        inicioSemana,
        casos,
        casosEstimados: casos + 0.5,
        nivel,
        rt: periodo === '2026-SE45' ? null : 1.25,
      });
    }
  };

  it('answers the last year with data, ordered, with numbers and the source date (RN-007 #1)', async () => {
    const coletadoEm = new Date('2026-11-28T10:00:00.000Z');
    await registrarColeta(app, 'infodengue', coletadoEm);
    await semanas();

    const res = await get('/arboviroses/recife').expect(200);

    expect(res.body).toEqual([
      {
        indicador: 'dengue',
        periodo: '2026-SE45',
        inicio_semana: '2026-11-01',
        casos: 30,
        casos_estimados: 30.5,
        casos_estimados_min: 28,
        casos_estimados_max: 33,
        nivel: 1,
        rt: null,
        fonte: 'infodengue',
        fonte_atualizada_em: coletadoEm.toISOString(),
      },
      expect.objectContaining({
        indicador: 'chikungunya',
        periodo: '2026-SE46',
        nivel: 1,
      }),
      expect.objectContaining({
        indicador: 'dengue',
        periodo: '2026-SE46',
        casos: 12,
        nivel: 3,
        rt: 1.25,
      }),
    ]);
  });

  it('filters by year and disease', async () => {
    await semanas();

    const res = await get(
      '/arboviroses/recife?ano=2025&indicador=dengue',
    ).expect(200);

    expect(res.body).toEqual([
      expect.objectContaining({ periodo: '2025-SE52', casos: 40 }),
    ]);
  });

  it('answers a null source date when the source has no collection (RN-007 #2)', async () => {
    await semanas();

    const res = await get('/arboviroses/recife?indicador=chikungunya').expect(
      200,
    );

    expect(res.body).toEqual([
      expect.objectContaining({ fonte_atualizada_em: null }),
    ]);
  });

  it('answers an empty list without data', async () => {
    await get('/arboviroses/recife').expect(200, []);
  });

  it('answers 422 for zika, which the InfoDengue no longer publishes', async () => {
    const res = await get('/arboviroses/recife?indicador=zika').expect(422);

    expect(camposInvalidos(res)).toContain('indicador');
  });
});
