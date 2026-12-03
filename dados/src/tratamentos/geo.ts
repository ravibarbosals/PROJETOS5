// Geometria dos limites dos distritos (DEC-038, DEC-048): simplificação e
// ponto dentro do polígono, em [longitude, latitude].

export type Ponto = [number, number];

function distanciaAoSegmento(p: Ponto, a: Ponto, b: Ponto): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const tamanho2 = dx * dx + dy * dy;
  const t =
    tamanho2 === 0
      ? 0
      : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / tamanho2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

// Douglas-Peucker: tira os vértices que desviam menos que a tolerância (na
// unidade das coordenadas). Mantém o primeiro e o último.
export function simplificar(linha: Ponto[], tolerancia: number): Ponto[] {
  if (linha.length <= 2) return linha;
  let maior = 0;
  let indice = 0;
  for (let i = 1; i < linha.length - 1; i++) {
    const d = distanciaAoSegmento(linha[i], linha[0], linha[linha.length - 1]);
    if (d > maior) {
      maior = d;
      indice = i;
    }
  }
  if (maior <= tolerancia) return [linha[0], linha[linha.length - 1]];
  const antes = simplificar(linha.slice(0, indice + 1), tolerancia);
  return [...antes.slice(0, -1), ...simplificar(linha.slice(indice), tolerancia)];
}

// Ray casting: o ponto está dentro do anel? Anel em [longitude, latitude].
function dentroDoAnel([x, y]: Ponto, anel: Ponto[]): boolean {
  let dentro = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i];
    const [xj, yj] = anel[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      dentro = !dentro;
    }
  }
  return dentro;
}

// MultiPolygon do GeoJSON: dentro do contorno de algum polígono e fora dos
// buracos dele.
export function dentroDoMultiPoligono(ponto: Ponto, poligonos: Ponto[][][]): boolean {
  return poligonos.some(
    ([contorno, ...buracos]) =>
      dentroDoAnel(ponto, contorno) && !buracos.some((b) => dentroDoAnel(ponto, b)),
  );
}
