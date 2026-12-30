import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { catalogFootprints } from '../test-build/furniture-catalog-footprints.js';
import { catalogOutlines, catalogSections } from '../test-build/furniture-catalog-outlines.js';
import { furniturePaletteGraphic } from '../test-build/furniture-palette-art.js';

const metadata = JSON.parse(readFileSync(new URL('../tools/furniture-catalog/item-metadata.json', import.meta.url)));
const PATH = /^[MLHVCSQTAZmlhvcsqtaz0-9 .,-]+$/;

test('#2108 a catalog outline and its selection contour come in pairs', () => {
  // A model in the picker without a contour would be selected by its whole rectangle.
  // The two wall tracks (#1778) reuse the published track and predate this rule.
  const drawn = Object.keys(catalogOutlines).filter(id => !id.startsWith('light_track_wall'));
  assert.deepEqual(drawn.filter(id => !catalogFootprints[id]), []);
  assert.deepEqual(Object.keys(catalogFootprints).filter(id => !catalogOutlines[id]), []);
});

test('#2108 outlines and contours are plain path data', () => {
  for (const [id, d] of [...Object.entries(catalogOutlines), ...Object.entries(catalogFootprints)]) {
    assert.match(d, PATH, id);
    assert.match(d, /^M/, id);
  }
  // Contours are percentages of the model's own rectangle.
  for (const [id, d] of Object.entries(catalogFootprints))
    assert.ok(d.match(/\d+(?:\.\d+)?/g).every(value => Number(value) <= 100), id);
});

test('#2108 the picker draws each designer model with its own icon', () => {
  const added = ['yard_sofa', 'garden_spruce', 'light_festoon', 'drive_car', 'printer_filament'];
  for (const id of added) assert.equal(furniturePaletteGraphic(id).d, catalogOutlines[id], id);
  const icons = Object.values(catalogOutlines);
  assert.equal(new Set(icons).size, icons.length, 'no two models share an icon');
});

test('#2108 new menu sections are named in both languages', () => {
  for (const id of ['yard_furniture', 'yard_buildings', 'yard_plants', 'vehicles', 'storage', 'countertop', 'pets', 'bath_extras']) {
    const { ru, en, d } = catalogSections[id];
    assert.match(ru, /[а-я]/i, id);
    assert.match(en, /^[\x20-\x7e]+$/, id);
    assert.match(d, PATH, id);
  }
});

test('#2108 every described lamp except the firs has an icon in the picker', () => {
  const lamps = Object.keys(metadata).filter(id => metadata[id].light && !id.startsWith('holiday_'));
  assert.deepEqual(lamps.filter(id => !catalogOutlines[id]), []);
});
