import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PONTOS } from '../coletores/openmeteo.js';
import { extrairLeituras } from './openmeteo.js';

const payload = {
  hourly: {
    time: ['2026-11-17T09:00', '2026-11-17T10:00', '2026-11-17T11:00'],
    precipitation: [0, 2.4, 5],
    temperature_2m: [28.1, null, 30],
    relative_humidity_2m: [80, 75, 70],
    surface_pressure: [1012.3, 1012.1, 1011.8],
  },
};
const coletadoEm = new Date('2026-11-17T10:30:00Z');

describe('extrairLeituras', () => {
  it('turns each hour and variable into one reading in UTC', () => {
    const leituras = extrairLeituras(payload, coletadoEm);

    const umidade = leituras.find(
      (l) =>
        l.variavel === 'umidade_pct' &&
        l.lidaEm.toISOString() === '2026-11-17T10:00:00.000Z',
    );
    assert.equal(umidade?.valor, 75);
    assert.equal(umidade?.fonte, 'openmeteo');
  });

  it('ignores precipitation from old collections (DEC-045)', () => {
    const leituras = extrairLeituras(payload, coletadoEm);

    assert.ok(leituras.every((l) => l.variavel !== 'precipitacao_mm'));
  });

  it('drops hours after the collection (forecast)', () => {
    const leituras = extrairLeituras(payload, coletadoEm);

    assert.ok(leituras.every((l) => l.lidaEm <= coletadoEm));
  });

  it('drops null values', () => {
    const leituras = extrairLeituras(payload, coletadoEm);

    // 2 horas passadas x 3 variáveis, menos a temperatura nula
    assert.equal(leituras.length, 5);
  });

  it('reads an old single-point payload as Recife', () => {
    const leituras = extrairLeituras(payload, coletadoEm);

    assert.ok(
      leituras.every((l) => l.estacao === 'recife' && l.territorio === 'Recife'),
    );
  });

  it('reads one list item per district point, in order (DEC-048)', () => {
    const lista = PONTOS.map(() => payload);

    const leituras = extrairLeituras(lista, coletadoEm);

    assert.equal(PONTOS.length, 8);
    assert.equal(leituras.length, 5 * PONTOS.length);
    const ds8 = leituras.filter((l) => l.estacao === 'ds8');
    assert.equal(ds8.length, 5);
    assert.ok(ds8.every((l) => l.territorio === 'DS VIII'));
  });

  it('rejects a list with a different number of points, like the old 6 RPAs', () => {
    assert.throws(
      () => extrairLeituras(Array.from({ length: 6 }, () => payload), coletadoEm),
      /6 pontos, esperados 8/,
    );
  });

  it('rejects a payload without hourly data', () => {
    assert.throws(
      () => extrairLeituras({ erro: 'x' }, coletadoEm),
      /sem hourly/,
    );
  });
});
