const MIX = ['bed_double', 'nightstand', 'nightstand', 'wardrobe', 'sofa', 'armchair', 'coffee_table', 'cabinet_tv',
  'table_dining', 'chair', 'chair', 'chair', 'chair', 'kitchen_floor', 'kitchen_floor', 'kitchen_wall', 'fridge',
  'dishwasher', 'desk', 'bookshelf', 'bed_single', 'wardrobe', 'cabinet_shoe', 'shelf_floor', 'sofa_three_seat', 'water_heater'];

/** Furniture addition for the ordinary-house 3D performance fixture (#1686). */
export function addPerf3dFurniture(fixture) {
  for (const space of fixture.config.spaces) for (let i = 0; i < 52; i++) space.decor.push({
    id: `perf-furn-${space.id}-${i}`, kind: 'furniture', symbol: MIX[i % MIX.length],
    x: .08 + (i % 8) * .105, y: .1 + Math.floor(i / 8) * .11, w: .06, h: .045, angle: (i % 4) * 90,
  });
  return fixture;
}
