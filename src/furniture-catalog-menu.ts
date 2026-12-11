import type { FurnitureGraphic, FurnitureGroup } from './furniture';

/** Category illustrations for the downloadable catalog; same 110px canvas and
 * rounded outline treatment as the built-in designer menu. */
export const CATALOG_FURNITURE_MENU: readonly {
  id: string; group: FurnitureGroup; art: FurnitureGraphic;
}[] = [
  { id: 'bench', group: 'furniture', art: { viewW: 110, viewH: 110,
    d: 'M23 45 Q23 40 28 40 L82 40 Q87 40 87 45 L87 56 Q87 60 83 60 L27 60 Q23 60 23 56 Z M23 51 L87 51 M29 60 L29 78 Q29 80 31 80 L35 80 Q37 80 37 78 L37 60 M73 60 L73 78 Q73 80 75 80 L79 80 Q81 80 81 78 L81 60 M37 69 L73 69 M43 43 L43 48 M67 43 L67 48' } },
  { id: 'holiday', group: 'other', art: { viewW: 110, viewH: 110,
    d: 'M47 22 L49.5 28 L56 28.5 L51 33 L52.5 39 L47 36 L41.5 39 L43 33 L38 28.5 L44.5 28 Z M42 39 L31 52 L38 52 L25 67 L33 67 L20 82 L66 82 M52 40 L62 52 L55 52 L68 67 M42 82 L42 90 L52 90 L52 82 M33 58 Q42 63 55 60 M31 72 Q42 77 57 73 M67 72 L93 72 L93 80 L67 80 Z M69 80 L69 92 L91 92 L91 80 M80 72 L80 92 M80 72 C65 72 69 60 76 65 L80 72 C94 71 91 61 85 65 Z' } },
];
