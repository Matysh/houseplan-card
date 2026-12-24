/**
 * What a finger does on a phone and which test does it (houseplan-card#1954).
 * A row names the test `phone · <title>`; `sizes: true` runs it upright and on
 * its side. `defect` is a filed one the test meets, `until` the last release that
 * has it. test/actions-matrix.test.mjs keeps the list honest; PHONE.md is made
 * from this file by `npm run actions:table`.
 */
const both = (title, what, defect, until) => ({ title, what, sizes: true, defect, until });
const one = (title, what, defect) => ({ title, what, defect });
export const PHONE = [
  { name: 'Просмотр', rows: [
    both('a light', 'Нажатие включает свет в Home Assistant, долгое нажатие открывает карточку и ничего не переключает, свет выключается из карточки'),
    both('the card of a device', 'Карточка устройства помещается на экран и закрывается, следующее нажатие срабатывает сразу'),
    both('another floor', 'Другой этаж и обратно, план вписан'),
    both('pinch, pan and double tap', 'Щипок (и поверх устройств), сдвиг, двойной тап и возврат'),
    both('3d', '3D: щипок с правильной чувствительностью (#1775), сдвиг двумя пальцами, поворот одним, двойной тап, нажатие на устройство', 1956, 'v2.2.0-beta.7'),
    one('turned in the hand', 'Поворот телефона: план вписан, карточка остаётся открытой'),
  ] },
  { name: 'Шапка и диалоги', rows: [
    both('the header', 'Кнопки шапки и её меню на экране, по размеру пальца, страница не прокручивается вбок'),
    both('dialogs of the header', 'Настройки пространства, общие, сводки, печать, помощь, новое пространство: всё достижимо, кнопки видны без прокрутки'),
  ] },
  { name: 'Редакторы', rows: [
    both('draw a room', 'Нарисовать комнату по точкам и назвать её'),
    both('put a door', 'Поставить дверь'),
    both('move a door', 'Переместить дверь'),
    both('delete a door', 'Удалить дверь быстрым действием'),
    both('put furniture', 'Поставить мебель из каталога'),
    both('move furniture', 'Переместить мебель'),
    both('change a number', 'Изменить число в «Свойствах», пока клавиатура занимает низ экрана, и сохранить'),
    both('add a device', 'Добавить устройство'),
    both('move a device', 'Переместить устройство'),
    both('quick actions', 'Быстрые действия на экране, по размеру пальца, не закрывают предмет', 1963, 'v2.2.0-beta.7'),
    both('a tap only selects', 'Касание выделяет предмет и не нажимает кнопку, которая появилась под пальцем', 1965, 'v2.2.0-beta.8'),
    both('look around with a tool', 'Щипок и сдвиг посреди рисования стен ничего не меняют, стена продолжается'),
    both('look around with a selection', 'Щипок и сдвиг при выделенной мебели ничего не меняют', 1955, 'v2.2.0-beta.7'),
    both('a pinch that begins on an object', 'Щипок, начатый на объекте, не двигает его', 1962, 'v2.2.0-beta.7'),
    one('an edit survives a turn of the phone', 'Поворот телефона сохраняет введённое число и выделение'),
  ] },
  { name: 'iPhone (WebKit)', rows: [
    both('iphone, view', 'Свет, карточка устройства, другой этаж', 1964, 'v2.2.0-beta.7'),
    both('iphone, dialogs', 'Те же диалоги шапки'),
    one('iphone, 3d', '3D включается, нажатие на устройство открывает карточку'),
    one('iphone, change a number', 'Число в «Свойствах» сохраняется и переживает поворот телефона'),
  ] },
];
export const PHONE_GAPS = [
  'щипок, сдвиг и долгое нажатие в WebKit: Playwright подаёт касание двумя пальцами только в Chromium',
  'настоящая экранная клавиатура, вырез экрана и приложение Home Assistant: эмуляция их не показывает, экран под клавиатурой заменяет уменьшенное окно',
  'лестницы, колонны, окна, фигуры, текст, картинки, свои 3D-модели, LED-ленты и подложка пальцем: на касаниях редакторы работают по мере возможности, проверены только частые правки',
  'киоск пальцем: его проверяет `tests/panel-kiosk.mobile.spec.mjs`',
];
export const phoneTitles = () => PHONE.flatMap(({ rows }) => rows.flatMap(({ title, sizes }) => (sizes ? ['upright', 'sideways'].map((size) => `phone · ${title} · ${size}`) : [`phone · ${title}`])));
