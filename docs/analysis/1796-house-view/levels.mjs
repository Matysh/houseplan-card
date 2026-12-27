// Перевод координат этажа в координаты дома и обратно. Правила из #1841:
// P = R(θ)·p_cm + T, высота = H + h. X вправо, Y вниз, θ по часовой стрелке.
export const PLAN_CM = 240;

/** Нормированная точка старого плана в сантиметры этажа. */
export const storedToCm = ([x, y], cellCm) => [x * PLAN_CM * cellCm, y * PLAN_CM * cellCm];
export const cmToStored = ([x, y], cellCm) => [x / PLAN_CM / cellCm, y / PLAN_CM / cellCm];

const turn = deg => {
  // Прямые углы без погрешности синуса.
  const quarter = ((deg % 360) + 360) % 360;
  if (quarter % 90 === 0) return [[1, 0], [0, 1], [-1, 0], [0, -1]][quarter / 90];
  const a = deg * Math.PI / 180;
  return [Math.cos(a), Math.sin(a)];
};

export function toHouse({ theta, T }, [x, y]) {
  const [c, s] = turn(theta);
  return [c * x - s * y + T[0], s * x + c * y + T[1]];
}

export function toLevel({ theta, T }, [X, Y]) {
  const [c, s] = turn(theta), x = X - T[0], y = Y - T[1];
  return [c * x + s * y, -s * x + c * y];
}

/** Матрица этажа для Three.js, по столбцам. units: единиц сцены в сантиметре.
 * lift: временное разнесение, в данные дома не входит. */
export function levelMatrix({ theta, T, H }, units, lift = 0) {
  const [c, s] = turn(theta);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, T[0] * units, (H + lift) * units, T[1] * units, 1];
}
