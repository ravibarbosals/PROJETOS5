export interface Coleta {
  fonte: string;
  url: string;
  statusHttp: number;
  payload: unknown;
}

export interface PontoOpenMeteo {
  estacao: string;
  territorio: string;
  latitude: string;
  longitude: string;
}

const FONTE = 'openmeteo';

// Um ponto por Distrito Sanitário (DEC-048), no centróide do polígono oficial
// ("Distritos Sanitários do Recife", dados abertos da Prefeitura); cada um
// conferido dentro do próprio distrito. O Open-Meteo é uma grade de ~8 km:
// pontos vizinhos podem cair na mesma célula. A API devolve uma lista na
// mesma ordem dos pontos.
export const PONTOS: readonly PontoOpenMeteo[] = [
  { estacao: 'ds1', territorio: 'DS I', latitude: '-8.0600', longitude: '-34.8829' },
  { estacao: 'ds2', territorio: 'DS II', latitude: '-8.0166', longitude: '-34.8952' },
  { estacao: 'ds3', territorio: 'DS III', latitude: '-8.0231', longitude: '-34.9285' },
  { estacao: 'ds4', territorio: 'DS IV', latitude: '-8.0474', longitude: '-34.9553' },
  { estacao: 'ds5', territorio: 'DS V', latitude: '-8.0816', longitude: '-34.9421' },
  { estacao: 'ds6', territorio: 'DS VI', latitude: '-8.1087', longitude: '-34.9027' },
  { estacao: 'ds7', territorio: 'DS VII', latitude: '-7.9665', longitude: '-34.9487' },
  { estacao: 'ds8', territorio: 'DS VIII', latitude: '-8.1224', longitude: '-34.9393' },
];

// Dados por hora dos últimos 7 dias e de hoje, horários em UTC. Os 7 dias
// passados preenchem as lacunas de quando o sistema ficou desligado (o upsert
// não duplica)
const URL_OPENMETEO =
  'https://api.open-meteo.com/v1/forecast?' +
  new URLSearchParams({
    latitude: PONTOS.map((p) => p.latitude).join(','),
    longitude: PONTOS.map((p) => p.longitude).join(','),
    // Sem precipitation: a chuva vem do Cemaden (DEC-045)
    hourly: 'temperature_2m,relative_humidity_2m,surface_pressure',
    past_days: '7',
    forecast_days: '1',
    timezone: 'GMT',
  }).toString();

export async function coletarOpenMeteo(): Promise<Coleta> {
  try {
    const resposta = await fetch(URL_OPENMETEO, {
      signal: AbortSignal.timeout(30_000),
    });
    const payload: unknown = resposta.ok
      ? await resposta.json()
      : { erro: await resposta.text() };
    return {
      fonte: FONTE,
      url: URL_OPENMETEO,
      statusHttp: resposta.status,
      payload,
    };
  } catch (erro) {
    // Falha de rede ou timeout: sem status HTTP, registrado como 0
    return {
      fonte: FONTE,
      url: URL_OPENMETEO,
      statusHttp: 0,
      payload: { erro: String(erro) },
    };
  }
}
