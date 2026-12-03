import { MigrationInterface, QueryRunner } from 'typeorm';

// DEC-048, DEC-049: o território passa a ser o Distrito Sanitário e as RPAs
// saem do catálogo do gold. Os parâmetros ativos de RPA são inativados com
// registro no histórico (RN-001), como uma inativação pela API; o gestor
// recria por distrito os que quiser. Não há mapeamento automático RPA ->
// distrito: as RPAs 3 e 6 viraram dois distritos cada.
//
// O histórico exige um usuário e a migração não tem um: fica no primeiro
// administrador ativo ou, sem nenhum, em quem criou o parâmetro.
//
// Alertas ATIVOS de RPA não são tocados: sem leitura nova no território, o
// job os encerra como EXPIRADO (RN-015 #3), com as regras de sempre.
export class InativaParametrosPorRpa1792900000003 implements MigrationInterface {
  name = 'InativaParametrosPorRpa1792900000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `WITH inativados AS (
         UPDATE app.parametro_alerta
         SET ativo = false, dthr_atualizacao = now()
         WHERE ativo AND territorio LIKE 'RPA %'
         RETURNING id
       )
       INSERT INTO app.parametro_alerta_historico
         (id_parametro_alerta, id_usuario, operacao, valor_anterior, valor_novo)
       SELECT i.id,
              coalesce(
                (SELECT u.id FROM app.usuario u
                 JOIN app.usuario_papel up ON up.id_usuario = u.id
                 WHERE up.papel = 'ADM' AND u.ativo
                 ORDER BY u.id LIMIT 1),
                (SELECT h.id_usuario FROM app.parametro_alerta_historico h
                 WHERE h.id_parametro_alerta = i.id AND h.operacao = 'CRIACAO'
                 ORDER BY h.id LIMIT 1)
              ),
              'INATIVACAO', '{"ativo": true}', '{"ativo": false}'
       FROM inativados i`,
    );
  }

  // Irreversível de propósito: reativar parâmetros de território que não
  // existe mais no catálogo os deixaria avaliando o nada.
  public async down(): Promise<void> {}
}
