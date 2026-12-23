/**
 * What the editors can do with every kind of plan object, and which test does
 * it (houseplan-card#1922). Every cell has a status:
 *
 *   own              a test of this folder called "<object> · <action>"
 *   by(file, title)  an earlier test of the companion does it
 *   none(why)        the product has no such action
 *   gap(why)         nothing checks it
 *
 * test/actions-matrix.test.mjs keeps the table honest: named tests exist, no
 * test of this folder is outside the table, and every tool and decor kind the
 * product declares belongs to a row. A new tool without a row fails there.
 * README.md is made from this file: `npm run actions:table`.
 */
export const own = { own: true };
export const by = (file, title) => ({ by: { file: `tests/${file}`, title } });
export const none = (why) => ({ none: why });
export const gap = (why) => ({ gap: why });

const plan = (title) => by('editor-plan.admin.spec.mjs', title);
const decor = (title) => by('editor-decor.admin.spec.mjs', title);
const SHAPES = decor('a rectangle, an oval and a line are drawn and kept');
const STAIRS = by('beta185.admin.spec.mjs', 'Straight and Spiral hover have one owner, no write, native cancellation and durable placement');
const DEVICE = by('editor-devices.admin.spec.mjs', 'a device is moved with undo and redo, renamed and copied, and the plan keeps it');
const RESIZE = plan('a room is resized by dragging its wall');
const ALL_OWN = { create: own, move: own, change: own, delete: own, undo: own };

export const ACTIONS = { create: 'Создать', move: 'Переместить', change: 'Изменить', delete: 'Удалить', undo: 'Отменить и вернуть' };
/** The end of a test title for each column. */
export const TITLES = { undo: 'undo and redo' };

/** `tools` and `kinds`: values of `tool@data-tool` and `decor@data-kind` that make or edit the object. */
export const OBJECTS = [
  { id: 'room', name: 'Комната', tools: ['draw', 'rooms', 'resize', 'merge', 'split', 'delete-room'],
    cells: { create: plan('walls drawn into a closed contour become a saved room'), move: none('комнату целиком не двигают, тянут её стену'), change: RESIZE, delete: plan('a room deleted with its walls kept is created again in the same walls'), undo: own },
    more: { 'merge': own, 'delete with walls': own, 'split': by('regressions-beta4.admin.spec.mjs', '#1279 classic Split has one physical divider and exact all-wall thickness history') },
    gaps: ['Объединение комнат, когда в общей стене есть дверь: дверь остаётся на плане висеть без стены. Нужно решение, как должно быть.'] },
  { id: 'wall', name: 'Стена комнаты', tools: ['draw'],
    cells: { create: plan('walls drawn into a closed contour become a saved room'), move: RESIZE, change: own, delete: none('отдельно не удаляется, уходит вместе с комнатой'), undo: own } },
  { id: 'node', name: 'Узел стены', tools: [],
    cells: { create: none('появляется вместе со стеной'), move: plan('a wall node is dragged to a new point'), change: none('у узла нет свойств'), delete: own, undo: by('node-save.admin.spec.mjs', 'ordinary node save and independent merge wait for real ACK and retain exact history across spaces') } },
  { id: 'partition', name: 'Перегородка', tools: ['draw'], cells: ALL_OWN },
  { id: 'column', name: 'Колонна', tools: ['column'], cells: ALL_OWN },
  { id: 'door', name: 'Дверь', tools: ['opening', 'door'], cells: ALL_OWN },
  { id: 'window', name: 'Окно', tools: ['opening', 'window'], cells: ALL_OWN },
  { id: 'passage', name: 'Открытый проём', tools: ['opening', 'passage'], cells: ALL_OWN },
  { id: 'gate', name: 'Ворота', tools: ['opening', 'gate'], cells: ALL_OWN },
  { id: 'skylight', name: 'Мансардное окно', tools: ['skylight'], cells: ALL_OWN },
  { id: 'stairs', name: 'Прямая лестница', tools: ['stairs', 'straight'], cells: { ...ALL_OWN, create: STAIRS } },
  { id: 'spiral', name: 'Винтовая лестница', tools: ['stairs', 'spiral'], cells: { ...ALL_OWN, create: STAIRS } },
  { id: 'shape', name: 'Прямоугольник и овал', tools: ['shapes', 'rect', 'ellipse'], kinds: ['rect', 'ellipse'], cells: { ...ALL_OWN, create: SHAPES } },
  { id: 'line', name: 'Линия', tools: ['shapes', 'line'], kinds: ['line'], cells: { ...ALL_OWN, create: SHAPES } },
  { id: 'text', name: 'Текст', tools: ['text'], kinds: ['text'], cells: { ...ALL_OWN, create: decor('a text with a live Home Assistant value is placed and shows the value') } },
  { id: 'image', name: 'Своя картинка', tools: ['image'], kinds: ['image'], cells: { ...ALL_OWN, create: decor('an uploaded image is placed on the plan and served back after a reload') } },
  { id: 'furniture', name: 'Мебель', tools: ['furniture'], kinds: ['furniture', 'path'], cells: { ...ALL_OWN, create: decor('a sofa from the furniture palette is placed and kept') } },
  { id: 'model', name: 'Своя 3D-модель', tools: ['model3d'], kinds: ['model3d'], cells: ALL_OWN },
  { id: 'backdrop', name: 'Подложка', tools: ['backdrop'],
    cells: { ...ALL_OWN, move: decor('the backdrop image of a space is moved in its own tool') } },
  { id: 'device', name: 'Устройство', tools: ['add-device'],
    cells: { create: by('first-run/house-journey.admin.spec.mjs', 'a home is built from an empty space and survives undo, optimize and a reload'), move: DEVICE,
      change: by('editor-devices.admin.spec.mjs', 'the Properties panel changes the size of the selected device'), delete: DEVICE, undo: DEVICE } },
  { id: 'strip', name: 'LED-лента', tools: ['led-strip'], cells: ALL_OWN,
    more: { 'copy': by('device-height-132.admin.spec.mjs', '#132 copying a raised LED strip preserves its independent form and undoes both saved records') } },
];
/** Tools that make no object of their own. */
export const OTHER_TOOLS = {
  select: 'выбор, есть в каждой проверке', erase: 'ластик: удаляет те же объекты фона, отдельно не проверяется',
  'device-magnets': 'editor-devices', 'device-inbox': 'список устройств', 'icon-rules': 'правила иконок',
};

export const ACTIONS_3D = { shown: 'Показано на своём месте', change: 'Правка видна в 3D', delete: 'Удалённое исчезло', click: 'Нажатие в 3D' };
const SAME = gap('отдельно не проверяется: 3D строится заново из того же плана, что и после правки');
const STILL = none('нажатие ничего не делает');
export const OBJECTS_3D = [
  { id: '3d walls', name: 'Стены, перегородка, колонна', cells: { shown: own, change: own, delete: SAME, click: STILL } },
  { id: '3d room', name: 'Комната', cells: { shown: by('actions/view-3d.spec.mjs', '3d walls · shown'), change: SAME, delete: SAME, click: own } },
  { id: '3d openings', name: 'Проёмы', cells: { shown: own, change: own, delete: SAME, click: gap('карточка двери по нажатию в 3D') } },
  { id: '3d skylight', name: 'Мансардное окно', cells: { shown: own, change: SAME, delete: SAME, click: STILL } },
  { id: '3d stairs', name: 'Лестницы', cells: { shown: own, change: own, delete: SAME, click: own } },
  { id: '3d furniture', name: 'Мебель', cells: { shown: own, change: own, delete: own, click: STILL } },
  { id: '3d model', name: 'Своя 3D-модель', cells: { shown: own, change: own, delete: own, click: STILL } },
  { id: '3d decor', name: 'Фигуры, линии, картинка', cells: { shown: own, change: SAME, delete: SAME, click: STILL } },
  { id: '3d backdrop', name: 'Подложка', cells: { shown: own, change: SAME, delete: SAME, click: STILL } },
  { id: '3d device', name: 'Устройство', cells: { shown: by('device-height-132.admin.spec.mjs', '#132 stored marker heights survive reload, preserve Flat and position clickable devices in eight 3D views'),
    change: by('device-height-132.admin.spec.mjs', '#132 stored marker heights survive reload, preserve Flat and position clickable devices in eight 3D views'), delete: SAME, click: own } },
  { id: '3d strip', name: 'LED-лента', cells: { shown: own, change: own, delete: SAME, click: gap('свет ленты по нажатию в 3D') } },
];
/** The 3D view itself. */
export const VIEW_3D = [
  { title: '3d view · on and off', what: 'Кнопка 3D включает и выключает объём; меняется только эта настройка' },
  { title: '3d view · rotate and zoom', what: 'Поворот мышью и колесо меняют вид и ничего не меняют в плане' },
  { ...by('isometric-product.admin.spec.mjs', 'native 2.5D panel uses all camera sides and a read-only Flat editor round-trip').by, what: 'Все стороны камеры, переход в редактор и обратно' },
];

export const testOf = (object, action, cell) => cell.own ? `${object.id} · ${TITLES[action] ?? action}` : cell.by?.title;
