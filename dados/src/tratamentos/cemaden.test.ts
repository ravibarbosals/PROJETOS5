import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { extrairLeiturasCemaden, type LimiteDoTerritorio } from './cemaden.js';

// Dois quadrados lado a lado no lugar dos distritos
const limites: LimiteDoTerritorio[] = [
  {
    territorio: 'DS I',
    coordenadas: [[[[-35, -8.1], [-34.9, -8.1], [-34.9, -8], [-35, -8], [-35, -8.1]]]],
  },
  {
    territorio: 'DS II',
    coordenadas: [[[[-34.9, -8.1], [-34.8, -8.1], [-34.8, -8], [-34.9, -8], [-34.9, -8.1]]]],
  },
];

const leitura = (extra: Record<string, unknown>) => ({
  cidade: 'RECIFE',
  codestacao: '261160620A',
  datahora: '2026-11-24 15:40:00',
  id_sensor: 10,
  latitude: -8.05,
  longitude: -34.95,
  nome: 'Porto',
  offset: null,
  qualificacao: '0000',
  uf: 'PE',
  valor: 1.2,
  ...extra,
});

describe('extrairLeiturasCemaden', () => {
  it('turns each rain gauge reading into a precipitation reading in UTC', () => {
    const [l] = extrairLeiturasCemaden([leitura({})], limites);

    assert.deepEqual(l, {
      fonte: 'cemaden',
      estacao: '261160620A',
      territorio: 'DS I',
      variavel: 'precipitacao_mm',
      valor: 1.2,
      lidaEm: new Date('2026-11-24T15:40:00Z'),
    });
  });

  it('puts each station in the district whose boundary contains it', () => {
    const leituras = extrairLeiturasCemaden(
      [leitura({ codestacao: 'A', longitude: -34.95 }), leitura({ codestacao: 'B', longitude: -34.85 })],
      limites,
    );

    assert.deepEqual(
      leituras.map((l) => [l.estacao, l.territorio]),
      [['A', 'DS I'], ['B', 'DS II']],
    );
  });

  it('leaves a station outside every district in Recife', () => {
    const [l] = extrairLeiturasCemaden([leitura({ longitude: -34.5 })], limites);

    assert.equal(l.territorio, 'Recife');
  });

  it('drops other sensors and malformed rows', () => {
    const leituras = extrairLeiturasCemaden(
      [leitura({ id_sensor: 240 }), leitura({ valor: null }), leitura({ datahora: 'x' }), 'x', leitura({})],
      limites,
    );

    assert.equal(leituras.length, 1);
  });

  it('rejects an error payload', () => {
    assert.throws(() => extrairLeiturasCemaden({ erro: 'x' }, limites), /não é uma lista/);
  });

  it('waits for the district boundaries before assigning stations', () => {
    assert.throws(() => extrairLeiturasCemaden([leitura({})], []), /limites dos distritos/);
  });
});
