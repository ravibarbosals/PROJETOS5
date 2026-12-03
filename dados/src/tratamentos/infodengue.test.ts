import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { extrairSemanasInfoDengue } from './infodengue.js';

// Linha como a API devolve (2026-SE46 da dengue no Recife), sem os campos que
// o gold não usa
const linha = (extra: Record<string, unknown> = {}) => ({
  data_iniSE: 1794700800000,
  SE: 202646,
  casos_est: 160.0,
  casos_est_min: 75,
  casos_est_max: 327,
  casos: 19,
  nivel: 2,
  Rt: 0.9250614,
  receptivo: 1,
  transmissao: 0,
  municipio_nome: 'Recife',
  ...extra,
});

const payload = (linhas: unknown[], agravo = 'dengue') => ({
  agravo,
  anoInicio: 2026,
  anoFim: 2026,
  resposta: linhas,
});

describe('extrairSemanasInfoDengue', () => {
  it('turns each API row into a week of the gold', () => {
    assert.deepEqual(extrairSemanasInfoDengue(payload([linha()])), [
      {
        fonte: 'infodengue',
        indicador: 'dengue',
        periodo: '2026-SE46',
        inicioSemana: '2026-11-15',
        casos: 19,
        casosEstimados: 160,
        casosEstimadosMin: 75,
        casosEstimadosMax: 327,
        nivel: 2,
        rt: 0.9250614,
        receptivo: 1,
        transmissao: 0,
      },
    ]);
  });

  it('pads the week number', () => {
    const [s] = extrairSemanasInfoDengue(payload([linha({ SE: 202101 })], 'chikungunya'));
    assert.equal(s.periodo, '2021-SE01');
    assert.equal(s.indicador, 'chikungunya');
  });

  it('keeps a missing Rt as null', () => {
    const [s] = extrairSemanasInfoDengue(payload([linha({ Rt: null })]));
    assert.equal(s.rt, null);
  });

  it('returns nothing for an empty list', () => {
    assert.deepEqual(extrairSemanasInfoDengue(payload([])), []);
  });

  it('fails the whole collection on a value out of range', () => {
    assert.throws(() => extrairSemanasInfoDengue(payload([linha({ nivel: 5 })])), /nivel/);
    assert.throws(() => extrairSemanasInfoDengue(payload([linha({ casos: -1 })])), /casos/);
    assert.throws(() => extrairSemanasInfoDengue(payload([linha({ casos: 1.5 })])), /casos/);
    assert.throws(() => extrairSemanasInfoDengue(payload([linha({ SE: 202660 })])), /SE/);
  });

  it('fails without the disease or the list', () => {
    assert.throws(() => extrairSemanasInfoDengue(payload([linha()], 'zika')), /agravo/);
    assert.throws(() => extrairSemanasInfoDengue({ agravo: 'dengue' }), /lista/);
    assert.throws(() => extrairSemanasInfoDengue(null), /payload/);
  });
});
