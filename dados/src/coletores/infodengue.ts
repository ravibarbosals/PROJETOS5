import { hojeNoRecife } from './openmeteo-historico.js';
import type { Coleta } from './openmeteo.js';

export const FONTE_INFODENGUE = 'infodengue';

// DEC-047: o InfoDengue só tem o Recife inteiro (IBGE 2611606). Zika parou
// de ser publicada em 2024 (última semana: 2024-SE07), por isso fica de fora.
export const AGRAVOS_INFODENGUE = ['dengue', 'chikungunya'] as const;
export type AgravoInfoDengue = (typeof AGRAVOS_INFODENGUE)[number];

const GEOCODIGO_RECIFE = '2611606';

// Mesmo início das arboviroses dos Dados Abertos (DEC-043)
export const PRIMEIRO_ANO = 2021;

// O InfoDengue revisa as semanas recentes (casos atrasados e a estimativa):
// uma vez por dia, a coleta refaz o ano corrente. Em janeiro e fevereiro,
// também o ano anterior, para cobrir as últimas semanas dele.
const HORAS_ENTRE_COLETAS = 20;

export interface JanelaInfoDengue {
  anoInicio: number;
  anoFim: number;
}

interface EstadoInfoDengue {
  // Menor ano inicial entre as coletas bem-sucedidas do agravo; nulo se nunca
  // coletou
  carregadoDesde: number | null;
  ultimaColetaEm: Date | null;
  agora: Date;
}

// A primeira carga traz tudo desde PRIMEIRO_ANO; depois, no máximo uma vez a
// cada HORAS_ENTRE_COLETAS, só o trecho que ainda muda.
export function janelaInfoDengue(estado: EstadoInfoDengue): JanelaInfoDengue | null {
  const [ano, mes] = hojeNoRecife(estado.agora).split('-').map(Number);

  if (estado.carregadoDesde === null || estado.carregadoDesde > PRIMEIRO_ANO) {
    return { anoInicio: PRIMEIRO_ANO, anoFim: ano };
  }
  const horasDesde =
    estado.ultimaColetaEm &&
    (estado.agora.getTime() - estado.ultimaColetaEm.getTime()) / 3_600_000;
  if (horasDesde !== null && horasDesde < HORAS_ENTRE_COLETAS) return null;

  return { anoInicio: mes <= 2 ? ano - 1 : ano, anoFim: ano };
}

export function urlInfoDengue(
  agravo: AgravoInfoDengue,
  { anoInicio, anoFim }: JanelaInfoDengue,
): string {
  return (
    'https://info.dengue.mat.br/api/alertcity?' +
    new URLSearchParams({
      geocode: GEOCODIGO_RECIFE,
      disease: agravo,
      format: 'json',
      ew_start: '1',
      ew_end: '53',
      ey_start: String(anoInicio),
      ey_end: String(anoFim),
    }).toString()
  );
}

// O payload guarda o agravo e a janela junto com a resposta, para a próxima
// coleta saber até onde a carga já foi. A API responde erro com HTTP 200 e um
// objeto ({ error_message }) no lugar da lista: isso conta como falha.
export async function coletarInfoDengue(
  agravo: AgravoInfoDengue,
  janela: JanelaInfoDengue,
): Promise<Coleta> {
  const url = urlInfoDengue(agravo, janela);
  const base = { agravo, ...janela };
  try {
    const resposta = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!resposta.ok) {
      return {
        fonte: FONTE_INFODENGUE,
        url,
        statusHttp: resposta.status,
        payload: { ...base, erro: await resposta.text() },
      };
    }
    const corpo: unknown = await resposta.json();
    if (!Array.isArray(corpo)) {
      return {
        fonte: FONTE_INFODENGUE,
        url,
        statusHttp: 0,
        payload: { ...base, erro: corpo },
      };
    }
    return {
      fonte: FONTE_INFODENGUE,
      url,
      statusHttp: 200,
      payload: { ...base, resposta: corpo },
    };
  } catch (erro) {
    // Falha de rede ou timeout: sem status HTTP, registrado como 0
    return {
      fonte: FONTE_INFODENGUE,
      url,
      statusHttp: 0,
      payload: { ...base, erro: String(erro) },
    };
  }
}
