import { DataSource } from 'typeorm';
import { InativaParametrosPorRpa1792900000003 } from '@/infrastructure/database/migrations/1792900000003-InativaParametrosPorRpa';
import { Papel } from '@/modules/acesso/enums/papel.enum';
import { type AppE2e, criarAppE2e, limparBanco } from './helpers/e2e-app';
import { criarUsuario } from './helpers/e2e-usuarios';

interface Historico {
  id_parametro_alerta: number;
  id_usuario: number;
  operacao: string;
  valor_anterior: unknown;
  valor_novo: unknown;
}

// DEC-049 (TASK-085): a migração inativa os parâmetros de RPA com registro
// no histórico (RN-001). Os e2e aplicam as migrações num banco vazio, então
// aqui o estado de antes é montado à mão e o up() roda de novo.
describe('Migração dos parâmetros por RPA (e2e)', () => {
  let app: AppE2e;
  let fonte: DataSource;

  beforeAll(async () => {
    app = await criarAppE2e();
    fonte = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await limparBanco(app);
  });

  const parametro = async (
    territorio: string,
    ativo: boolean,
    criador: number,
  ): Promise<number> => {
    const [{ id }] = await fonte.query<{ id: number }[]>(
      `INSERT INTO app.parametro_alerta
         (variavel, territorio, limiar, limiar_saida, janela_horas, nivel, ativo)
       VALUES ('precipitacao_mm', $1, 50, 20, 24, 'ALTO', $2) RETURNING id`,
      [territorio, ativo],
    );
    await fonte.query(
      `INSERT INTO app.parametro_alerta_historico
         (id_parametro_alerta, id_usuario, operacao, valor_novo)
       VALUES ($1, $2, 'CRIACAO', '{}')`,
      [id, criador],
    );
    return id;
  };

  const migrar = () =>
    fonte.transaction((manager) =>
      new InativaParametrosPorRpa1792900000003().up(manager.queryRunner!),
    );

  const inativacoes = () =>
    fonte.query<Historico[]>(
      `SELECT id_parametro_alerta, id_usuario, operacao, valor_anterior, valor_novo
       FROM app.parametro_alerta_historico WHERE operacao = 'INATIVACAO'
       ORDER BY id_parametro_alerta`,
    );

  const ativo = async (id: number) => {
    const [linha] = await fonte.query<{ ativo: boolean }[]>(
      'SELECT ativo FROM app.parametro_alerta WHERE id = $1',
      [id],
    );
    return linha.ativo;
  };

  it('inactivates only the active RPA parameters, logged under the first active admin (RN-001)', async () => {
    const gestor = await criarUsuario(app, [Papel.Gestor]);
    await criarUsuario(app, [Papel.Administrador], { ativo: false });
    const admin = await criarUsuario(app, [Papel.Administrador]);
    const rpaAtivo = await parametro('RPA 6 - Sul', true, gestor.id);
    const rpaInativo = await parametro('RPA 1 - Centro', false, gestor.id);
    const recife = await parametro('Recife', true, gestor.id);
    const distrito = await parametro('DS VI', true, gestor.id);

    await migrar();

    expect(await ativo(rpaAtivo)).toBe(false);
    expect(await ativo(rpaInativo)).toBe(false);
    expect(await ativo(recife)).toBe(true);
    expect(await ativo(distrito)).toBe(true);
    expect(await inativacoes()).toEqual([
      {
        id_parametro_alerta: rpaAtivo,
        id_usuario: admin.id,
        operacao: 'INATIVACAO',
        valor_anterior: { ativo: true },
        valor_novo: { ativo: false },
      },
    ]);
  });

  it('falls back to the parameter creator without an active admin', async () => {
    const gestor = await criarUsuario(app, [Papel.Gestor]);
    const id = await parametro('RPA 3 - Noroeste', true, gestor.id);

    await migrar();

    expect((await inativacoes()).map((h) => h.id_usuario)).toEqual([gestor.id]);
    expect(await ativo(id)).toBe(false);
  });

  it('does nothing on a second run', async () => {
    const gestor = await criarUsuario(app, [Papel.Gestor]);
    await parametro('RPA 2 - Norte', true, gestor.id);

    await migrar();
    await migrar();

    expect(await inativacoes()).toHaveLength(1);
  });
});
