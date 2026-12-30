import { createFurnitureSearch, type FurnitureSearchEntry } from './furniture-search';

const keepWithNext = new Set([
  'в', 'во', 'к', 'ко', 'с', 'со', 'у', 'о', 'об', 'от', 'до', 'из', 'за', 'на', 'по', 'для',
  'под', 'над', 'без', 'при', 'перед', 'через', 'между', 'а', 'и', 'или', 'но', 'не',
  'один', 'одна', 'одно', 'два', 'две', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь',
  'девять', 'десять', 'двух', 'двумя', 'трёх', 'трех', 'тремя',
]);
const quantity = /^\d+(?:[.,]\d+)?(?:[–-]\d+(?:[.,]\d+)?)?$/;

/** Display only. Keep the catalog and search index untouched. Allow breaks at ×. */
export function libraryText(text: string): string {
  return text.replace(/(\S+) +(?=[\p{L}\d«„"(°%])/gu, (match, token: string) => {
    const word = token.replace(/^[«„"(]/, '').toLowerCase();
    return keepWithNext.has(word) || quantity.test(word) ? token + '\u00a0' : match;
  });
}

/** Editor navigation only. Never change a catalog category or a saved symbol. */
export const libraryRooms = [
  'kitchen', 'living', 'bedroom', 'kids', 'office', 'entry',
  'bath', 'utility', 'gym', 'garden', 'garage', 'other',
] as const;
export type LibraryRoom = typeof libraryRooms[number];

const categoriesByRoom: Partial<Record<LibraryRoom, string>> = {
  kitchen: 'kitchen_cabinet builtins fridge kitchen_sink cooktop stove oven hood dishwasher countertop dining_table',
  living: 'sofa armchair coffee_table tv plant rug holiday smart_home fireplace lighting chair shelving pets climate_lab air_conditioner',
  bedroom: 'wardrobe bed nightstand storage',
  office: 'work_table computer',
  entry: 'stairs mobility vacuums bench',
  bath: 'bath_extras bathtub bidet cabinet_sink shower sink toilet',
  utility: 'washer dryer boiler',
  gym: 'exercise',
  garden: 'yard_furniture yard_buildings yard_plants',
  garage: 'vehicles',
};
const exceptions: Partial<Record<LibraryRoom, string>> = {
  kitchen: 'chair chair_bar shelf_wall bin_sensor',
  living: 'salon_table cabinet_tv media_console_low media_console_open salon_console wall_unit',
  bedroom: 'home_vanity home_dresser home_mirror curtain_motor light_ceramic light_sconce_linen sound_display',
  kids: 'home_crib home_bunk home_highchair home_cubes ride_stroller vapor_humidifier',
  office: 'armchair_office home_desk_drawers router_wifi light_monitor light_task bookshelf',
  entry: 'home_coat_tree cabinet_shoe shoe_rack_open console_drawers electrical_panel light_down light_track_wall_vertical',
  bath: 'cabinet_sink',
  utility: 'dehumidifier',
  garden: 'yard_mower light_bollard light_post light_festoon light_flood light_porch light_up_down camera_dome',
  garage: 'ride_bike',
};

function assignments(list: Partial<Record<LibraryRoom, string>>) {
  const result = new Map<string, LibraryRoom>();
  for (const room of libraryRooms) for (const id of list[room]?.split(' ') ?? []) result.set(id, room);
  return result;
}
const byId = assignments(exceptions);
const byCategory = assignments(categoriesByRoom);

export function furnitureRoom(id: string, category: string): LibraryRoom {
  return byId.get(id) ?? byCategory.get(category) ?? 'other';
}

// Keep related modules and their matching appliances together in the initial rows.
const priority = new Map([
  'kitchen_floor', 'kitchen_wall', 'cook_column', 'shelf_wall',
  'fridge', 'dishwasher', 'kitchen_sink', 'stove',
  'kitchen_floor_corner', 'kitchen_wall_corner', 'cook_base', 'island_breakfast',
  'cook_dish', 'kitchen_sink_double', 'hood', 'oven', 'cooktop_two', 'cook_range',
  'kitchen_micro', 'kitchen_espresso', 'kettle_smart', 'air_fryer', 'slow_cooker', 'bin_sensor',
  'table_dining', 'table_round', 'chair', 'chair_bar', 'table_dining_oval', 'table_dining_rounded',
  'cool_duo', 'cool_side', 'fridge_quad', 'cool_mini', 'cool_beer', 'cool_wine',
  'sofa', 'sofa_three_seat', 'sofa_corner_right', 'salon_modular',
  'armchair', 'salon_club', 'home_recliner', 'armchair_office', 'yard_lounge', 'yard_hanging',
].map((id, i) => [id, i]));

export interface LibraryItem extends FurnitureSearchEntry {
  room: LibraryRoom;
  size: string;
}

export function createFurnitureLibrary(entries: LibraryItem[], language: string) {
  const collator = new Intl.Collator(language, { numeric: true });
  const items = [...entries].sort((a, b) =>
    (priority.get(a.id) ?? priority.size) - (priority.get(b.id) ?? priority.size)
    || collator.compare(a.categoryName, b.categoryName) || collator.compare(a.name, b.name));
  const symbols = new Map(items.map(item => [item.id, item]));
  const rooms = libraryRooms.filter(room => items.some(item => item.room === room));
  const categories = [...new Map(items.map(item => [item.category, item.categoryName]))]
    .sort(([, a], [, b]) => collator.compare(a, b));
  const find = createFurnitureSearch(items);
  function filter(query: string, room: LibraryRoom | null, category: string | null) {
    // Dropdown totals show the number available after choosing that option.
    // Switching rooms resets the more specific category. A search keeps both.
    const hits = query ? find(query) : undefined;
    const matches = hits ? hits.ids.map(id => symbols.get(id)!) : items;
    const roomCounts = new Map<LibraryRoom, number>();
    const categoryCounts = new Map<string, number>();
    const available = new Set(items.filter(i => !room || i.room === room).map(i => i.category));
    const groups = new Map<string, LibraryItem[]>();
    const byType = Boolean(query || category);
    let total = 0, roomTotal = 0;
    for (const item of matches) {
      roomCounts.set(item.room, (roomCounts.get(item.room) ?? 0) + 1);
      if (room && item.room !== room) continue;
      roomTotal++;
      categoryCounts.set(item.category, (categoryCounts.get(item.category) ?? 0) + 1);
      if (category && item.category !== category) continue;
      const key = byType ? item.category : item.room;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(item);
      total++;
    }
    const headings = byType ? [...groups.keys()] : rooms.filter(r => groups.has(r));
    return {
      total, roomTotal, all: matches.length, approximate: hits?.approximate ?? false,
      roomCounts, categoryCounts, categories: categories.filter(([id]) => available.has(id)),
      sections: headings.map(id => ({ id, items: groups.get(id)!, byType })),
    };
  }
  return { symbols, rooms, filter };
}
