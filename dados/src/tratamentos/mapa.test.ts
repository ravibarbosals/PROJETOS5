import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { lerCsv } from '../coletores/mapa.js';
import {
  montarAreasDeRisco,
  montarLimites,
  montarPopulacao,
} from './mapa.js';

describe('lerCsv', () => {
  it('reads the Prefeitura CSV: ";" separator, quotes and header', () => {
    const texto =
      '"regional";"bairro";"descricao"\r\n' +
      '"Sul";"Ibura";"Área de Risco Nível 3"\r\n' +
      '"Sul";"Jordão";"Ponto; com ""aspas"""\r\n';

    assert.deepEqual(lerCsv(texto), [
      { regional: 'Sul', bairro: 'Ibura', descricao: 'Área de Risco Nível 3' },
      { regional: 'Sul', bairro: 'Jordão', descricao: 'Ponto; com "aspas"' },
    ]);
  });
});

describe('montarAreasDeRisco', () => {
  const linha = {
    regional: 'Sul',
    endereco: 'Rua Doutor Cézar Montezuma 46',
    bairro: 'Jordão',
    localidade: 'Lagoa Encantada',
    descricao: 'Área de Risco Nível 3',
    latitude: ' -8.128689',
    longitude: '-34.950349',
  };

  it('keeps the level, the normalized bairro and the coordinates', () => {
    assert.deepEqual(montarAreasDeRisco([{ linhas: [linha] }]), [
      {
        regional: 'Sul',
        bairro: 'JORDAO',
        localidade: 'Lagoa Encantada',
        endereco: 'Rua Doutor Cézar Montezuma 46',
        descricao: 'Área de Risco Nível 3',
        nivel: 3,
        latitude: -8.128689,
        longitude: -34.950349,
      },
    ]);
  });

  it('leaves points without a level, like tarp points, with nivel null', () => {
    const [area] = montarAreasDeRisco([
      { linhas: [{ ...linha, descricao: 'Ponto de Colocação de Lona' }] },
    ]);

    assert.equal(area.nivel, null);
  });

  it('skips rows without valid coordinates', () => {
    const areas = montarAreasDeRisco([
      { linhas: [{ ...linha, latitude: '' }, { ...linha, longitude: 'x' }] },
    ]);

    assert.equal(areas.length, 0);
  });
});

describe('montarPopulacao', () => {
  const serie = (nome: string, valor: string) => ({
    localidade: { nome: `${nome} - Recife - PE` },
    serie: { '2022': valor },
  });

  it('reads one bairro per series, with the name as in gold.bairro_territorio', () => {
    const payload = {
      versao: '2022',
      resposta: [
        {
          resultados: [
            {
              series: [
                serie('Santo Amaro', '27103'),
                serie('Sítio dos Pintos - São Brás', '5000'),
              ],
            },
          ],
        },
      ],
    };

    assert.deepEqual(montarPopulacao(payload), [
      { bairro: 'SANTO AMARO', populacao: 27103 },
      { bairro: 'SITIO DOS PINTOS', populacao: 5000 },
    ]);
  });

  it('rejects a payload without series', () => {
    assert.throws(() => montarPopulacao({ resposta: [] }), /sem séries/);
  });
});

describe('montarLimites', () => {
  // Quadrado com um vértice quase na linha (some na simplificação) e um buraco
  const contorno = [
    [-34.95, -8.05],
    [-34.9, -8.05],
    [-34.9, -8.0],
    [-34.92500001, -8.000001],
    [-34.95, -8.0],
    [-34.95, -8.05],
  ];
  const buraco = [
    [-34.93, -8.03],
    [-34.92, -8.03],
    [-34.92, -8.02],
    [-34.93, -8.02],
    [-34.93, -8.03],
  ];
  const feature = (numero: unknown, coordinates: unknown = [contorno, buraco]) => ({
    properties: { cdistscodi: numero },
    geometry: { type: 'Polygon', coordinates },
  });
  const payload = (...features: unknown[]) => ({ geojson: { features } });

  it('turns each district polygon into a simplified MultiPolygon, keeping holes', () => {
    const [limite] = montarLimites(payload(feature(7)));

    assert.equal(limite.numero, 7);
    assert.equal(limite.limite.type, 'MultiPolygon');
    assert.deepEqual(limite.limite.coordinates[0][0], [
      [-34.95, -8.05],
      [-34.9, -8.05],
      [-34.9, -8.0],
      [-34.95, -8.0],
      [-34.95, -8.05],
    ]);
    assert.equal(limite.limite.coordinates[0][1].length, 5);
  });

  it('refuses a district number outside 1 to 8', () => {
    assert.throws(() => montarLimites(payload(feature(9))), /DS de 1 a 8/);
  });

  it('refuses the same district twice', () => {
    assert.throws(() => montarLimites(payload(feature(3), feature(3))), /DS repetido/);
  });

  it('refuses coordinates that are not longitude/latitude, like UTM', () => {
    const utm = [
      [
        [290000, 9110000],
        [291000, 9110000],
        [291000, 9111000],
        [290000, 9110000],
      ],
    ];
    assert.throws(() => montarLimites(payload(feature(1, utm))), /longitude\/latitude/);
  });
});
