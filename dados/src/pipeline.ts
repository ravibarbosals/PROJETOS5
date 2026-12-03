import type pg from 'pg';
import {
  coletarRecurso,
  FONTE as FONTE_ARBOVIROSES,
  listarRecursos,
  VERSAO_CONTAGEM,
} from './coletores/arboviroses.js';
import {
  coletarCemaden,
  credenciaisCemaden,
  FONTE_CEMADEN,
} from './coletores/cemaden.js';
import {
  AGRAVOS_INFODENGUE,
  coletarInfoDengue,
  FONTE_INFODENGUE,
  janelaInfoDengue,
} from './coletores/infodengue.js';
import {
  coletarAreasDeRisco,
  coletarLimitesDs,
  coletarPopulacao,
  FONTE_AREAS_RISCO,
  FONTE_LIMITES_DS,
  FONTE_POPULACAO,
  listarAreasDeRisco,
  recursoDosLimites,
  VERSAO_POPULACAO,
  type RecursoCkan,
} from './coletores/mapa.js';
import { coletarOpenMeteo, type Coleta } from './coletores/openmeteo.js';
import {
  coletarClimaHistorico,
  FONTE_CLIMA_HISTORICO,
  janelaDoHistorico,
  PONTOS_DO_HISTORICO,
} from './coletores/openmeteo-historico.js';
import { montarIndicadores } from './tratamentos/arboviroses.js';
import {
  extrairLeiturasCemaden,
  type LimiteDoTerritorio,
} from './tratamentos/cemaden.js';
import { extrairSemanasInfoDengue } from './tratamentos/infodengue.js';
import {
  montarAreasDeRisco,
  montarLimites,
  montarPopulacao,
} from './tratamentos/mapa.js';
import { extrairLeituras, type Leitura } from './tratamentos/openmeteo.js';
import { extrairDias } from './tratamentos/openmeteo-historico.js';

const UPSERT = `
  INSERT INTO gold.leitura_climatica
    (fonte, estacao, territorio, variavel, valor, lida_em)
  VALUES ($1, $2, $3, $4, $5, $6)
  ON CONFLICT (fonte, estacao, variavel, lida_em)
  DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;

async function gravarColeta(pool: pg.Pool, coleta: Coleta): Promise<boolean> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO bronze.coleta (fonte, url, status_http, payload)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [
      coleta.fonte,
      coleta.url,
      coleta.statusHttp,
      JSON.stringify(coleta.payload),
    ],
  );
  console.log(
    `coleta ${rows[0].id}: ${coleta.fonte}, HTTP ${coleta.statusHttp}`,
  );
  return coleta.statusHttp === 200;
}

// DEC-031: só baixa um recurso quando o portal o republica (a data de
// modificação muda) ou quando a forma de contar muda (VERSAO_CONTAGEM). Na
// maioria dos ciclos, só a lista é consultada.
async function coletarArboviroses(pool: pg.Pool): Promise<boolean> {
  let recursos;
  try {
    recursos = await listarRecursos();
  } catch (erro) {
    console.error(`${FONTE_ARBOVIROSES}: ${String(erro)}`);
    return false;
  }

  let ok = true;
  for (const recurso of recursos) {
    const { rowCount } = await pool.query(
      `SELECT 1 FROM bronze.coleta
       WHERE fonte = $1 AND status_http = 200
         AND payload->>'recurso' = $2 AND payload->>'modificado_em' = $3
         AND payload->>'versao' = $4`,
      [
        FONTE_ARBOVIROSES,
        recurso.id,
        recurso.modificadoEm,
        String(VERSAO_CONTAGEM),
      ],
    );
    if (rowCount) continue;
    ok = (await gravarColeta(pool, await coletarRecurso(recurso))) && ok;
  }
  return ok;
}

// Já existe coleta bem-sucedida com este valor no campo do payload?
async function jaColetado(
  pool: pg.Pool,
  fonte: string,
  campo: string,
  valor: string,
  recurso?: string,
): Promise<boolean> {
  const { rowCount } = await pool.query(
    `SELECT 1 FROM bronze.coleta
     WHERE fonte = $1 AND status_http = 200 AND payload->>$2 = $3
       AND ($4::text IS NULL OR payload->>'recurso' = $4)`,
    [fonte, campo, valor, recurso ?? null],
  );
  return Boolean(rowCount);
}

// DEC-038: áreas de risco, limites dos distritos e população mudam pouco. Só baixa
// quando o portal republica o arquivo ou quando muda o censo.
async function coletarMapa(pool: pg.Pool): Promise<boolean> {
  let ok = true;
  const coletarSeMudou = async (
    fonte: string,
    recurso: RecursoCkan,
    coletarRecurso: (r: RecursoCkan) => Promise<Coleta>,
  ) => {
    if (
      await jaColetado(pool, fonte, 'modificado_em', recurso.modificadoEm, recurso.id)
    ) {
      return;
    }
    ok = (await gravarColeta(pool, await coletarRecurso(recurso))) && ok;
  };

  try {
    for (const recurso of await listarAreasDeRisco()) {
      await coletarSeMudou(FONTE_AREAS_RISCO, recurso, coletarAreasDeRisco);
    }
  } catch (erro) {
    console.error(`${FONTE_AREAS_RISCO}: ${String(erro)}`);
    ok = false;
  }
  try {
    await coletarSeMudou(
      FONTE_LIMITES_DS,
      await recursoDosLimites(),
      coletarLimitesDs,
    );
  } catch (erro) {
    console.error(`${FONTE_LIMITES_DS}: ${String(erro)}`);
    ok = false;
  }
  if (!(await jaColetado(pool, FONTE_POPULACAO, 'versao', VERSAO_POPULACAO))) {
    ok = (await gravarColeta(pool, await coletarPopulacao())) && ok;
  }
  return ok;
}

// DEC-042: clima diário do histórico do Open-Meteo para o modelo preditivo,
// nos anos que as arboviroses cobrem (janelaDoHistorico decide o trecho). Só
// contam as coletas com os pontos atuais (DEC-048).
async function coletarHistorico(pool: pg.Pool): Promise<boolean> {
  const { rows } = await pool.query<{
    primeiro_ano: number | null;
    carregado_desde: string | null;
    ultima_coleta_em: Date | null;
  }>(
    `SELECT
       (SELECT min(left(periodo, 4))::int FROM gold.indicador_territorio)
         AS primeiro_ano,
       (SELECT min(payload->>'inicio') FROM bronze.coleta
        WHERE fonte = $1 AND status_http = 200
          AND payload->>'pontos' = $2) AS carregado_desde,
       (SELECT max(coletado_em) FROM bronze.coleta
        WHERE fonte = $1 AND status_http = 200
          AND payload->>'pontos' = $2) AS ultima_coleta_em`,
    [FONTE_CLIMA_HISTORICO, PONTOS_DO_HISTORICO],
  );
  const janela = janelaDoHistorico({
    primeiroAno: rows[0].primeiro_ano,
    carregadoDesde: rows[0].carregado_desde,
    ultimaColetaEm: rows[0].ultima_coleta_em,
    agora: new Date(),
  });
  if (!janela) return true;
  return gravarColeta(pool, await coletarClimaHistorico(janela));
}

// DEC-045: pluviômetros do Cemaden. Sem credencial no .env, fica desligado.
async function coletarChuvaMedida(pool: pg.Pool): Promise<boolean> {
  const credenciais = credenciaisCemaden();
  if (!credenciais) {
    console.log(`${FONTE_CEMADEN}: desligado (sem CEMADEN_EMAIL e CEMADEN_SENHA)`);
    return true;
  }
  return gravarColeta(pool, await coletarCemaden(credenciais));
}

// DEC-047: semanas do InfoDengue no Recife, uma coleta por agravo. A janela
// de cada agravo depende do que já foi carregado (janelaInfoDengue).
async function coletarSituacaoArboviroses(pool: pg.Pool): Promise<boolean> {
  let ok = true;
  for (const agravo of AGRAVOS_INFODENGUE) {
    const { rows } = await pool.query<{
      carregado_desde: number | null;
      ultima_coleta_em: Date | null;
    }>(
      `SELECT min((payload->>'anoInicio')::int) AS carregado_desde,
              max(coletado_em) AS ultima_coleta_em
       FROM bronze.coleta
       WHERE fonte = $1 AND status_http = 200 AND payload->>'agravo' = $2`,
      [FONTE_INFODENGUE, agravo],
    );
    const janela = janelaInfoDengue({
      carregadoDesde: rows[0].carregado_desde,
      ultimaColetaEm: rows[0].ultima_coleta_em,
      agora: new Date(),
    });
    if (!janela) continue;
    ok = (await gravarColeta(pool, await coletarInfoDengue(agravo, janela))) && ok;
  }
  return ok;
}

// Chama as APIs e grava as respostas no bronze. Devolve false se alguma fonte
// falhou.
export async function coletar(pool: pg.Pool): Promise<boolean> {
  const openMeteo = await gravarColeta(pool, await coletarOpenMeteo());
  const cemaden = await coletarChuvaMedida(pool);
  const arboviroses = await coletarArboviroses(pool);
  const mapa = await coletarMapa(pool);
  const historico = await coletarHistorico(pool);
  const infoDengue = await coletarSituacaoArboviroses(pool);
  return openMeteo && cemaden && arboviroses && mapa && historico && infoDengue;
}

// Leituras de uma fonte: cada coleta pendente vira upsert no gold, numa
// transação por coleta.
async function tratarLeituras(
  pool: pg.Pool,
  fonte: string,
  extrair: (payload: unknown, coletadoEm: Date) => Leitura[],
): Promise<boolean> {
  const { rows: coletas } = await pool.query<{
    id: string;
    payload: unknown;
    coletado_em: Date;
  }>(
    `SELECT id, payload, coletado_em
     FROM bronze.coleta
     WHERE fonte = $1 AND status_http = 200 AND processado_em IS NULL
     ORDER BY coletado_em`,
    [fonte],
  );

  let ok = true;
  for (const coleta of coletas) {
    const cliente = await pool.connect();
    try {
      await cliente.query('BEGIN');
      const leituras = extrair(coleta.payload, coleta.coletado_em);
      for (const l of leituras) {
        await cliente.query(UPSERT, [
          l.fonte,
          l.estacao,
          l.territorio,
          l.variavel,
          l.valor,
          l.lidaEm,
        ]);
      }
      await cliente.query(
        'UPDATE bronze.coleta SET processado_em = now() WHERE id = $1',
        [coleta.id],
      );
      await cliente.query('COMMIT');
      console.log(`coleta ${coleta.id}: ${leituras.length} leituras`);
    } catch (erro) {
      await cliente.query('ROLLBACK');
      console.error(`coleta ${coleta.id}: ${String(erro)}`);
      ok = false;
    } finally {
      cliente.release();
    }
  }
  console.log(`${coletas.length} coletas pendentes do ${fonte} lidas`);
  return ok;
}

// DEC-045: a chuva do modelo sai do gold; a das coletas antigas fica no bronze.
async function apagarChuvaDoModelo(pool: pg.Pool): Promise<boolean> {
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM gold.leitura_climatica
       WHERE fonte = 'openmeteo' AND variavel = 'precipitacao_mm'`,
    );
    if (rowCount) console.log(`openmeteo: ${rowCount} leituras de chuva apagadas`);
    return true;
  } catch (erro) {
    console.error(`openmeteo: ${String(erro)}`);
    return false;
  }
}

// Depois dos limites (tratar), para a estação cair no distrito certo
async function tratarCemaden(pool: pg.Pool): Promise<boolean> {
  let limites: LimiteDoTerritorio[];
  try {
    const { rows } = await pool.query<{
      nome: string;
      limite: { coordinates: LimiteDoTerritorio['coordenadas'] };
    }>(
      `SELECT nome, limite FROM gold.territorio
       WHERE tipo = 'DS' AND limite IS NOT NULL ORDER BY numero`,
    );
    limites = rows.map((r) => ({
      territorio: r.nome,
      coordenadas: r.limite.coordinates,
    }));
  } catch (erro) {
    console.error(`${FONTE_CEMADEN}: ${String(erro)}`);
    return false;
  }
  return tratarLeituras(pool, FONTE_CEMADEN, (payload) =>
    extrairLeiturasCemaden(payload, limites),
  );
}

// DEC-048: cada bairro ganha o distrito de gold.bairro_territorio; bairro fora
// da lista ("NAO INFORMADO") fica no Recife. Roda em todo ciclo, e não só com
// coleta nova, para acertar também as linhas gravadas antes do catálogo.
const ATRIBUIR_DISTRITO = `
  UPDATE gold.indicador_territorio i
  SET territorio = b.territorio
  FROM gold.bairro_territorio b
  WHERE i.fonte = $1 AND b.bairro = i.bairro AND i.territorio <> b.territorio`;

async function atribuirDistrito(pool: pg.Pool): Promise<boolean> {
  try {
    const { rowCount } = await pool.query(ATRIBUIR_DISTRITO, [FONTE_ARBOVIROSES]);
    if (rowCount) console.log(`${FONTE_ARBOVIROSES}: distrito em ${rowCount} linhas`);
    return true;
  } catch (erro) {
    console.error(`${FONTE_ARBOVIROSES}: ${String(erro)}`);
    return false;
  }
}

// Com alguma coleta nova, refaz o gold da fonte a partir da última coleta de
// cada recurso: um recurso republicado pode ter perdido casos (fichas
// descartadas depois), e o upsert sozinho deixaria a contagem antiga.
async function tratarArboviroses(pool: pg.Pool): Promise<boolean> {
  const { rows: pendentes } = await pool.query<{ id: string }>(
    `SELECT id FROM bronze.coleta
     WHERE fonte = $1 AND status_http = 200 AND processado_em IS NULL`,
    [FONTE_ARBOVIROSES],
  );
  if (pendentes.length === 0) return atribuirDistrito(pool);

  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const { rows: ultimas } = await cliente.query<{ payload: unknown }>(
      `SELECT DISTINCT ON (payload->>'recurso') payload
       FROM bronze.coleta
       WHERE fonte = $1 AND status_http = 200
       ORDER BY payload->>'recurso', coletado_em DESC`,
      [FONTE_ARBOVIROSES],
    );
    const indicadores = montarIndicadores(ultimas.map((u) => u.payload));

    await cliente.query(
      'DELETE FROM gold.indicador_territorio WHERE fonte = $1',
      [FONTE_ARBOVIROSES],
    );
    // Um INSERT só, com uma lista por coluna: milhares de linhas sem milhares
    // de idas ao banco
    await cliente.query(
      `INSERT INTO gold.indicador_territorio
         (fonte, territorio, bairro, indicador, periodo, valor)
       SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[],
                            $5::text[], $6::int[])`,
      [
        indicadores.map((i) => i.fonte),
        indicadores.map((i) => i.territorio),
        indicadores.map((i) => i.bairro),
        indicadores.map((i) => i.indicador),
        indicadores.map((i) => i.periodo),
        indicadores.map((i) => i.valor),
      ],
    );
    await cliente.query(ATRIBUIR_DISTRITO, [FONTE_ARBOVIROSES]);
    await cliente.query(
      'UPDATE bronze.coleta SET processado_em = now() WHERE id = ANY($1)',
      [pendentes.map((p) => p.id)],
    );
    await cliente.query('COMMIT');
    console.log(
      `${FONTE_ARBOVIROSES}: ${pendentes.length} coletas novas, ${indicadores.length} linhas no gold`,
    );
    return true;
  } catch (erro) {
    await cliente.query('ROLLBACK');
    console.error(`${FONTE_ARBOVIROSES}: ${String(erro)}`);
    return false;
  } finally {
    cliente.release();
  }
}

// Fontes do mapa (DEC-038): com coleta nova, refaz o gold da fonte numa
// transação a partir da coleta mais recente de cada recurso.
async function refazerSeHouverNova(
  pool: pg.Pool,
  fonte: string,
  refazer: (cliente: pg.PoolClient, payloads: unknown[]) => Promise<number>,
): Promise<boolean> {
  const { rows: pendentes } = await pool.query<{ id: string }>(
    `SELECT id FROM bronze.coleta
     WHERE fonte = $1 AND status_http = 200 AND processado_em IS NULL`,
    [fonte],
  );
  if (pendentes.length === 0) return true;

  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const { rows: ultimas } = await cliente.query<{ payload: unknown }>(
      `SELECT DISTINCT ON (coalesce(payload->>'recurso', '')) payload
       FROM bronze.coleta
       WHERE fonte = $1 AND status_http = 200
       ORDER BY coalesce(payload->>'recurso', ''), coletado_em DESC`,
      [fonte],
    );
    const linhas = await refazer(
      cliente,
      ultimas.map((u) => u.payload),
    );
    await cliente.query(
      'UPDATE bronze.coleta SET processado_em = now() WHERE id = ANY($1)',
      [pendentes.map((p) => p.id)],
    );
    await cliente.query('COMMIT');
    console.log(`${fonte}: ${pendentes.length} coletas novas, ${linhas} linhas no gold`);
    return true;
  } catch (erro) {
    await cliente.query('ROLLBACK');
    console.error(`${fonte}: ${String(erro)}`);
    return false;
  } finally {
    cliente.release();
  }
}

// Bairro fora de gold.bairro_territorio fica no Recife (DEC-048)
async function gravarAreasDeRisco(
  cliente: pg.PoolClient,
  payloads: unknown[],
): Promise<number> {
  const areas = montarAreasDeRisco(payloads);
  await cliente.query('DELETE FROM gold.area_risco WHERE fonte = $1', [
    FONTE_AREAS_RISCO,
  ]);
  await cliente.query(
    `INSERT INTO gold.area_risco
       (fonte, regional, territorio, bairro, localidade, endereco, descricao,
        nivel, latitude, longitude)
     SELECT $1, a.regional, coalesce(b.territorio, 'Recife'), a.bairro,
            a.localidade, a.endereco, a.descricao, a.nivel, a.latitude,
            a.longitude
     FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::text[],
                 $7::smallint[], $8::numeric[], $9::numeric[])
       AS a(regional, bairro, localidade, endereco, descricao, nivel, latitude,
            longitude)
     LEFT JOIN gold.bairro_territorio b ON b.bairro = a.bairro`,
    [
      FONTE_AREAS_RISCO,
      areas.map((a) => a.regional),
      areas.map((a) => a.bairro),
      areas.map((a) => a.localidade),
      areas.map((a) => a.endereco),
      areas.map((a) => a.descricao),
      areas.map((a) => a.nivel),
      areas.map((a) => a.latitude),
      areas.map((a) => a.longitude),
    ],
  );
  return areas.length;
}

// PR-030: só bairros da lista da Prefeitura; um nome desconhecido falha a
// transação em vez de sumir com a população
async function gravarPopulacao(
  cliente: pg.PoolClient,
  payloads: unknown[],
): Promise<number> {
  const [payload] = payloads;
  const populacao = montarPopulacao(payload);
  await cliente.query('DELETE FROM gold.populacao_bairro');
  await cliente.query(
    `INSERT INTO gold.populacao_bairro (bairro, territorio, populacao, ano, fonte)
     SELECT p.bairro, b.territorio, p.populacao, $3, $4
     FROM unnest($1::text[], $2::int[]) AS p(bairro, populacao)
     JOIN gold.bairro_territorio b ON b.bairro = p.bairro`,
    [
      populacao.map((p) => p.bairro),
      populacao.map((p) => p.populacao),
      Number(VERSAO_POPULACAO),
      FONTE_POPULACAO,
    ],
  );
  const { rows } = await cliente.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM gold.populacao_bairro',
  );
  if (rows[0].n !== populacao.length) {
    throw new Error(
      `${populacao.length - rows[0].n} bairros do IBGE fora de gold.bairro_territorio`,
    );
  }
  return rows[0].n;
}

async function gravarLimites(
  cliente: pg.PoolClient,
  payloads: unknown[],
): Promise<number> {
  const [payload] = payloads;
  const limites = montarLimites(payload);
  for (const { numero, limite } of limites) {
    await cliente.query(
      "UPDATE gold.territorio SET limite = $1 WHERE tipo = 'DS' AND numero = $2",
      [JSON.stringify(limite), numero],
    );
  }
  return limites.length;
}

// Uma coleta mais nova revisa os dias que já existiam (DEC-042). Um INSERT só,
// com uma lista por coluna.
const UPSERT_CLIMA_DIARIO = `
  INSERT INTO gold.clima_diario
    (fonte, estacao, territorio, dia, chuva_mm, temp_media_c, temp_min_c,
     temp_max_c, umidade_media_pct)
  SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::date[],
                       $5::numeric[], $6::numeric[], $7::numeric[],
                       $8::numeric[], $9::numeric[])
  ON CONFLICT (fonte, estacao, dia) DO UPDATE SET
    chuva_mm = EXCLUDED.chuva_mm,
    temp_media_c = EXCLUDED.temp_media_c,
    temp_min_c = EXCLUDED.temp_min_c,
    temp_max_c = EXCLUDED.temp_max_c,
    umidade_media_pct = EXCLUDED.umidade_media_pct,
    atualizado_em = now()`;

async function tratarClimaHistorico(pool: pg.Pool): Promise<boolean> {
  const { rows: coletas } = await pool.query<{ id: string; payload: unknown }>(
    `SELECT id, payload FROM bronze.coleta
     WHERE fonte = $1 AND status_http = 200 AND processado_em IS NULL
     ORDER BY coletado_em`,
    [FONTE_CLIMA_HISTORICO],
  );

  let ok = true;
  for (const coleta of coletas) {
    const cliente = await pool.connect();
    try {
      await cliente.query('BEGIN');
      const dias = extrairDias(coleta.payload);
      await cliente.query(UPSERT_CLIMA_DIARIO, [
        dias.map((d) => d.fonte),
        dias.map((d) => d.estacao),
        dias.map((d) => d.territorio),
        dias.map((d) => d.dia),
        dias.map((d) => d.chuvaMm),
        dias.map((d) => d.tempMediaC),
        dias.map((d) => d.tempMinC),
        dias.map((d) => d.tempMaxC),
        dias.map((d) => d.umidadeMediaPct),
      ]);
      await cliente.query(
        'UPDATE bronze.coleta SET processado_em = now() WHERE id = $1',
        [coleta.id],
      );
      await cliente.query('COMMIT');
      console.log(`coleta ${coleta.id}: ${dias.length} dias de clima`);
    } catch (erro) {
      await cliente.query('ROLLBACK');
      console.error(`coleta ${coleta.id}: ${String(erro)}`);
      ok = false;
    } finally {
      cliente.release();
    }
  }
  return ok;
}

// Uma coleta mais nova revisa as semanas que já existiam (o InfoDengue
// atualiza os casos e a estimativa das semanas recentes). Um INSERT só, com
// uma lista por coluna.
const UPSERT_INFODENGUE = `
  INSERT INTO gold.arbovirose_recife
    (fonte, indicador, periodo, inicio_semana, casos, casos_estimados,
     casos_estimados_min, casos_estimados_max, nivel, rt, receptivo,
     transmissao)
  SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::date[],
                       $5::int[], $6::numeric[], $7::int[], $8::int[],
                       $9::smallint[], $10::numeric[], $11::smallint[],
                       $12::smallint[])
  ON CONFLICT (fonte, indicador, periodo) DO UPDATE SET
    inicio_semana = EXCLUDED.inicio_semana,
    casos = EXCLUDED.casos,
    casos_estimados = EXCLUDED.casos_estimados,
    casos_estimados_min = EXCLUDED.casos_estimados_min,
    casos_estimados_max = EXCLUDED.casos_estimados_max,
    nivel = EXCLUDED.nivel,
    rt = EXCLUDED.rt,
    receptivo = EXCLUDED.receptivo,
    transmissao = EXCLUDED.transmissao,
    atualizado_em = now()`;

async function tratarInfoDengue(pool: pg.Pool): Promise<boolean> {
  const { rows: coletas } = await pool.query<{ id: string; payload: unknown }>(
    `SELECT id, payload FROM bronze.coleta
     WHERE fonte = $1 AND status_http = 200 AND processado_em IS NULL
     ORDER BY coletado_em`,
    [FONTE_INFODENGUE],
  );

  let ok = true;
  for (const coleta of coletas) {
    const cliente = await pool.connect();
    try {
      await cliente.query('BEGIN');
      const semanas = extrairSemanasInfoDengue(coleta.payload);
      await cliente.query(UPSERT_INFODENGUE, [
        semanas.map((s) => s.fonte),
        semanas.map((s) => s.indicador),
        semanas.map((s) => s.periodo),
        semanas.map((s) => s.inicioSemana),
        semanas.map((s) => s.casos),
        semanas.map((s) => s.casosEstimados),
        semanas.map((s) => s.casosEstimadosMin),
        semanas.map((s) => s.casosEstimadosMax),
        semanas.map((s) => s.nivel),
        semanas.map((s) => s.rt),
        semanas.map((s) => s.receptivo),
        semanas.map((s) => s.transmissao),
      ]);
      await cliente.query(
        'UPDATE bronze.coleta SET processado_em = now() WHERE id = $1',
        [coleta.id],
      );
      await cliente.query('COMMIT');
      console.log(`coleta ${coleta.id}: ${semanas.length} semanas do InfoDengue`);
    } catch (erro) {
      await cliente.query('ROLLBACK');
      console.error(`coleta ${coleta.id}: ${String(erro)}`);
      ok = false;
    } finally {
      cliente.release();
    }
  }
  return ok;
}

// Move as coletas pendentes do bronze para o gold. Devolve false se alguma
// falhou.
export async function tratar(pool: pg.Pool): Promise<boolean> {
  const openMeteo = await tratarLeituras(pool, 'openmeteo', extrairLeituras);
  const chuvaDoModelo = await apagarChuvaDoModelo(pool);
  const arboviroses = await tratarArboviroses(pool);
  const areas = await refazerSeHouverNova(
    pool,
    FONTE_AREAS_RISCO,
    gravarAreasDeRisco,
  );
  const populacao = await refazerSeHouverNova(
    pool,
    FONTE_POPULACAO,
    gravarPopulacao,
  );
  const limites = await refazerSeHouverNova(
    pool,
    FONTE_LIMITES_DS,
    gravarLimites,
  );
  const cemaden = await tratarCemaden(pool);
  const historico = await tratarClimaHistorico(pool);
  const infoDengue = await tratarInfoDengue(pool);
  return (
    openMeteo &&
    chuvaDoModelo &&
    arboviroses &&
    areas &&
    populacao &&
    limites &&
    cemaden &&
    historico &&
    infoDengue
  );
}
