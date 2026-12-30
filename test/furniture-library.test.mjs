import assert from 'node:assert/strict';
import test from 'node:test';
import { createFurnitureLibrary, furnitureRoom, libraryText } from '../test-build/furniture-library.js';

test('library typography keeps prepositions, short conjunctions and counts with the following word', () => {
  assert.equal(libraryText('Варочная панель, 4 конфорки'), 'Варочная панель, 4\u00a0конфорки');
  assert.equal(libraryText('Пенал с духовкой и СВЧ'), 'Пенал с\u00a0духовкой и\u00a0СВЧ');
  assert.equal(libraryText('Люстра на 10 рожков, два яруса'), 'Люстра на\u00a010\u00a0рожков, два\u00a0яруса');
  assert.equal(libraryText('Остров на два места'), 'Остров на\u00a0два\u00a0места');
  assert.equal(libraryText('Для кухни (на 2–4 места)'), 'Для\u00a0кухни (на\u00a02–4\u00a0места)');
});

test('dimensions may wrap at separators, but keep the last value with its unit', () => {
  assert.equal(libraryText('60 × 60 × 5,5 см'), '60 × 60 × 5,5\u00a0см');
  assert.equal(libraryText('1.5 × 2.25 ft'), '1.5 × 2.25\u00a0ft');
  for (const label of ['3D-принтер', 'Телевизор 55″', 'Ель белая', 'ТВ-тумба', 'Панель, 4\u00a0конфорки']) {
    assert.equal(libraryText(label), label);
  }
});

const sample = [
  ['armchair', 'Кресло мягкое', 'armchair', 'Кресла'],
  ['armchair_office', 'Кресло офисное', 'armchair', 'Кресла'],
  ['yard_hanging', 'Подвесное кресло', 'yard_furniture', 'Садовая мебель'],
  ['kitchen_wall', 'Кухонный навесной модуль', 'kitchen_cabinet', 'Кухонные шкафы'],
  ['kitchen_floor', 'Кухонный напольный модуль', 'kitchen_cabinet', 'Кухонные шкафы'],
  ['fridge', 'Холодильник', 'fridge', 'Холодильники'],
  ['new_id', 'Фонтан', 'new_category', 'Фонтаны'],
].map(([id, name, category, categoryName]) => ({
  id, name, category, categoryName, room: furnitureRoom(id, category), size: '',
}));
const library = createFurnitureLibrary(sample, 'ru');
const ids = result => result.sections.flatMap(section => section.items.map(i => i.id));

test('room groups cover each visible item exactly once, including new categories', () => {
  const result = library.filter('', null, null);
  assert.deepEqual(result.sections.map(s => s.id), ['kitchen','living','office','garden','other']);
  assert.deepEqual(ids(result).sort(), sample.map(i => i.id).sort());
  assert.equal(result.roomCounts.get('kitchen'), 3);
  assert.equal(result.categoryCounts.get('armchair'), 2);
  assert.equal(result.total, sample.length);
});

test('filtering by room limits the categories and preserves kitchen module order', () => {
  const kitchen = library.filter('', 'kitchen', null);
  assert.deepEqual(ids(kitchen), ['kitchen_floor','kitchen_wall','fridge']);
  assert.deepEqual(kitchen.categories.map(([id]) => id), ['kitchen_cabinet', 'fridge']);
  const result = library.filter('', 'kitchen', 'kitchen_cabinet');
  assert.equal(result.total, 2);
  assert.equal(result.roomTotal, 3);
  assert.equal(result.all, sample.length);
  assert.equal(result.sections[0].id, 'kitchen_cabinet');
});

test('fuzzy search and counters work across rooms, including a room without matches', () => {
  const full = library.filter('кресло', null, null);
  assert.deepEqual(full.sections.map(s => s.id), ['armchair','yard_furniture']);
  const result = library.filter('кресол', 'office', 'armchair');
  assert.ok(result.approximate);
  assert.deepEqual(ids(result), ['armchair_office']);
  assert.equal(result.roomCounts.get('garden'), 1);
  assert.equal(result.categoryCounts.get('armchair'), 1);
  const none = library.filter('кресло', 'kitchen', null);
  assert.equal(none.total, 0);
  assert.equal(none.all, 3);
  assert.equal(library.filter('фывапролд', null, null).all, 0);
});
