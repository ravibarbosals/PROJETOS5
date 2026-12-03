import {
  AGRAVOS_INFODENGUE,
  FONTE_INFODENGUE,
  type AgravoInfoDengue,
} from '../coletores/infodengue.js';

export interface SemanaInfoDengue {
  fonte: string;
  indicador: AgravoInfoDengue;
  // Semana epidemiológica no formato do gold: 2026-SE46
  periodo: string;
  // Domingo que abre a semana, AAAA-MM-DD
  inicioSemana: string;
  casos: number;
  casosEstimados: number;
  casosEstimadosMin: number;
  casosEstimadosMax: number;
  nivel: number;
  rt: number | null;
  receptivo: number;
  transmissao: number;
}

function isObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function isAgravo(valor: unknown): valor is AgravoInfoDengue {
  return (AGRAVOS_INFODENGUE as readonly unknown[]).includes(valor);
}

function numero(
  linha: Record<string, unknown>,
  campo: string,
  min: number,
  max = Infinity,
): number {
  const valor = linha[campo];
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < min || valor > max) {
    throw new Error(`InfoDengue: ${campo} inválido (${String(valor)}) na SE ${String(linha.SE)}`);
  }
  return valor;
}

function inteiro(
  linha: Record<string, unknown>,
  campo: string,
  min: number,
  max = Infinity,
): number {
  const valor = numero(linha, campo, min, max);
  if (!Number.isInteger(valor)) {
    throw new Error(`InfoDengue: ${campo} não é inteiro (${valor}) na SE ${String(linha.SE)}`);
  }
  return valor;
}

// SE da API (AAAASS, ex.: 202646) no formato do gold (2026-SE46)
function periodoDaSemana(se: number): string {
  const ano = Math.floor(se / 100);
  const semana = se % 100;
  if (ano < 2000 || semana < 1 || semana > 53) {
    throw new Error(`InfoDengue: SE inválida (${se})`);
  }
  return `${ano}-SE${String(semana).padStart(2, '0')}`;
}

// Uma linha por semana epidemiológica. A API manda a data de início em
// milissegundos (meia-noite UTC do domingo). Qualquer campo fora do esperado
// falha a coleta inteira, que fica pendente no bronze para ser revista: a
// semana não some do gold em silêncio.
export function extrairSemanasInfoDengue(payload: unknown): SemanaInfoDengue[] {
  if (!isObjeto(payload) || !isAgravo(payload.agravo) || !Array.isArray(payload.resposta)) {
    throw new Error('InfoDengue: payload sem agravo ou sem a lista de semanas');
  }
  const indicador = payload.agravo;

  return payload.resposta.map((linha: unknown) => {
    if (!isObjeto(linha)) throw new Error('InfoDengue: linha que não é objeto');
    const rt = linha.Rt === null || linha.Rt === undefined ? null : numero(linha, 'Rt', 0);
    return {
      fonte: FONTE_INFODENGUE,
      indicador,
      periodo: periodoDaSemana(inteiro(linha, 'SE', 0)),
      inicioSemana: new Date(inteiro(linha, 'data_iniSE', 0)).toISOString().slice(0, 10),
      casos: inteiro(linha, 'casos', 0),
      casosEstimados: numero(linha, 'casos_est', 0),
      casosEstimadosMin: inteiro(linha, 'casos_est_min', 0),
      casosEstimadosMax: inteiro(linha, 'casos_est_max', 0),
      nivel: inteiro(linha, 'nivel', 1, 4),
      rt,
      receptivo: inteiro(linha, 'receptivo', 0, 3),
      transmissao: inteiro(linha, 'transmissao', 0, 3),
    };
  });
}
