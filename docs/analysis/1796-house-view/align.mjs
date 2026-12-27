// Численная проверка совмещения этажей: node align.mjs
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { LEVELS, STAIR, OPENING } from './house.mjs';
import { cmToStored, levelMatrix, storedToCm, toHouse, toLevel } from './levels.mjs';

const UNITS = 1000 / 240, mm = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * 10;
const upper = LEVELS.find(level => level.id === 'upper'), rows = [];

// Контрольная пара #1841: проём второго этажа совпадает с лестницей первого.
const pair = Math.max(...OPENING.map((p, i) => mm(toHouse(upper, p), STAIR[i])));
assert.equal(pair, 0); assert.deepEqual(toLevel(upper, STAIR[0]), OPENING[0]);

// Пристройка только к первому этажу не участвует в преобразовании: центр габаритов не используется.
// Сравнение с ошибочным совмещением по центру габаритов.
const centre = rooms => [(Math.min(...rooms.map(r => r[0])) + Math.max(...rooms.map(r => r[2]))) / 2, (Math.min(...rooms.map(r => r[1])) + Math.max(...rooms.map(r => r[3]))) / 2];
const main = [[0, 0, 1000, 800]], garage = [[1000, 100, 1600, 700]];
const byCentre = mm(centre(main), centre([...main, ...garage])) / 10;

// Туда и обратно через хранение, матрицу сцены double и числа float32 видеокарты.
for (const theta of [0, 90, 37]) for (const far of [0, 1e4, 1.2e6]) for (const cell of [1, 2.54, 5, 7.625]) {
  const level = { theta, T: [400 + far, 100 - far], H: 310 }; let math = 0, absolute = 0, local = 0;
  for (const p of [...OPENING, [-812.7, 655.3], [1234.56, 1.27]]) {
    const cm = storedToCm(cmToStored(p, cell), cell), P = toHouse(level, cm);
    math = Math.max(math, mm(toLevel(level, P), p));
    // Общая сцена: вершины этажа заранее переведены в координаты дома и сохранены во float32.
    absolute = Math.max(absolute, mm(P.map(v => Math.fround(v * UNITS) / UNITS), P));
    // Камера в координатах этажа: во float32 уходит только локальная вершина.
    local = Math.max(local, mm(cm.map(v => Math.fround(v * UNITS) / UNITS), cm));
    const m = levelMatrix(level, UNITS), x = cm[0] * UNITS, z = cm[1] * UNITS;
    math = Math.max(math, mm([(m[0] * x + m[8] * z + m[12]) / UNITS, (m[2] * x + m[10] * z + m[14]) / UNITS], P));
  }
  rows.push({ theta, farM: far / 100, cell, mathMm: math, sharedSceneFloat32Mm: absolute, levelCameraFloat32Mm: local });
}
const worst = key => Math.max(...rows.map(row => row[key])), at = (far, key) => Math.max(...rows.filter(r => r.farM === far).map(r => r[key]));
assert.ok(at(0, 'mathMm') < .01 && at(100, 'mathMm') < .01);
const result = { controlPairMm: pair, wrongCentreShiftCm: byCentre, mathWorstMm: worst('mathMm'),
  sharedSceneFloat32Mm: { near: at(0, 'sharedSceneFloat32Mm'), at100m: at(100, 'sharedSceneFloat32Mm'), at12km: at(12000, 'sharedSceneFloat32Mm') },
  levelCameraFloat32Mm: { near: at(0, 'levelCameraFloat32Mm'), at100m: at(100, 'levelCameraFloat32Mm'), at12km: at(12000, 'levelCameraFloat32Mm') } };
console.log(JSON.stringify(result, null, 1));
writeFileSync(new URL('./results-align.json', import.meta.url), JSON.stringify(result, null, 1) + '\n');
