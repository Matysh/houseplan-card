import { foldSearch } from './logic';

/** Editor-only search. Index visible palette entries, never the manifest's
 * hidden variants. Aliases describe a whole category only when they apply
 * to every item in it (a TV category can also contain a projector). */
const byCategory: Readonly<Record<string, string>> = {
  sofa: 'диван диваны диванчик софа кушетка couch sofa',
  chair: 'стул стулья стульев chair', armchair: 'кресло кресел armchair',
  bed: 'кровать кровати кроватка bed', bench: 'пуфик сиденье',
  coffee_table: 'кофейный столик coffee table', work_table: 'письменный стол desk',
  dining_table: 'обеденный стол столовый table', wardrobe: 'шкаф шифоньер',
  kitchen_cabinet: 'кухня кухонный шкаф гарнитур', nightstand: 'тумбочка',
  countertop: 'кухня', builtins: 'кухня', stove: 'кухня', oven: 'кухня',
  cabinet_sink: 'умывальник тумбочка', kitchen_sink: 'кухня раковина мойка sink',
  sink: 'умывальник рукомойник', bathtub: 'ванна bath', toilet: 'туалет wc',
  shower: 'душевая кабина', cooktop: 'кухня плита конфорка', washer: 'стиралка стиральная машинка washer',
  dryer: 'сушилка сушильная машинка', dishwasher: 'посудомойка пмм',
  fridge: 'холодильник холодос fridge',
  air_conditioner: 'кондиционер кондей сплит система', exercise: 'спорт фитнес тренажер',
  lighting: 'свет освещение светильник лампа light lamp', vacuums: 'робот пылесос',
  holiday: 'новый год новогодний рождество праздник christmas',
  yard_furniture: 'уличная мебель дача терраса', yard_plants: 'сад растения зелень',
  plant: 'комнатный цветок растение зелень', pets: 'питомцы животные', smart_home: 'умный дом',
  stairs: 'лестница ступени', rug: 'коврик ковер carpet',
};

const byItem: Readonly<Record<string, string>> = {
  garden_spruce: 'елка елочка хвоя дерево пихта spruce', garden_apple: 'яблоневое яблоки',
  holiday_festive_fir: 'елка елочка зеленая гирлянда дерево fir',
  holiday_white_fir: 'елка елочка снежная гирлянда дерево fir',
  garden_birch: 'дерево', garden_pine: 'дерево хвоя', garden_maple: 'клен',
  garden_thuja: 'хвоя', garden_boxwood: 'кустарник самшит', garden_hydrangea: 'кустарник цветы',
  garden_hedge: 'забор кусты кустарник', garden_planter: 'вазон горшок цветок',
  yard_bench: 'лавка лавочка скамейка bench', yard_pergola: 'навес беседка',
  yard_spa: 'гидромассажная ванна спа купель', yard_chaise: 'лежак', yard_shed: 'хозблок',
  yard_brazier: 'барбекю шашлык гриль', yard_grill: 'барбекю мангал',
  yard_hanging: 'кокон качели', yard_low: 'стол', yard_chair: 'стулья', chair_bar: 'табурет табуретка',
  yard_sofa: 'софа диваны диванчик couch', drive_car: 'авто машина легковая седан car',
  yard_mower: 'косилка газон', ev_wall: 'зарядка авто машина', ride_bike: 'велик',
  gym_cycle: 'велосипед', gym_treadmill: 'бег тренажер', home_crib: 'люлька манеж',
  home_highchair: 'детский стул стулья', home_recliner: 'раскладное кресло',
  home_vanity: 'трюмо', home_dresser: 'комод', shelf_wall: 'полочка',
  bookshelf: 'книжный стеллаж', pouf_round: 'пуфик', closet_slide: 'гардероб',
  washer: 'стиралка', laundry_stack: 'сушилка сушильная машина',
  cook_dish: 'посудомоечная машина пмм',
  kitchen_micro: 'свч микроволновая печь микруха microwave', cook_column: 'микроволновка духовой шкаф',
  kitchen_espresso: 'кофе кофеварка эспрессо капучино coffee', oven: 'духовой шкаф',
  cook_range: 'духовой шкаф', air_fryer: 'аэрофритюрница', water_heater: 'водонагреватель',
  heat_panel: 'батарея отопление', heat_tall: 'батарея отопление',
  heater_convector: 'обогреватель отопление', ac_mobile: 'кондиционер кондей',
  curtain_motor: 'штора занавески карниз', router_wifi: 'маршрутизатор вайфай интернет модем router wifi',
  electrical_panel: 'щит щиток электрощиток автоматы распределительный шкаф',
  printer_filament: '3д принтер 3d печать', printer_office: 'мфу печать',
  computer: 'пк комп', computer_tower: 'пк системник компьютер', computer_desktop: 'пк компьютер экран',
  desk_mounted: 'письменный рабочий компьютерный стол', desk_corner_mounted: 'компьютерный рабочий стол',
  salon_laptop: 'компьютерный стол', smart_speaker: 'алиса аудиоколонка',
  sound_display: 'алиса аудиоколонка', sound_mini: 'алиса аудиоколонка',
  smart_camera: 'видеокамера видеонаблюдение', camera_dome: 'видеокамера видеонаблюдение',
  tv: 'тв телек телевизор tv', tv_wall: 'тв телек настенный tv',
  media_tv_pedestal: 'тв телек tv', media_easel: 'тв телек tv',
  salon_tv: 'тв телек tv', cabinet_tv: 'тв', media_projector: 'кинотеатр',
  smart_vacuum: 'робот уборщик', vacuum_charge: 'пылесос', vacuum_wash: 'пылесос',
  pet_feeder: 'кормушка кот собака кошка', pet_litter: 'туалет кошачий кот котик',
  pet_tower: 'кот кошка когтеточка', light_floor: 'напольная', light_tripod: 'напольная',
  salon_arc: 'напольная', light_sconce_linen: 'настенный', light_wall: 'настенный',
};

export interface FurnitureSearchEntry {
  id: string;
  name: string;
  category: string;
  categoryName: string;
  otherNames?: readonly string[];
}

function tokens(text: string): string[] {
  return foldSearch(text).normalize('NFC').replace(/ё/g, 'е')
    .replace(/wi[\s-]+fi/g, 'wifi').replace(/вай[\s-]+фай/g, 'вайфай')
    .replace(/3\s*[дd]/g, '3d').match(/[\p{L}\p{N}]+/gu) ?? [];
}

// Match ordinary Russian plurals, cases and adjective agreement. Keep small
// roots such as "стол" and "стул" distinct, even if a query contains both.
function stem(word: string): string {
  const root = word.replace(/(иями|ами|ями|ыми|ими|ого|его|ому|ему|ую|юю|ая|яя|ое|ее|ый|ий|ой|ых|их|ые|ие|ов|ев|ам|ям|ах|ях|ом|ем|ей|[аеиоуыьяю])$/, '');
  return root.length >= 3 ? root : word;
}

// Bounded edit distance with adjacent transpositions. Only used if the
// literal/alias pass is empty. Long words can have two independent errors.
function near(a: string, b: string, left: number): boolean {
  if (Math.abs(a.length - b.length) > left) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (i === a.length || i === b.length) return true;
  if (!left) return false;
  const x = a.slice(i), y = b.slice(i);
  return (x[0] === y[1] && x[1] === y[0] && near(x.slice(2), y.slice(2), left - 1))
    || near(x.slice(1), y.slice(1), left - 1)
    || near(x.slice(1), y, left - 1) || near(x, y.slice(1), left - 1);
}

const words = (s: string) => tokens(s).map(text => ({text, root: stem(text)}));
type Word = ReturnType<typeof words>[number];

function score(term: Word, word: Word, fuzzy: boolean): number {
  if (term.text === word.text) return 8;
  if (term.root === word.root) return 7;
  // Avoid "столбик" for "стол" and "автокормушка" for "авто".
  if (word.text.startsWith(term.text) && !/^\d+$/.test(term.text)
    && !(term.text === 'стол' && word.text.startsWith('столб'))
    && !(term.text === 'авто' && !word.text.startsWith('автомоб'))) return 6;
  if (fuzzy && term.text.length >= 4 && word.text.length >= 4
    && !/\d/.test(term.text + word.text)
    && near(term.text, word.text, Math.min(term.text.length, word.text.length) >= 8 ? 2 : 1)) return 3;
  return 0;
}

const latin = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const russian = 'йцукенгшщзхъфывапролджэячсмитьбю';
const stopWord = /^(?:в|на|под|с|из|для|и|со|the|of|with|for)$/;

export function createFurnitureSearch(entries: readonly FurnitureSearchEntry[]) {
  const index = entries.map(({id, name, category, categoryName, otherNames}) => {
    const title = tokens(name);
    return {
      id, title: title.filter(text => !stopWord.test(text)).join(' '),
      fields: [
        words(name), words([...(otherNames ?? []), byItem[id] ?? '', byCategory[category] ?? ''].join(' ')),
        words(categoryName),
      ],
    };
  });

  function find(terms: Word[], fuzzy: boolean): string[] {
    if (!terms.length) return [];
    const phrase = terms.map(term => term.text).join(' ');
    const ranked: {id: string; rank: number}[] = [];
    for (const {id, title, fields} of index) {
      let rank = title === phrase ? 1000 : title.startsWith(phrase + ' ') ? 10 : title.endsWith(' ' + phrase) ? 1 : 0;
      let match = true;
      for (const term of terms) {
        let best = 0;
        for (const [i, field] of fields.entries()) {
          for (const word of field) {
            const value = score(term, word, fuzzy);
            if (value) best = Math.max(best, value * 4 - i);
          }
        }
        if (!best) { match = false; break; }
        rank += best;
      }
      if (match) ranked.push({id, rank});
    }
    return ranked.sort((a,b) => b.rank - a.rank).map(item => item.id);
  }

  function search(query: string) {
    const terms = words(query).filter(w => !stopWord.test(w.text));
    const direct = find(terms, false);
    if (direct.length || !terms.length) return {ids: direct, approximate: false};
    if (/^[a-z\s\[\];',.]+$/i.test(query)) {
      const converted = query.toLowerCase().replace(/\S/g, c => russian[latin.indexOf(c)] ?? c);
      const corrected = find(words(converted), false);
      if (corrected.length) return {ids: corrected, approximate: true};
    }
    return {ids: find(terms, true), approximate: true};
  }

  // A placement preview can repaint the editor many times per keystroke.
  let last: {query: string; result: ReturnType<typeof search>} | undefined;
  return (query: string) => {
    if (last?.query !== query) last = {query, result: search(query)};
    return last.result;
  };
}
