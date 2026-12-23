// tests/actions/README.md from tests/actions/matrix.mjs (houseplan-card#1922).
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIONS, ACTIONS_3D, OBJECTS, OBJECTS_3D, VIEW_3D } from '../tests/actions/matrix.mjs';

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
командой \`npm run actions:table\` — править таблицу нужно там.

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

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  writeFileSync(FILE, readme());
  console.log('tests/actions/README.md');
}
export const written = () => readFileSync(FILE, 'utf8');
