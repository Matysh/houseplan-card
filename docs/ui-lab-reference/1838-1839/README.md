# Лента на лестничном спуске · UI Lab

Согласованный визуальный прототип [#1838](https://github.com/Matysh/houseplan-card/issues/1838) и [#1839](https://github.com/Matysh/houseplan-card/issues/1839). Обе задачи используют [одну синтетическую сцену](../../../demo/ui-lab/steps.json). Снимок основан на `dev` в коммите `67fb80f799293e54c7e3ff30f47e1bc516f9c477` (2.2.0-beta.3). Ветка служит для воспроизведения и сравнения. Продуктовые изменения выполняются в рамках соответствующих задач.

| Задача | Что сравнивать | Материалы |
| --- | --- | --- |
| [#1838](1838.md) | Выбор узла, высота, выбор поверх лестницы, цилиндр Ø 2 см и освещение | [Свойства](frames/1838-node.png) · [Узкое окно](frames/1838-compact.png) |
| [#1839](1839.md) | Укороченный проём, отметка на плане и перекрытие нижних ступеней | [Свойства](frames/1839-opening.png) · [Диалог](frames/1839-dialog.png) |

### Общая сцена в 3D

![Перила и проём с физическими тенями LED](frames/3d-shadows.png)

<details><summary>Тот же ракурс с отключёнными картами теней LED</summary>

![Контрольный кадр](frames/3d-comparison.png)

</details>

Геометрия, освещение и камера в паре одинаковы. Сравнить тень поручня на площадке, свет за стойками и у ступеней. Тонкие линии скрытой части марша за габаритами пола на этих кадрах исключены из эталона, см. [#1839](1839.md).

### Запуск из отдельной копии

Понадобятся Git и Node.js 22. Ветки с продуктовой реализацией для запуска не нужны. Команда подготовки скачивает закреплённые ресурсы HA и мебели. Подключение к домашней инсталляции не требуется.

```sh
git clone --branch codex/ui-lab-1838-1839 --single-branch https://github.com/Matysh/houseplan-card.git lab-1838-1839
cd lab-1838-1839
npm ci --ignore-scripts
npm run ui-lab:prepare
node node_modules/rollup/dist/bin/rollup -c
node demo/ui-lab/server.mjs --port 8891 --fixture demo/ui-lab/steps.json --theme demo/ui-lab/default-plan/theme.css --assets demo/ui-lab/default-plan/assets --overrides demo/ui-lab/overrides
```

Открыть в новом профиле браузера, чтобы видеть исходную сцену. При наличии локальных правок сохраняется состояние браузера.

| Путь на http://127.0.0.1:8891 | Режим |
| --- | --- |
| `/HousePlan` | 3D с тенями |
| `/HousePlan?ledShadows=off` | Контрольный кадр без применения карт глубины LED |
| `/HousePlan?preview=1838` | Третий узел, −25 см |
| `/HousePlan?preview=1839` | Лестница с проёмом 300 см |

Ширина окна 1440 px показывает панель свойств. При 820 px видны компактное поле или полный диалог. Для повторной генерации шести PNG после сборки выполнить `npx playwright install chromium` и `node docs/ui-lab-reference/1838-1839/capture.mjs` в корне копии. [Генератор](capture.mjs) использует отдельный локальный сервер, перезаписывает кадры в своей папке и не обращается к пользовательской сессии.

### Ориентиры в исходниках

- Общие поля и изменения свойств — [каталог](../../../src/editors/properties/catalog.ts), [редактор](../../../src/editors/properties/editor.ts), [изменения](../../../src/editors/properties/patch.ts).
- #1838 — [выбор узлов](../../../src/led-strip-editor.ts), [высоты](../../../src/led-strip-runtime.ts), [выбор в 3D](../../../src/plan-3d-host.ts), [обработка на плане](../../../src/houseplan-card.ts), [освещение](../../../src/plan-3d-light-field.ts), [карты теней](../../../src/plan-3d-physical-shadows.ts).
- #1839 — [границы проёма](../../../src/stairs.ts), [диалог](../../../src/stairs-editor.ts), [пунктир](../../../src/stairs-symbol.ts), [геометрия](../../../src/stairs-volume.ts).
- [Сборка 3D-сцены](../../../src/plan-3d-world.ts) общая. Поля `heights_cm` и `opening_cm` иллюстрируют хранение данных в прототипе. Формат и совместимость интеграции требуют продуктовой проверки. [Журнал](../../../JOURNAL.md) описывает параметры стенда.
