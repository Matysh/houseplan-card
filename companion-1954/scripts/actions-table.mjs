// tests/actions/README.md from tests/actions/matrix.mjs (houseplan-card#1922).
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIONS, ACTIONS_3D, OBJECTS, OBJECTS_3D, VIEW_3D } from '../tests/actions/matrix.mjs';
import { PHONE, PHONE_GAPS } from '../tests/actions/phone-matrix.mjs';
import { AFTER, FITTED, GESTURES, PLACES, STATES, TOOLS } from '../tests/actions/camera-matrix.mjs';

const FILE = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'tests/actions/README.md');

export function readme() {
  const notes = [];
  const note = (text) => { if (!notes.includes(text)) notes.push(text); return notes.indexOf(text) + 1; };
  const cell = (c) => c.own ? '✅' : c.by ? `✅ ${note(`Проверяет \`${c.by.file}\` — «${c.by.title}».`)}`
    : c.none ? `— ${note(`Не применимо: ${c.none}.`)}` : `⚠️ ${note(`Не проверяется: ${c.gap}.`)}`;
  const table = (columns, rows) => [`| Объект | ${Object.values(columns).join(' | ')} |`, `|---|${Object.keys(columns).map(() => '---').join('|')}|`,
    ...rows.map((row) => `| ${row.name} | ${Object.keys(columns).map((key) => cell(row.cells[key])).join(' | ')} |`)].join('\n');
  const flat = table(ACTIONS, OBJECTS);
  const more = OBJECTS.flatMap((row) => Object.entries(row.more ?? {}).map(([title, c]) => `- ${row.name}, \`${title}\`: ${cell(c)}`));
  const volume = table(ACTIONS_3D, OBJECTS_3D);
  const open = OBJECTS.flatMap((row) => row.gaps ?? []);
  return `# Объект × действие

Короткие проверки: один объект, одно действие мышью и клавиатурой в настоящем Home Assistant
([houseplan-card#1922](https://github.com/Matysh/houseplan-card/issues/1922)). Файл собран из \`matrix.mjs\`
командой \`npm run actions:table\` — править таблицу нужно там. Зум, сдвиг и вращение — в [CAMERA.md](CAMERA.md), телефон — в [PHONE.md](PHONE.md).

- Перед каждой проверкой план возвращается к одной и той же квартире (\`tests/lib/actions-flat.mjs\`), поэтому каждая запускается отдельно и в любом порядке.
- Сверяется весь сохранённый план по объектам, в сантиметрах: изменилось только названное. Затем страница перезагружается, и план тот же.
- «Отменить и вернуть» сверяет документ целиком, а не отдельные числа.
- Кадры сравниваются с принятыми; отличие показывают, но проверку оно не роняет.

✅ — проверка есть, без номера она в этой папке. — — такого действия нет. ⚠️ — пробел.

## На плане

${flat}

Кроме этого:

${more.join('\n')}

Открытые вопросы:

${open.map((text) => `- ⚠️ ${text}`).join('\n')}

## В 3D

Точки берутся в сантиметрах плана: луч сверху говорит, что стоит в этой точке и на какой высоте. Цвет — со снимка экрана.

${volume}

${VIEW_3D.map((v) => `- ${v.what}: ✅ ${v.file ? `\`${v.file}\` — ` : ''}«${v.title}»`).join('\n')}

## Примечания

${notes.map((text, i) => `${i + 1}. ${text}`).join('\n')}

## Запуск

\`\`\`
npm run seed -- --variant=empty && npm run houseplan -- --ref=dev && npm run ha:up
npx playwright test --project=actions                       # вся таблица
npx playwright test --project=actions -g "door · move"      # одна клетка
\`\`\`

House Plan старше 2.2.0-beta.6 эти проверки пропускают: жесты написаны для новых редакторов.
`;
}

const CAMERA = resolve(dirname(FILE), 'CAMERA.md');
/** CAMERA.md from camera-matrix.mjs (houseplan-card#1953). */
export function cameraReadme() {
  const notes = [];
  const note = (text) => { if (!notes.includes(text)) notes.push(text); return notes.indexOf(text) + 1; };
  const defect = (issue) => `[#${issue}](https://github.com/Matysh/houseplan-card/issues/${issue})`;
  const cell = (c) => (Array.isArray(c) ? c : [c]).map((one) => typeof one === 'string' ? `✅ ${note(`\`camera ${one}\``)}`
    : one.known && one.until ? `✅ ${note(`\`camera ${one.title}\`. До ${one.until} включительно ловит ${defect(one.known)}`)}`
    : one.known ? `🐞 ${defect(one.known)}` : one.by ? `✅ ${note(`\`${one.by.file}\` — «${one.by.title}»`)}`
      : one.none ? `— ${note(`Не применимо: ${one.none}.`)}` : `⚠️ ${note(`Не проверяется: ${one.gap}.`)}`).join(', ').replace(/, ✅ /g, ', ');
  const table = (first, columns, rows) => [`| ${first} | ${Object.values(columns).join(' | ')} |`, `|---|${Object.keys(columns).map(() => '---').join('|')}|`,
    ...rows.map((row) => `| ${row.name} | ${Object.keys(columns).map((key) => cell(row.cells[key])).join(' | ')} |`)].join('\n');
  const list = (rows) => rows.map(([what, c]) => `- ${what}: ${cell(c)}`).join('\n');
  const [places, tools, fitted, after] = [table('Где', GESTURES, PLACES), table('Инструмент', STATES, TOOLS), list(FITTED), list(AFTER)];
  return `# Камера: зум, сдвиг и вращение

Как смотрят на план в просмотре, 3D и редакторах
([houseplan-card#1953](https://github.com/Matysh/houseplan-card/issues/1953)). Файл собран из \`camera-matrix.mjs\`
командой \`npm run actions:table\` — править таблицу нужно там. Квартира та же, что в [README](README.md).

После каждого жеста сверяется картинка: точка под курсором осталась под ним, при сдвиге план прошёл
ровно столько же, сколько рука, значок лампы стоит на своём месте плана. План в данных не меняется.

✅ — проверка есть, номер ведёт к её названию. — — такого нет. ⚠️ — пробел. 🐞 — проверка есть и ловит
заведённую ошибку. Такая проверка обёрнута в \`known(…)\`: прогон остаётся зелёным, а ошибка видна в отчёте.
Задача, которая исправляет ошибку, указывает в \`until\` последний выпуск с ней: новее проверка работает всерьёз.

## Где и чем

${places}

## Редакторы: посреди работы

С каждым инструментом план приближают, сдвигают и отдаляют. Инструмент, введённые числа и начатое действие
остаются, ничего не сохраняется. Затем действие завершают там, где объект виден теперь, и сверяют сантиметры
в сохранённом плане. Часть проверок идёт на повёрнутом плане. Где инструмент сам забирает нажатие (фигуры,
текст, лестницы), план двигают только колесом.

${tools}

## План виден и вписан

${fitted}

## После камеры

${after}

## Примечания

${notes.map((text, i) => `${i + 1}. ${text}`).join('\n')}
`;
}
export const cameraWritten = () => readFileSync(CAMERA, 'utf8');

const PHONES = resolve(dirname(FILE), 'PHONE.md');
/** PHONE.md from phone-matrix.mjs (houseplan-card#1954). */
export function phoneReadme() {
  const section = ({ name, rows }) => `## ${name}\n\n| Что | Проверка \`phone · …\` | Положение |\n|---|---|---|\n${rows.map((r) =>
    `| ${r.what} | ${r.defect && !r.until ? `🐞 [#${r.defect}](https://github.com/Matysh/houseplan-card/issues/${r.defect}) ` : ''}${r.title}${r.until ? `. До ${r.until} включительно ловит [#${r.defect}](https://github.com/Matysh/houseplan-card/issues/${r.defect})` : ''} | ${r.sizes ? 'оба' : 'одно или поворот'} |`).join('\n')}`;
  return `# Телефон: действия пальцем

Основные действия на экране телефона в настоящем Home Assistant
([houseplan-card#1954](https://github.com/Matysh/houseplan-card/issues/1954)). Файл собран из \`phone-matrix.mjs\`
командой \`npm run actions:table\` — править список нужно там. Квартира та же, что в [README](README.md).

- Всё делается касаниями. Нажатие мыши в любом месте проверки роняет её.
- Два положения: вертикально, 390 × 780, и лёжа, 844 × 390.
- Правка сверяется по всему сохранённому плану и после перезагрузки, просмотр не меняет в плане ничего.
- Просмотр на касаниях обещан полностью, редакторы — по мере возможности (\`docs/TOUCH-SUPPORT.md\` в houseplan-card).
  Поэтому в редакторах проверены частые правки и главное обещание: просмотр плана пальцами не меняет сам план.

🐞 — проверка ловит заведённую ошибку и обёрнута в \`known(…)\`: прогон остаётся зелёным, ошибка видна в отчёте.

${PHONE.map(section).join('\n\n')}

## Не проверяется

${PHONE_GAPS.map((text) => `- ${text}`).join('\n')}
`;
}
export const phoneWritten = () => readFileSync(PHONES, 'utf8');

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  writeFileSync(FILE, readme());
  writeFileSync(CAMERA, cameraReadme());
  writeFileSync(PHONES, phoneReadme());
  console.log('tests/actions/README.md, CAMERA.md, PHONE.md');
}
export const written = () => readFileSync(FILE, 'utf8');
