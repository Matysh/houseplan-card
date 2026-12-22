import { furnitureGraphic, type FurnitureGraphic } from './furniture';
import { catalogOutlines } from './furniture-catalog-outlines';
import { GENERATED_FURNITURE_MENU } from './furniture-menu-art.generated';
import { CATALOG_FURNITURE_MENU } from './furniture-catalog-menu';

// Palette-only illustrations. Never use these paths to draw a placed model.
const circle = (x: number, y: number, r: number) =>
  `M${x-r} ${y} a${r} ${r} 0 1 0 ${r*2} 0 a${r} ${r} 0 1 0 ${-r*2} 0`;
const box = (x: number,y: number,w: number,h: number) => `M${x} ${y} h${w} v${h} h${-w} Z`;
const pot = 'M39 76 L71 76 L67 94 L43 94 Z M37 72 L73 72 L73 76 L37 76 Z';
const bow = 'M55 39 C34 39 36 20 47 28 L55 39 C76 39 74 20 63 28 Z M55 39 L45 49 M55 39 L65 49';
const tree = 'M55 26 L39 46 L46 46 L31 65 L40 65 L23 85 L87 85 L70 65 L79 65 L64 46 L71 46 Z M50 85 L50 95 L60 95 L60 85';
const star = 'M55 10 L58 18 L66 18 L60 24 L62 32 L55 28 L48 32 L50 24 L44 18 L52 18 Z';
const gift = box(25,49,60,40)+box(22,41,66,8)+'M51 49 L51 89 M59 49 L59 89';
const snowman = circle(55,39,13)+circle(55,72,23)+'M47 36 h1 M62 36 h1 M55 41 L65 43 L55 45 M49 47 Q55 51 60 47 M32 66 L21 54 M78 66 L89 54 M21 54 L21 47 M21 54 L15 51 M89 54 L89 47 M89 54 L95 51 '+circle(55,65,1.5)+circle(55,77,1.5);
const bench = CATALOG_FURNITURE_MENU.find(item=>item.id==='bench')!.art.d;
const art: Record<string,string> = {
  bench_upholstered: bench,
  pouf_round: 'M26 50 C26 34 84 34 84 50 C84 66 26 66 26 50 Z M26 50 L26 75 C26 91 84 91 84 75 L84 50 M29 79 L29 86 M81 79 L81 86',
  console_drawers: box(20,37,70,25)+'M20 43 L90 43 M55 43 L55 62 M34 51 L43 51 M67 51 L76 51 M25 62 L25 88 L31 88 L31 62 M79 62 L79 88 L85 88 L85 62',
  shoe_rack_open: box(22,37,66,10)+'M26 47 L26 90 M84 47 L84 90 M26 64 L84 64 M26 82 L84 82 M34 59 L34 54 L43 54 Q45 59 51 59 L51 62 L34 62 Z M56 77 L56 72 L65 72 Q67 77 73 77 L73 80 L56 80 Z',
  island_breakfast: box(17,30,76,8)+box(23,38,64,43)+'M55 38 L55 81 M46 51 L46 59 M64 51 L64 59 M28 89 L28 77 Q28 71 34 71 L40 71 Q46 71 46 77 L46 89 M27 77 L47 77 M64 89 L64 77 Q64 71 70 71 L76 71 Q82 71 82 77 L82 89 M63 77 L83 77',
  media_console_low: box(16,39,78,35)+'M16 45 L94 45 M42 45 L42 74 M68 45 L68 74 M22 74 L22 80 M88 74 L88 80 M34 55 L34 62 M60 55 L60 62 M84 55 L84 62',
  media_console_open: box(16,38,78,33)+'M16 44 L94 44 M39 44 L39 71 M71 44 L71 71 M39 58 L71 58 M24 71 L22 83 M86 71 L88 83 M29 52 L29 62 M81 52 L81 62',
  media_tv_pedestal: box(17,24,76,46)+'M17 65 L93 65 M51 70 L51 81 L39 86 L71 86 L59 81 L59 70',
  computer_tower: box(33,22,44,66)+'M33 35 L77 35 M40 29 L62 29 M42 69 L68 69 M42 75 L68 75 '+circle(66,44,2),
  plant: GENERATED_FURNITURE_MENU.find(item=>item.id==='plant')!.art.d,
  plant_ficus: pot+'M55 72 L55 24 M55 40 C35 44 29 30 32 23 C45 22 54 28 55 40 Z M55 54 C75 56 85 43 79 35 C63 34 56 42 55 54 Z M55 65 C37 67 26 56 29 48 C42 46 53 53 55 65 Z M55 29 C51 16 60 11 67 13 C71 23 64 29 55 29 Z',
  plant_monstera: pot+'M53 72 Q54 50 66 31 M52 72 Q51 52 38 40 M40 54 C18 53 23 31 34 27 C51 26 60 43 47 56 M36 32 L42 51 M28 40 L37 42 M43 32 L40 38 M29 48 L40 49 M67 49 C52 45 53 23 68 18 C89 18 96 40 77 51 M70 24 L71 45 M59 33 L68 36 M82 27 L74 33 M84 40 L74 41',
  plant_palm: pot+'M55 72 Q51 47 55 32 M55 36 Q34 19 18 39 Q38 27 55 36 M55 36 Q30 34 21 59 Q37 42 55 36 M55 36 Q38 45 40 65 Q46 45 55 36 M55 36 Q55 14 67 14 Q59 27 55 36 M55 36 Q77 16 93 35 Q73 26 55 36 M55 36 Q82 33 91 57 Q72 42 55 36 M55 36 Q74 47 70 67 Q62 45 55 36',
  plant_sansevieria: pot+'M48 72 Q33 42 39 24 Q50 39 52 72 M53 72 Q44 29 54 15 Q64 34 57 72 M60 72 Q61 34 74 28 Q78 48 65 72 M44 72 Q29 52 29 41 Q43 47 48 72',
  rug_round: circle(55,55,33)+circle(55,55,27)+circle(55,55,21)+'M55 34 L76 55 L55 76 L34 55 Z',
  stairs: box(36,20,38,72)+Array.from({length:8},(_,i)=>`M36 ${28+i*8} L74 ${28+i*8}`).join(' ')+'M30 19 L30 93 M80 19 L80 93',
  stairs_top_landing: box(36,18,38,74)+'M30 18 L30 92 M80 18 L80 92 '+Array.from({length:7},(_,i)=>`M36 ${42+i*7} L74 ${42+i*7}`).join(' '),
  stairs_landing: 'M20 90 L20 20 L90 20 L90 48 L48 48 L48 90 Z M25 14 L94 14 M14 25 L14 94 '+Array.from({length:5},(_,i)=>`M20 ${55+i*7} L48 ${55+i*7} M${55+i*7} 20 L${55+i*7} 48`).join(' '),
  stairs_u180: 'M18 90 L18 18 L92 18 L92 90 L62 90 L62 46 L48 46 L48 90 Z M12 92 L12 12 L98 12 L98 92 '+Array.from({length:6},(_,i)=>`M18 ${48+i*7} L48 ${48+i*7} M62 ${48+i*7} L92 ${48+i*7}`).join(' '),
  stairs_spiral: circle(55,55,34)+circle(55,55,5)+Array.from({length:11},(_,i)=>{const a=i*Math.PI*2/12;return `M${55+Math.cos(a)*5} ${55+Math.sin(a)*5} L${55+Math.cos(a)*34} ${55+Math.sin(a)*34}`;}).join(' '),
  holiday_festive_fir: tree+star+circle(48,47,3)+circle(61,62,3)+circle(43,75,3)+circle(68,77,3)+'M43 53 Q55 59 67 54 M35 70 Q54 78 74 70',
  holiday_white_fir: tree+'M48 48 L55 52 L62 48 L62 58 L55 54 L48 58 Z M39 68 L47 72 L55 68 L55 78 L47 74 L39 78 Z M66 68 L72 71 L78 68 L78 76 L72 73 L66 76 Z',
  winter_candy_bench: bench+'M27 39 L27 23 Q27 17 33 17 Q39 17 39 23 L39 28 M83 39 L83 23 Q83 17 77 17 Q71 17 71 23 L71 28 M28 25 L33 22 M28 33 L33 30 M78 22 L82 25 M78 30 L82 33 M36 35 L74 35 M36 29 L74 29',
  winter_gift_box: gift+bow,
  winter_gift_rectangle: box(14,48,82,35)+box(12,40,86,8)+'M50 48 L50 83 M60 48 L60 83 '+bow,
  winter_gift_purple: gift+'M55 41 L44 37 L32 28 L46 30 L45 17 L55 30 L65 17 L64 30 L78 28 L66 37 Z M36 61 l2 3 l4 1 l-4 1 l-2 3 l-1 -3 l-4 -1 l4 -1 Z M70 73 l2 3 l4 1 l-4 1 l-2 3 l-1 -3 l-4 -1 l4 -1 Z',
  winter_gift_circle: 'M23 51 C23 35 87 35 87 51 C87 67 23 67 23 51 Z M23 51 L23 78 C23 94 87 94 87 78 L87 51 M51 63 L51 89 M59 63 L59 89 '+bow,
  winter_gift_heart: 'M55 88 C46 78 22 63 22 45 C22 26 45 20 55 38 C65 20 88 26 88 45 C88 63 64 78 55 88 Z M28 47 C29 60 46 73 55 81 C65 72 81 59 82 47 M40 53 L70 53 M55 37 L55 81 '+circle(55,53,4),
  winter_snowman_1: snowman+'M42 53 L69 53 L68 60 L42 60 Z M64 60 L71 75 L65 77 L59 60 M41 27 L69 27 M46 27 L46 17 L64 17 L64 27',
  winter_snowman_2: snowman+'M41 54 L69 54 L69 60 L41 60 Z M47 54 L47 60 M54 54 L54 60 M61 54 L61 60 M61 60 L63 77 L70 77 L68 60 M63 68 L69 68 M40 27 Q45 15 56 18 Q64 18 69 27 '+circle(55,15,3),
  winter_santa_seated: 'M38 31 Q47 14 62 22 L73 32 M37 32 L70 32 L70 39 L37 39 Z M41 39 Q36 55 45 62 L55 69 L65 62 Q75 55 66 39 M48 45 h1 M60 45 h1 M50 52 Q55 56 61 52 M44 49 Q40 61 55 66 Q70 61 66 49 M38 59 Q25 65 30 81 L40 81 M71 59 Q84 66 79 81 L69 81 M40 64 L40 85 L70 85 L70 64 M40 76 L70 76 M51 73 L59 73 L59 80 L51 80 Z M42 85 L32 91 Q27 97 44 95 L51 89 M68 85 L78 91 Q83 97 66 95 L59 89 '+circle(77,34,4),
  winter_toy_deer: 'M39 36 L30 27 L25 30 Q25 41 41 45 M71 36 L80 27 L85 30 Q85 41 69 45 M42 29 L37 17 M37 21 L29 17 M68 29 L73 17 M73 21 L81 17 M39 37 Q55 23 71 37 L69 55 Q55 69 41 55 Z M47 43 h1 M63 43 h1 M41 64 Q55 56 69 64 L74 83 Q55 96 36 83 Z M40 82 L37 95 L46 95 L48 85 M62 85 L64 95 L73 95 L70 82 '+circle(55,54,4),
  winter_wreath_bow: circle(55,53,31)+circle(55,53,20)+'M34 30 L29 21 M43 25 L42 16 M56 23 L59 15 M69 26 L76 19 M79 37 L88 34 M85 49 L94 49 M84 62 L94 66 M76 75 L82 83 M31 72 L23 80 M25 59 L16 61 M25 45 L16 42 M47 77 L55 82 L63 77 L66 88 L55 84 L44 88 Z M51 86 L47 98 M59 86 L63 98 '+circle(34,40,2)+circle(76,51,2)+circle(41,68,2),
};

// The main variant can share its existing category illustration. Avoid
// reducing dishwashers, ovens, etc. to plan rectangles in this view.
const coverBySymbol: Record<string,string> = {
  armchair:'armchair',chair:'chair',coffee_table:'coffee_table',nightstand:'nightstand',
  sofa:'sofa',wardrobe:'wardrobe',ac:'air_conditioner',water_heater:'boiler',
  stove:'cooktop',dishwasher:'dishwasher',dryer:'dryer',fridge:'fridge',hood:'hood',
  oven:'oven',washer:'washer',bathtub:'bathtub',bidet:'bidet',kitchen_sink:'kitchen_sink',
  shower:'shower',sink:'sink',toilet:'toilet',exercise:'exercise',fireplace:'fireplace',
};

export function furniturePaletteGraphic(id: string, category?: string): FurnitureGraphic & { padding?: number } {
  const drawing = Object.prototype.hasOwnProperty.call(catalogOutlines, id) ? catalogOutlines[id] : art[id];
  if(drawing) return { d:drawing,viewW:110,viewH:110 };
  const cover = coverBySymbol[id];
  const illustrated = cover && GENERATED_FURNITURE_MENU.find(item => item.id === cover)?.art;
  if (illustrated) return illustrated;
  const base=furnitureGraphic(id);
  // Match the padded category canvas, including for large top-view plan symbols.
  if(base) return {...base,padding:.18};
  const fallback=GENERATED_FURNITURE_MENU.find(item=>item.id===category)
    ?? CATALOG_FURNITURE_MENU.find(item=>item.id===category);
  return fallback?.art ?? {viewW:110,viewH:110,d:box(25,25,60,60)+'M25 25 L55 45 L85 25 M55 45 L55 85'};
}
