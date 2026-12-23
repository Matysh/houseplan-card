/**
 * Where a person looks around and with what (houseplan-card#1953). A cell is
 *
 *   'title'        the test `camera <title>` of this folder; several in a list
 *   none(why)      there is no such gesture there
 *   gap(why)       nothing checks it
 *   known(n, t, v)  a test exists and a filed defect fails it, up to the release v
 *
 * test/camera-matrix.test.mjs keeps the table honest; CAMERA.md is made from
 * this file by `npm run actions:table`.
 */
import { gap, none } from './matrix.mjs';
export const known = (issue, title, until) => ({ known: issue, title, until });

export const GESTURES = { wheel: 'Колесо', buttons: 'Кнопки − и +', pinch: 'Щипок', pan: 'Сдвиг', fit: 'Вписать', turn: 'Поворот' };
const EVERY_TURN = [0, 90, 180, 270].map((turn) => `view · wheel and pan at ${turn}`);
const NARROW = none('на этой ширине кнопок нет: они прячутся первыми');
const PHONE = { by: { file: 'tests/actions/phone-editors.spec.mjs', title: 'phone · look around with a tool · upright' } };
export const PLACES = [
  { name: 'Просмотр, панель', cells: { wheel: EVERY_TURN, buttons: 'view · buttons', pinch: 'view · pinch', pan: EVERY_TURN, fit: ['view · buttons', 'view · double click', 'view · limits'], turn: ['view · turn and back', ...EVERY_TURN] } },
  { name: 'Просмотр, карточки на дашборде', cells: { wheel: 'fitted · dashboards', buttons: gap('те же кнопки, что в панели'), pinch: gap('тот же ввод, что в панели'), pan: 'fitted · dashboards', fit: gap('та же команда, что в панели'), turn: gap('те же кнопки, что в панели') } },
  { name: 'Киоск', cells: { wheel: 'kiosk · by hand and back', buttons: none('в киоске нет кнопок'), pinch: { by: { file: 'tests/panel-kiosk.mobile.spec.mjs', title: '1103-6 mobile all/fixed native swipe, pinch, pan, double tap, local sizes and orientation' } }, pan: 'kiosk · by hand and back', fit: 'kiosk · by hand and back', turn: none('поворот задаёт карточка, кнопок нет') } },
  { name: '3D, точный ракурс', cells: { wheel: '3d · by hand and back to an exact view', buttons: NARROW, pinch: '3d · pinch', pan: none('перетаскивание вращает дом, вид становится свободным'), fit: '3d · eight views', turn: '3d · eight views' } },
  { name: '3D, свободная камера', cells: { wheel: ['3d · by hand and back to an exact view', '3d · to the flat plan and back'], buttons: NARROW, pinch: '3d · pinch', pan: '3d · by hand and back to an exact view', fit: '3d · by hand and back to an exact view', turn: '3d · by hand and back to an exact view' } },
  { name: '3D в киоске', cells: { wheel: '3d · kiosk', buttons: none('в киоске нет кнопок'), pinch: gap('тот же ввод, что в панели'), pan: gap('правая кнопка мыши в киоске'), fit: '3d · kiosk', turn: '3d · kiosk' } },
  { name: 'Редакторы', cells: { wheel: 'plan · nothing selected', buttons: 'plan · buttons', pinch: PHONE, pan: 'plan · nothing selected', fit: 'fitted · editors', turn: ['plan · column', 'decor · oval', 'devices · a strip begun'] } },
];

/** Every tool with the wheel and a drag in the middle of what it does. */
export const STATES = { idle: 'Ничего не начато', selected: 'Объект выделен', typed: 'Число введено и не сохранено', begun: 'Действие начато' };
const NO = none('у инструмента нет такого состояния');
const place = (idle, begun = NO) => ({ idle, selected: NO, typed: NO, begun });
export const TOOLS = [
  { name: 'План: выбор', tools: ['select'], cells: { idle: 'plan · nothing selected', selected: ['plan · a column selected', 'plan · a door selected', 'plan · stairs selected'], typed: 'plan · a number typed', begun: NO } },
  { name: 'План: стены', tools: ['draw'], cells: place('plan · a wall begun', 'plan · a wall begun') },
  { name: 'План: комнаты', tools: ['rooms', 'merge', 'resize', 'split', 'delete-room'], cells: place('plan · a room picked to merge', 'plan · a room picked to merge') },
  { name: 'План: колонна', tools: ['column'], cells: place('plan · column') },
  { name: 'План: проёмы', tools: ['opening', 'door', 'window', 'passage', 'gate'], cells: place('plan · door') },
  { name: 'План: мансардное окно', tools: ['skylight'], cells: place('plan · skylight') },
  { name: 'План: лестницы', tools: ['stairs', 'straight', 'spiral'], cells: place(['plan · straight stairs', 'plan · spiral stairs']) },
  { name: 'Подложка: выбор', tools: ['select'], cells: { idle: 'decor · nothing selected', selected: ['decor · furniture selected', 'decor · a picture selected', 'decor · a line selected', known(1955, 'decor · pan with a selection', 'v2.2.0-beta.7')], typed: 'decor · a number typed', begun: NO } },
  { name: 'Подложка: фигуры', tools: ['shapes', 'rect', 'ellipse'], cells: place(['decor · rectangle', 'decor · oval']) },
  { name: 'Подложка: линия', tools: ['line'], cells: place('decor · a line begun', 'decor · a line begun') },
  { name: 'Подложка: текст', tools: ['text'], cells: place('decor · text') },
  { name: 'Подложка: картинка', tools: ['image'], cells: place('decor · a picture in the hand', 'decor · a picture in the hand') },
  { name: 'Подложка: мебель', tools: ['furniture'], cells: place('decor · furniture in the hand', 'decor · furniture in the hand') },
  { name: 'Подложка: 3D-модель', tools: ['model3d'], cells: place('decor · a model in the hand', 'decor · a model in the hand') },
  { name: 'Подложка: сама подложка', tools: ['backdrop'], cells: place('decor · the backdrop') },
  { name: 'Подложка: ластик', tools: ['erase'], cells: place('decor · eraser') },
  { name: 'Устройства: выбор', tools: ['device-magnets', 'device-inbox', 'icon-rules', 'add-device'], cells: { idle: 'devices · nothing selected', selected: 'devices · a device selected', typed: gap('те же «Свойства», что в плане'), begun: NO } },
  { name: 'Устройства: LED-лента', tools: ['led-strip'], cells: place('devices · a strip begun', 'devices · a strip begun') },
];

/** The whole plan is on the screen until somebody changes the scale. */
export const FITTED = [
  ['Открытие и перезагрузка панели', 'fitted · open and reload'],
  ['Масштаб, который выбрал пользователь, помнится для этажа', 'fitted · the scale of a floor is remembered'],
  ['Другой этаж и обратно', 'fitted · another floor and back'],
  ['Этаж удалён', known(1949, 'fitted · a deleted floor', 'v2.2.0-beta.6')],
  ['Вход в редакторы и выход', 'fitted · editors'],
  ['Узкое и низкое окно', ['fitted · a narrow window', 'fitted · a low window']],
  ['Карточки на дашбордах', 'fitted · dashboards'],
  ['Киоск', known(1949, 'kiosk · open', 'v2.2.0-beta.6')],
  ['Киоск на втором этаже', known(1949, 'kiosk · second floor', 'v2.2.0-beta.6')],
  ['Киоск на повёрнутом экране', known(1949, 'kiosk · a turned screen', 'v2.2.0-beta.6')],
  ['3D после перезагрузки', '3d · reload'],
  ['2D после открытия сразу в 3D', known(1956, '3d · opened in 3d, then flat', 'v2.2.0-beta.7')],
  ['Копия пространства без комнат', gap('рамка не учитывает стены нулевой толщины, houseplan-card#1951')],
  ['Сводка и боковая панель', gap('сводка на этой квартире пуста; её камеру проверяют smoke_summary_camera* в houseplan-card')],
];
/** What a camera must not break. */
export const AFTER = [
  ['Нажатие попадает в видимый объект на повёрнутом и сдвинутом плане', 'view · a click after moving'],
  ['То же в 3D', '3d · a click after moving'],
  ['Свободный вид 3D сохраняется после перехода в 2D', '3d · to the flat plan and back'],
  ['И после работы в редакторе', '3d · to an editor and back'],
];
export const titlesOf = (cell) => (typeof cell === 'string' ? [cell] : Array.isArray(cell) ? cell.flatMap(titlesOf) : cell.title ? [cell.title] : []);
