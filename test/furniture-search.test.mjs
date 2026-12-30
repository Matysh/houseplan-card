import assert from 'node:assert/strict';
import test from 'node:test';
import { createFurnitureSearch } from '../test-build/furniture-search.js';

const sample = [
  ['sofa', 'Диван двухместный', 'sofa', 'Диваны', 'Two-seat sofa'],
  ['corner', 'Угловой диван, правый', 'sofa', 'Диваны'],
  ['yard_sofa', 'Садовый диван трёхместный', 'yard_furniture', 'Садовая мебель'],
  ['chair', 'Стул', 'chair', 'Стулья'],
  ['table', 'Обеденный стол', 'dining_table', 'Обеденные столы'],
  ['round', 'Стол, круглый', 'dining_table', 'Обеденные столы'],
  ['router_wifi', 'Роутер Wi-Fi', 'smart_home', 'Умный дом'],
  ['washer', 'Стиральная машина', 'washer', 'Стиральные машины'],
  ['holiday_white_fir', 'Ель белая', 'holiday', 'Праздники'],
  ['garden_spruce', 'Ель', 'yard_plants', 'Растения'],
  ['light_arms_10', 'Люстра на 10 рожков', 'lighting', 'Светильники'],
  ['light_arms_3', 'Люстра на 3 рожка', 'lighting', 'Светильники'],
  ['printer_filament', '3D-принтер', 'computer', 'Компьютеры'],
].map(([id, name, category, categoryName, ...otherNames]) =>
  ({id, name, category, categoryName, otherNames}));
const find = createFurnitureSearch(sample);

test('palette search ranks the exact name first, handles inflection and unordered tokens', () => {
  for (const {id, name} of sample) assert.equal(find(name).ids[0], id, name);
  assert.deepEqual(find(' обеденные   столы ').ids.sort(), ['round', 'table']);
  assert.deepEqual(find('диВан УГЛ').ids, ['corner']);
  assert.deepEqual(find('умный дом').ids, ['router_wifi']);
  assert.deepEqual(find('Two seat').ids, ['sofa']);
  assert.deepEqual(find('3д принтер').ids, ['printer_filament']);
});
test('nicknames, synonyms and spelling variations find the displayed item once', () => {
  assert.deepEqual(find('софа').ids, ['sofa', 'corner', 'yard_sofa']);
  assert.deepEqual(find('стиралка').ids, ['washer']);
  assert.deepEqual(find('елочка белая').ids, ['holiday_white_fir']);
  assert.deepEqual(find('ЁЛКА').ids.sort(), ['garden_spruce','holiday_white_fir']);
  for (const q of ['маршрутизатор','вай фай','wi-fi','wifi']) assert.deepEqual(find(q).ids, ['router_wifi']);
});
test('typos and layout errors are fallbacks, not noise in ordinary results', () => {
  for (const q of ['роутр','роуетр','роутерр','роутир','hjenth']) {
    assert.deepEqual(find(q), {ids:['router_wifi'], approximate:true},q);
  }
  assert.deepEqual(find('lbdfy').ids, ['sofa', 'corner', 'yard_sofa']);
  assert.deepEqual(find('стул'), {ids:['chair'],approximate:false});
  assert.deepEqual(find('стол').ids.sort(), ['round','table']);
  assert.deepEqual(find('люстра 3').ids,['light_arms_3']);
  for (const q of ['люстра 5','роутер стол', '   ', '---', 'ыфгачукен']) assert.deepEqual(find(q).ids, [],q);
});
test('the visible list defines scope, not the alias table', () => {
  assert.deepEqual(createFurnitureSearch(sample.slice(0,2))('стиралка').ids, []);
  assert.deepEqual(createFurnitureSearch([])('стол').ids, []);
});

test('chairs are ranked by name and category, including compounds and typos', () => {
  const chairs = createFurnitureSearch([
    ['armchair','Кресло мягкое'], ['armchair_office','Кресло офисное'],
    ['home_recliner','Кресло-реклайнер'], ['salon_club','Кресло «Кокон»'],
    ['yard_hanging','Подвесное кресло на стойке'], ['yard_lounge','Садовое лаунж-кресло'],
  ].map(([id,name]) => ({id, name,
    category: id.startsWith('yard_') ? 'yard_furniture' : 'armchair',
    categoryName: id.startsWith('yard_') ? 'Садовая мебель' : 'Кресла',
  })));
  const ids = ['armchair','armchair_office','home_recliner','salon_club','yard_lounge','yard_hanging'];
  assert.deepEqual(chairs('кресло'), {ids,approximate:false});
  assert.deepEqual(chairs('кресол').ids.sort(), [...ids].sort());
  assert.deepEqual(chairs('кресло на стойке').ids, ['yard_hanging']);
  assert.deepEqual(chairs('кресло офис').ids, ['armchair_office']);
  assert.deepEqual(chairs('реклайнер').ids, ['home_recliner']);
});

test('common short prefixes avoid unrelated household and garden objects', () => {
  const catalog = createFurnitureSearch([
    ['drive_car','Автомобиль'], ['pet_feeder','Автокормушка для животных'],
    ['desk','Рабочий стол'], ['light_post','Светильник-столбик'],
  ].map(([id,name]) => ({id,name,category:'test',categoryName:''})));
  assert.deepEqual(catalog('авто').ids,['drive_car']);
  assert.deepEqual(catalog('стол').ids,['desk']);
});

test('Turkish I variants match furniture names and categories without a typo fallback', () => {
  const catalog = createFurnitureSearch([
    {id: 'oven', name: 'Fırın', category: 'oven', categoryName: 'Ankastre fırınlar'},
    {id: 'cooktop', name: 'İki gözlü ocak', category: 'cooktop', categoryName: 'Ocaklar'},
  ]);

  for (const query of ['FIRIN', 'FİRİN', 'firin', 'fırın', 'FIRINLAR']) {
    assert.deepEqual(catalog(query), {ids: ['oven'], approximate: false}, query);
  }
  for (const query of ['iki', 'İKİ', 'IKI', 'ıkı', 'I\u0307ki gözlü']) {
    assert.deepEqual(catalog(query), {ids: ['cooktop'], approximate: false}, query);
  }
});
