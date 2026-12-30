import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { catalogFootprints } from '../test-build/furniture-catalog-footprints.js';
import { catalogOutlines, catalogSections } from '../test-build/furniture-catalog-outlines.js';
import { furniturePaletteGraphic } from '../test-build/furniture-palette-art.js';

const metadata = JSON.parse(readFileSync(new URL('../tools/furniture-catalog/item-metadata.json', import.meta.url)));
const PATH = /^[MLHVCSQTAZmlhvcsqtaz0-9 .,-]+$/;

// The 96 models of the designer pack, in its own order.
const added = `
  yard_sofa yard_lounge yard_low yard_dining yard_chair yard_picnic yard_bench yard_chaise yard_parasol
  yard_swing yard_hanging yard_hammock yard_grill yard_brazier yard_firepit yard_pergola yard_shed
  yard_greenhouse yard_pool yard_spa yard_trampoline yard_play drive_car yard_mower garden_maple garden_apple
  garden_birch garden_spruce garden_pine garden_thuja garden_boxwood garden_hydrangea garden_hedge
  garden_flowers garden_raised_bed garden_planter light_arms_3 light_arms_5 light_arms_10 light_halo
  light_halo_trio light_rays light_arms_6 light_trio_bar light_square light_can light_ceiling_fan
  light_sconce_linen light_up_down light_gallery light_tripod light_corner_led light_ceramic light_porch
  light_bollard light_post light_flood light_festoon home_dresser home_cubes home_desk_drawers home_bunk
  home_crib home_vanity home_mirror home_recliner home_coat_tree home_highchair kitchen_micro kitchen_espresso
  laundry_stack fan_standing air_purifier boiler_gas bath_warmer bath_oval gym_treadmill pet_tower fridge_quad
  kettle_smart air_fryer slow_cooker vapor_humidifier ac_mobile heater_convector dehumidifier bin_sensor
  curtain_motor pet_feeder pet_litter printer_office ev_wall gym_cycle electrical_panel router_wifi
  printer_filament
`.trim().split(/\s+/);

test('#2108 each new model has its icon and its selection contour', () => {
  assert.equal(new Set(added).size, 96);
  // Without a contour a model is selected by its whole rectangle, empty corners included.
  assert.deepEqual(added.filter(id => !catalogOutlines[id]), []);
  assert.deepEqual(added.filter(id => !catalogFootprints[id]), []);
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
  for (const id of added) assert.equal(furniturePaletteGraphic(id).d, catalogOutlines[id], id);
  assert.equal(new Set(added.map(id => catalogOutlines[id])).size, added.length, 'no two new models share an icon');
});

test('#2108 new menu sections are named in both languages', () => {
  for (const id of ['yard_furniture', 'yard_buildings', 'yard_plants', 'vehicles', 'storage', 'countertop', 'pets', 'bath_extras']) {
    const { ru, en, d } = catalogSections[id];
    assert.match(ru, /[а-я]/i, id);
    assert.match(en, /^[\x20-\x7e]+$/, id);
    assert.match(d, PATH, id);
  }
});

test('#2108 every described lamp except the firs and the wall tracks has an icon in the picker', () => {
  const lamps = Object.keys(metadata).filter(id => metadata[id].light && !id.startsWith('holiday_') && !id.startsWith('light_track_wall'));
  assert.deepEqual(lamps.filter(id => !catalogOutlines[id]), []);
});
