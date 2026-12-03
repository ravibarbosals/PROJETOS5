-- Schemas e tabelas do gold da pipeline de dados (DEC-024, docs: guia-dados
-- etapa 2). Idempotente: pode rodar de novo num banco que já existe.

CREATE SCHEMA IF NOT EXISTS bronze;
CREATE SCHEMA IF NOT EXISTS gold;
CREATE SCHEMA IF NOT EXISTS app;

CREATE TABLE IF NOT EXISTS bronze.coleta (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fonte         text        NOT NULL,
  url           text        NOT NULL,
  status_http   integer     NOT NULL,
  payload       jsonb,
  coletado_em   timestamptz NOT NULL DEFAULT now(),
  processado_em timestamptz
);
CREATE INDEX IF NOT EXISTS coleta_pendente_idx ON bronze.coleta (fonte, coletado_em)
  WHERE processado_em IS NULL;

CREATE TABLE IF NOT EXISTS gold.leitura_climatica (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fonte         text        NOT NULL,
  estacao       text        NOT NULL,
  territorio    text        NOT NULL,
  variavel      text        NOT NULL CHECK (variavel IN ('precipitacao_mm', 'temperatura_c', 'umidade_pct', 'pressao_hpa')),
  valor         numeric(8,2) NOT NULL,
  lida_em       timestamptz NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leitura_climatica_uk UNIQUE (fonte, estacao, variavel, lida_em)
);

CREATE OR REPLACE VIEW gold.fonte_status AS
SELECT fonte, max(coletado_em) AS ultima_atualizacao
FROM bronze.coleta
WHERE status_http = 200
GROUP BY fonte;

-- Casos prováveis de arbovirose por bairro e semana epidemiológica (DEC-031).
-- Só contagens: o coletor agrega antes de gravar (REQ-014).
CREATE TABLE IF NOT EXISTS gold.indicador_territorio (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fonte         text        NOT NULL,
  territorio    text        NOT NULL,
  bairro        text        NOT NULL,
  indicador     text        NOT NULL CHECK (indicador IN ('dengue', 'chikungunya', 'zika')),
  periodo       text        NOT NULL CHECK (periodo ~ '^[0-9]{4}-SE[0-9]{2}$'),
  valor         integer     NOT NULL CHECK (valor >= 0),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT indicador_territorio_uk UNIQUE (fonte, indicador, bairro, periodo)
);

-- Conversão RPA -> Distrito Sanitário (DEC-048, DEC-049, TASK-085). Só roda
-- num banco que ainda tem o catálogo por RPA (coluna rpa): troca o catálogo e
-- marca para a pipeline refazer o que dependia do território. As leituras do
-- Open-Meteo por RPA saem (as por DS voltam com os 7 dias passados da API).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'gold' AND table_name = 'territorio'
      AND column_name = 'rpa'
  ) THEN
    DELETE FROM gold.populacao_bairro;
    DELETE FROM gold.clima_diario;
    -- CASCADE: leva junto a chave de populacao_bairro, recriada abaixo
    DROP TABLE gold.bairro_rpa CASCADE;
    DELETE FROM gold.leitura_climatica
      WHERE fonte = 'openmeteo' AND estacao LIKE 'rpa%';
    DELETE FROM gold.leitura_climatica WHERE fonte = 'cemaden';
    UPDATE gold.area_risco SET territorio = 'Recife';
    UPDATE gold.indicador_territorio SET territorio = 'Recife';
    -- Pluviômetros, áreas de risco e população: refeitos do bronze
    UPDATE bronze.coleta SET processado_em = NULL
      WHERE fonte IN ('cemaden', 'recife_areas_risco', 'ibge_populacao')
        AND status_http = 200;
    -- Coleta do Open-Meteo ainda não tratada tem os 6 pontos das RPAs
    UPDATE bronze.coleta SET processado_em = now()
      WHERE fonte IN ('openmeteo', 'openmeteo_historico')
        AND processado_em IS NULL;
    DELETE FROM gold.territorio WHERE tipo = 'RPA';
    ALTER TABLE gold.territorio DROP CONSTRAINT territorio_hierarquia_ck;
    ALTER TABLE gold.territorio DROP CONSTRAINT territorio_tipo_check;
    ALTER TABLE gold.territorio DROP COLUMN rpa;
    ALTER TABLE gold.territorio
      ADD COLUMN numero smallint UNIQUE CHECK (numero BETWEEN 1 AND 8),
      ADD CONSTRAINT territorio_tipo_check CHECK (tipo IN ('MUNICIPIO', 'DS')),
      ADD CONSTRAINT territorio_hierarquia_ck CHECK (
        (tipo = 'MUNICIPIO' AND pai IS NULL AND numero IS NULL) OR
        (tipo = 'DS' AND pai IS NOT NULL AND numero IS NOT NULL)
      );
  END IF;
END $$;

-- Territórios (DEC-048): o Recife e os 8 Distritos Sanitários, com o nome que
-- aparece nas telas e grava na coluna territorio das outras tabelas. numero é
-- o do DS (1 a 8). limite: GeoJSON MultiPolygon em longitude/latitude, gravado
-- pela pipeline a partir de "Distritos Sanitários do Recife" (dados abertos da
-- Prefeitura); nulo no Recife.
CREATE TABLE IF NOT EXISTS gold.territorio (
  nome   text     PRIMARY KEY,
  tipo   text     NOT NULL CONSTRAINT territorio_tipo_check
                  CHECK (tipo IN ('MUNICIPIO', 'DS')),
  pai    text     REFERENCES gold.territorio (nome),
  numero smallint UNIQUE CHECK (numero BETWEEN 1 AND 8),
  limite jsonb,
  CONSTRAINT territorio_hierarquia_ck CHECK (
    (tipo = 'MUNICIPIO' AND pai IS NULL AND numero IS NULL) OR
    (tipo = 'DS' AND pai IS NOT NULL AND numero IS NOT NULL)
  )
);
INSERT INTO gold.territorio (nome, tipo, pai, numero) VALUES
  ('Recife', 'MUNICIPIO', NULL, NULL),
  ('DS I', 'DS', 'Recife', 1),
  ('DS II', 'DS', 'Recife', 2),
  ('DS III', 'DS', 'Recife', 3),
  ('DS IV', 'DS', 'Recife', 4),
  ('DS V', 'DS', 'Recife', 5),
  ('DS VI', 'DS', 'Recife', 6),
  ('DS VII', 'DS', 'Recife', 7),
  ('DS VIII', 'DS', 'Recife', 8)
ON CONFLICT (nome) DO NOTHING;

-- Bairro -> DS (DEC-048), com o nome normalizado como o coletor de
-- arboviroses grava (maiúsculas, sem acento). Tirado do GeoJSON dos distritos
-- (o centro de cada bairro de "Bairros do Recife" dentro do polígono), e não
-- do CSV "Distritos Sanitários - descrição dos bairros", que troca o DS VII
-- com o DS VIII em 15 bairros.
CREATE TABLE IF NOT EXISTS gold.bairro_territorio (
  bairro     text PRIMARY KEY,
  territorio text NOT NULL REFERENCES gold.territorio (nome)
);
INSERT INTO gold.bairro_territorio (bairro, territorio) VALUES
  ('AFLITOS', 'DS III'),
  ('AFOGADOS', 'DS V'),
  ('AGUA FRIA', 'DS II'),
  ('ALTO DO MANDU', 'DS III'),
  ('ALTO JOSE BONIFACIO', 'DS VII'),
  ('ALTO JOSE DO PINHO', 'DS VII'),
  ('ALTO SANTA TEREZINHA', 'DS II'),
  ('APIPUCOS', 'DS III'),
  ('AREIAS', 'DS V'),
  ('ARRUDA', 'DS II'),
  ('BARRO', 'DS V'),
  ('BEBERIBE', 'DS II'),
  ('BOA VIAGEM', 'DS VI'),
  ('BOA VISTA', 'DS I'),
  ('BOMBA DO HEMETERIO', 'DS II'),
  ('BONGI', 'DS V'),
  ('BRASILIA TEIMOSA', 'DS VI'),
  ('BREJO DA GUABIRABA', 'DS VII'),
  ('BREJO DE BEBERIBE', 'DS VII'),
  ('CABANGA', 'DS I'),
  ('CACOTE', 'DS V'),
  ('CAJUEIRO', 'DS II'),
  ('CAMPINA DO BARRETO', 'DS II'),
  ('CAMPO GRANDE', 'DS II'),
  ('CASA AMARELA', 'DS III'),
  ('CASA FORTE', 'DS III'),
  ('CAXANGA', 'DS IV'),
  ('CIDADE UNIVERSITARIA', 'DS IV'),
  ('COELHOS', 'DS I'),
  ('COHAB', 'DS VIII'),
  ('COQUEIRAL', 'DS V'),
  ('CORDEIRO', 'DS IV'),
  ('CORREGO DO JENIPAPO', 'DS VII'),
  ('CURADO', 'DS V'),
  ('DERBY', 'DS III'),
  ('DOIS IRMAOS', 'DS III'),
  ('DOIS UNIDOS', 'DS II'),
  ('ENCRUZILHADA', 'DS II'),
  ('ENGENHO DO MEIO', 'DS IV'),
  ('ESPINHEIRO', 'DS III'),
  ('ESTANCIA', 'DS V'),
  ('FUNDAO', 'DS II'),
  ('GRACAS', 'DS III'),
  ('GUABIRABA', 'DS VII'),
  ('HIPODROMO', 'DS II'),
  ('IBURA', 'DS VIII'),
  ('ILHA DO LEITE', 'DS I'),
  ('ILHA DO RETIRO', 'DS IV'),
  ('ILHA JOANA BEZERRA', 'DS I'),
  ('IMBIRIBEIRA', 'DS VI'),
  ('IPSEP', 'DS VI'),
  ('IPUTINGA', 'DS IV'),
  ('JAQUEIRA', 'DS III'),
  ('JARDIM SAO PAULO', 'DS V'),
  ('JIQUIA', 'DS V'),
  ('JORDAO', 'DS VIII'),
  ('LINHA DO TIRO', 'DS II'),
  ('MACAXEIRA', 'DS VII'),
  ('MADALENA', 'DS IV'),
  ('MANGABEIRA', 'DS VII'),
  ('MANGUEIRA', 'DS V'),
  ('MONTEIRO', 'DS III'),
  ('MORRO DA CONCEICAO', 'DS VII'),
  ('MUSTARDINHA', 'DS V'),
  ('NOVA DESCOBERTA', 'DS VII'),
  ('PAISSANDU', 'DS I'),
  ('PARNAMIRIM', 'DS III'),
  ('PASSARINHO', 'DS VII'),
  ('PAU FERRO', 'DS VII'),
  ('PEIXINHOS', 'DS II'),
  ('PINA', 'DS VI'),
  ('POCO', 'DS III'),
  ('PONTO DE PARADA', 'DS II'),
  ('PORTO DA MADEIRA', 'DS II'),
  ('PRADO', 'DS IV'),
  ('RECIFE', 'DS I'),
  ('ROSARINHO', 'DS II'),
  ('SAN MARTIN', 'DS V'),
  ('SANCHO', 'DS V'),
  ('SANTANA', 'DS III'),
  ('SANTO AMARO', 'DS I'),
  ('SANTO ANTONIO', 'DS I'),
  ('SAO JOSE', 'DS I'),
  ('SITIO DOS PINTOS', 'DS III'),
  ('SOLEDADE', 'DS I'),
  ('TAMARINEIRA', 'DS III'),
  ('TEJIPIO', 'DS V'),
  ('TORRE', 'DS IV'),
  ('TORREAO', 'DS II'),
  ('TORROES', 'DS IV'),
  ('TOTO', 'DS V'),
  ('VARZEA', 'DS IV'),
  ('VASCO DA GAMA', 'DS VII'),
  ('ZUMBI', 'DS IV')
ON CONFLICT (bairro) DO NOTHING;

-- Mapa da EST-01 (DEC-038, TASK-071) -------------------------------------

-- Pontos de área de risco da Defesa Civil (dados abertos da Prefeitura; hoje
-- só a Regional Sul). nivel nulo: ponto de lona, deslizamento, não informado.
CREATE TABLE IF NOT EXISTS gold.area_risco (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fonte         text         NOT NULL,
  regional      text         NOT NULL,
  territorio    text         NOT NULL,
  bairro        text         NOT NULL,
  localidade    text         NOT NULL,
  endereco      text         NOT NULL,
  descricao     text         NOT NULL,
  nivel         smallint     CHECK (nivel BETWEEN 1 AND 4),
  latitude      numeric(9,6) NOT NULL,
  longitude     numeric(9,6) NOT NULL,
  atualizado_em timestamptz  NOT NULL DEFAULT now()
);

-- População residente por bairro, Censo 2022 do IBGE (PR-030).
CREATE TABLE IF NOT EXISTS gold.populacao_bairro (
  bairro        text        PRIMARY KEY REFERENCES gold.bairro_territorio (bairro),
  territorio    text        NOT NULL REFERENCES gold.territorio (nome),
  populacao     integer     NOT NULL CHECK (populacao >= 0),
  ano           smallint    NOT NULL,
  fonte         text        NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- Banco convertido de RPA (bloco acima): a chave do bairro foi junto com a
-- gold.bairro_rpa e volta apontando para a gold.bairro_territorio.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'populacao_bairro_bairro_fkey'
  ) THEN
    ALTER TABLE gold.populacao_bairro ADD CONSTRAINT populacao_bairro_bairro_fkey
      FOREIGN KEY (bairro) REFERENCES gold.bairro_territorio (bairro);
  END IF;
END $$;

-- Módulo preditivo (DEC-039, DEC-041, DEC-042) ------------------------------

-- Clima por dia (dia local do Recife) e DS, da API histórica do Open-Meteo.
-- Entrada do modelo de arboviroses; os alertas e as telas continuam em
-- gold.leitura_climatica. Valor nulo: a API não tinha o dado naquele dia.
CREATE TABLE IF NOT EXISTS gold.clima_diario (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fonte             text         NOT NULL,
  estacao           text         NOT NULL,
  territorio        text         NOT NULL REFERENCES gold.territorio (nome),
  dia               date         NOT NULL,
  chuva_mm          numeric(7,2) CHECK (chuva_mm >= 0),
  temp_media_c      numeric(5,2),
  temp_min_c        numeric(5,2),
  temp_max_c        numeric(5,2),
  umidade_media_pct numeric(5,2) CHECK (umidade_media_pct BETWEEN 0 AND 100),
  atualizado_em     timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT clima_diario_uk UNIQUE (fonte, estacao, dia)
);

-- InfoDengue (DEC-047) --------------------------------------------------------

-- Situação semanal das arboviroses no Recife inteiro, do InfoDengue
-- (Fiocruz/FGV). Complementa gold.indicador_territorio (casos por bairro dos
-- Dados Abertos): aqui não há bairro nem distrito. casos_estimados é a estimativa
-- do InfoDengue para as notificações que ainda vão chegar; nivel é o alerta
-- de 1 (verde) a 4 (vermelho); receptivo e transmissao seguem os códigos da
-- API (0 a 3).
CREATE TABLE IF NOT EXISTS gold.arbovirose_recife (
  id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fonte               text         NOT NULL,
  indicador           text         NOT NULL CHECK (indicador IN ('dengue', 'chikungunya', 'zika')),
  periodo             text         NOT NULL CHECK (periodo ~ '^[0-9]{4}-SE[0-9]{2}$'),
  inicio_semana       date         NOT NULL,
  casos               integer      NOT NULL CHECK (casos >= 0),
  casos_estimados     numeric(10,1) NOT NULL CHECK (casos_estimados >= 0),
  casos_estimados_min integer      NOT NULL CHECK (casos_estimados_min >= 0),
  casos_estimados_max integer      NOT NULL CHECK (casos_estimados_max >= 0),
  nivel               smallint     NOT NULL CHECK (nivel BETWEEN 1 AND 4),
  rt                  numeric(8,4) CHECK (rt >= 0),
  receptivo           smallint     NOT NULL CHECK (receptivo BETWEEN 0 AND 3),
  transmissao         smallint     NOT NULL CHECK (transmissao BETWEEN 0 AND 3),
  atualizado_em       timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT arbovirose_recife_uk UNIQUE (fonte, indicador, periodo)
);
