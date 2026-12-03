import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { janelaInfoDengue, urlInfoDengue } from './infodengue.js';

// 2026-11-28 10:00 no Recife (UTC-3)
const AGORA = new Date('2026-11-28T13:00:00Z');
const horasAntes = (h: number) => new Date(AGORA.getTime() - h * 3_600_000);

describe('janelaInfoDengue', () => {
  const base = { carregadoDesde: null, ultimaColetaEm: null, agora: AGORA };

  it('loads everything since 2021 the first time', () => {
    assert.deepEqual(janelaInfoDengue(base), { anoInicio: 2021, anoFim: 2026 });
  });

  it('loads everything again if the first load did not reach 2021', () => {
    assert.deepEqual(
      janelaInfoDengue({ ...base, carregadoDesde: 2026, ultimaColetaEm: horasAntes(1) }),
      { anoInicio: 2021, anoFim: 2026 },
    );
  });

  it('then refreshes only the current year, once a day', () => {
    const carregado = { ...base, carregadoDesde: 2021 };

    assert.equal(janelaInfoDengue({ ...carregado, ultimaColetaEm: horasAntes(3) }), null);
    assert.deepEqual(janelaInfoDengue({ ...carregado, ultimaColetaEm: horasAntes(21) }), {
      anoInicio: 2026,
      anoFim: 2026,
    });
  });

  it('also refreshes the previous year in January and February', () => {
    const janeiro = new Date('2027-01-10T13:00:00Z');
    assert.deepEqual(
      janelaInfoDengue({
        carregadoDesde: 2021,
        ultimaColetaEm: new Date('2027-01-09T00:00:00Z'),
        agora: janeiro,
      }),
      { anoInicio: 2026, anoFim: 2027 },
    );
  });

  it('uses the Recife year at New Year in UTC', () => {
    // 01:00 UTC de 1º de janeiro ainda é 31 de dezembro no Recife
    assert.deepEqual(
      janelaInfoDengue({ ...base, agora: new Date('2027-01-01T01:00:00Z') }),
      { anoInicio: 2021, anoFim: 2026 },
    );
  });
});

describe('urlInfoDengue', () => {
  it('asks for every week of the years in the window, for Recife', () => {
    const url = new URL(urlInfoDengue('chikungunya', { anoInicio: 2025, anoFim: 2026 }));

    assert.equal(url.origin + url.pathname, 'https://info.dengue.mat.br/api/alertcity');
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      geocode: '2611606',
      disease: 'chikungunya',
      format: 'json',
      ew_start: '1',
      ew_end: '53',
      ey_start: '2025',
      ey_end: '2026',
    });
  });
});
