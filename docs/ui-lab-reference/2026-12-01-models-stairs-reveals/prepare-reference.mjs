import { readFileSync, writeFileSync, mkdirSync, cpSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const out = resolve(root, 'artifacts/ui-lab-1644');
const fixture = JSON.parse(readFileSync(resolve(root, 'demo/ui-lab/default-plan/fixture.json'), 'utf8'));
const models = JSON.parse(readFileSync(resolve(here, 'models.json'), 'utf8'));
mkdirSync(out, { recursive: true });
cpSync(resolve(root, 'demo/ui-lab/default-plan/assets'), resolve(out, 'assets'), { recursive: true });
cpSync(resolve(here, 'assets'), resolve(out, 'assets'), { recursive: true });
const ground = fixture.config.spaces.find(space => space.id === 'lab_ground') ?? fixture.config.spaces[0];
const ids = new Set(models.placements.map(shape => shape.id));
ground.decor = [...(ground.decor ?? []).filter(shape => !ids.has(shape.id)), ...models.placements];
ground.settings = { ...ground.settings, transparent_walls_3d: true,
  wall_fill: { c: '#303030', a: .63 }, opening_accent_3d: { c: '#6f4112', a: .6 } };
fixture.assets = [...(fixture.assets ?? []).filter(row => !models.assets.some(asset => asset.asset_id === row.asset_id)), ...models.assets];
fixture.config.settings = { ...fixture.config.settings, north_deg: 198, sun_rays: true,
  sun_ray_origin: 'outer', real_3d: true, volumetric_view: true };
fixture.states['sun.sun'] = { entity_id: 'sun.sun', state: 'above_horizon',
  attributes: { friendly_name: 'Synthetic Sun', azimuth: 117, elevation: 40, rising: false },
  last_changed: '2026-12-01T12:00:00Z', last_updated: '2026-12-01T12:00:00Z' };
writeFileSync(resolve(out, 'fixture.json'), JSON.stringify(fixture, null, 2) + '\n');
console.log('Reference fixture: artifacts/ui-lab-1644/fixture.json');
