import { DataSource } from 'typeorm';
import type { AppE2e } from './e2e-app';

interface DadosLeitura {
  fonte?: string;
  /** Padrão: o ponto único do Recife, como antes dos territórios (DEC-048) */
  estacao?: string;
  territorio?: string;
  variavel: string;
  valor: number;
  lidaEm: Date;
}

interface DadosAreaRisco {
  territorio: string;
  bairro: string;
  nivel: number | null;
  latitude: number;
  longitude: number;
}

interface DadosIndicador {
  bairro: string;
  indicador: string;
  periodo: string;
  valor: number;
}

interface DadosArboviroseRecife {
  indicador: string;
  periodo: string;
  inicioSemana: string;
  casos: number;
  casosEstimados: number;
  nivel: number;
  rt: number | null;
}

// O gold é da pipeline (PR-007): a aplicação nunca grava lá, então os e2e
// preenchem direto no banco, como a pipeline faria.
export async function limparGold(app: AppE2e) {
  const fonte = app.get(DataSource);
  await fonte.query('DELETE FROM gold.leitura_climatica');
  await fonte.query('DELETE FROM gold.indicador_territorio');
  await fonte.query('DELETE FROM gold.arbovirose_recife');
  await fonte.query('DELETE FROM gold.area_risco');
  await fonte.query('DELETE FROM gold.populacao_bairro');
  await fonte.query('UPDATE gold.territorio SET limite = NULL');
  await fonte.query('DELETE FROM bronze.coleta');
}

export async function inserirLeitura(app: AppE2e, dados: DadosLeitura) {
  await app.get(DataSource).query(
    `INSERT INTO gold.leitura_climatica (fonte, estacao, territorio, variavel, valor, lida_em)
       VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      dados.fonte ?? 'openmeteo',
      dados.estacao ?? 'recife',
      dados.territorio ?? 'Recife',
      dados.variavel,
      dados.valor,
      dados.lidaEm,
    ],
  );
}

// gold.fonte_status é uma view sobre as coletas bem-sucedidas.
export async function registrarColeta(
  app: AppE2e,
  fonte: string,
  coletadoEm: Date,
) {
  await app.get(DataSource).query(
    `INSERT INTO bronze.coleta (fonte, url, status_http, payload, coletado_em)
       VALUES ($1, 'https://e2e', 200, '{}', $2)`,
    [fonte, coletadoEm],
  );
}

export async function inserirIndicador(app: AppE2e, dados: DadosIndicador) {
  await app.get(DataSource).query(
    `INSERT INTO gold.indicador_territorio (fonte, territorio, bairro, indicador, periodo, valor)
       VALUES ('recife_arboviroses', 'Recife', $1, $2, $3, $4)`,
    [dados.bairro, dados.indicador, dados.periodo, dados.valor],
  );
}

// Faixa da estimativa: 2 casos para cada lado, o bastante para os testes.
export async function inserirArboviroseRecife(
  app: AppE2e,
  dados: DadosArboviroseRecife,
) {
  await app.get(DataSource).query(
    `INSERT INTO gold.arbovirose_recife
       (fonte, indicador, periodo, inicio_semana, casos, casos_estimados,
        casos_estimados_min, casos_estimados_max, nivel, rt, receptivo,
        transmissao)
       VALUES ('infodengue', $1, $2, $3, $4, $5, $6, $7, $8, $9, 1, 0)`,
    [
      dados.indicador,
      dados.periodo,
      dados.inicioSemana,
      dados.casos,
      dados.casosEstimados,
      Math.max(0, Math.floor(dados.casosEstimados) - 2),
      Math.ceil(dados.casosEstimados) + 2,
      dados.nivel,
      dados.rt,
    ],
  );
}

export async function inserirAreaRisco(app: AppE2e, dados: DadosAreaRisco) {
  await app.get(DataSource).query(
    `INSERT INTO gold.area_risco
       (fonte, regional, territorio, bairro, localidade, endereco, descricao,
        nivel, latitude, longitude)
     VALUES ('recife_areas_risco', 'Sul', $1, $2, 'Localidade E2E',
             'Rua E2E, 1', 'Área de Risco E2E', $3, $4, $5)`,
    [
      dados.territorio,
      dados.bairro,
      dados.nivel,
      dados.latitude,
      dados.longitude,
    ],
  );
}

// O bairro precisa existir em gold.bairro_territorio (o schema da pipeline já
// traz os 94 do Recife)
export async function inserirPopulacao(
  app: AppE2e,
  bairro: string,
  populacao: number,
) {
  await app.get(DataSource).query(
    `INSERT INTO gold.populacao_bairro (bairro, territorio, populacao, ano, fonte)
     SELECT bairro, territorio, $2, 2022, 'ibge_populacao'
     FROM gold.bairro_territorio WHERE bairro = $1`,
    [bairro, populacao],
  );
}

// Limite de um distrito pelo número (1 a 8)
export async function gravarLimite(
  app: AppE2e,
  numero: number,
  limite: object,
) {
  await app
    .get(DataSource)
    .query(
      "UPDATE gold.territorio SET limite = $1 WHERE tipo = 'DS' AND numero = $2",
      [JSON.stringify(limite), numero],
    );
}
