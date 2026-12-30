# Проверки Houseplan: технический справочник

Когда и что запускать, определяет только [PROCESS.md](../PROCESS.md).
Здесь описаны типы проверок, их входы и границы результата. Локальный и
резервный запуск используют общие определения наборов из `process-next/`.
**Для чистой документации нет прогонов, сборок, линтеров и валидаторов.**

## Какие проверки существуют

| Семейство | Что наблюдает | Что требуется |
|---|---|---|
| Node unit (`test/*.test.mjs`) | Логику, геометрию, преобразования, модели и отдельные механизмы | Node из `.nvmrc`; для импортов из `test-build/` — подготовка модулей |
| Backend (`tests_backend/`) | Валидацию, хранение, права, API, миграции и lifecycle интеграции | Python из `.python-version`, зависимости backend; HA harness для интеграционных случаев |
| Browser smoke (`demo/smoke_*.mjs`) | Ввод, DOM, переходы, рендер и взаимодействие компонентов | Собранный frontend, demo fixture, закреплённый Playwright/Chromium |
| Golden (`demo/golden/`) | Кадр и его семантические условия относительно принятого эталона | Те же входы сцены и среда рендера; осмысленный эталон |
| HA E2E | Установку, открытие, сохранение, права, команды и обновление в настоящем HA | Отдельный HA E2E checkout, доступное тестовое окружение, пакет кандидата |
| Размеры и производительность | Размер доставляемых частей и время заданных пользовательских действий | Сопоставимая сборка, фиксированная сцена и одинаковые условия замера |
| Покрытие | Какие участки кода исполнялись во время тестов | Инструментирование запланированного прогона; само по себе не доказывает корректность |
| Мутации | Способен ли тест заметить конкретную искусственно внесённую поломку | Отдельная фоновая среда и явная часть реестра |
| Обвязка (`process-next/test/` и адресные tooling-тесты) | Запуск, очередь, сохранение результатов и доставку | Среда затронутого механизма; не полный набор продукта |

Один параметризованный сценарий может выполнять несколько тест-кейсов.
Число файлов, сценариев и реально исполненных кейсов — разные величины.
Актуальный состав находится в [каталоге](../process-next/catalog/README.md),
`process-next/catalog/inventory.json` и `selections.mjs`; исторические счётчики
в документах не являются квотой или основанием для запуска.

## Окружение и запуск

[DEVELOPMENT.md](DEVELOPMENT.md) содержит установку зависимостей и устройство
артефактов. Основной путь — Ubuntu WSL/Linux; резерв GitHub использует тот же
описанный набор. Windows подходит для редактирования и совместимых отдельных
инструментов, но снимок другой ОС или другой версии Chromium не считается
эквивалентным эталону Linux. Подмена браузера или расширение допуска не лечит
ошибку окружения.

MDI picker проверяется также в мобильном WebKit из закреплённого Playwright.
Подготовленный WSL и чистый CI для продуктовых browser-проверок используют
`node node_modules/playwright/cli.js install --with-deps chromium webkit`.
Fallback/background устанавливают оба движка; companion HA E2E сохраняет свой
Chromium-набор. Эмуляция WebKit не означает проверку физического Safari.

Выборка задаётся запускателю, например:

```bash
node process-next/cli.mjs plan --event task --issue 9999 --track show --layer product --area-test test/version-recovery.test.mjs
node process-next/cli.mjs run --event task --issue 9999 --track show --layer product --area-test test/version-recovery.test.mjs
node process-next/cli.mjs status --run-id ID
```

Это пример интерфейса запускателя, не требование запускать его при
чтении или правке документации. Порядок допуска задачи и передачи на ревью —
в PROCESS.md. Новое изменение теста или запускаемого инструмента является
изменением этого механизма, а не чистой документацией.

Для backend нужен `python3` из подготовленного окружения и
`tests_backend/requirements.txt` вместе с `pytest-cov`. Без HA зависимостей
`tests_backend/conftest.py` исключает `test_ha_*.py` из collection: такой зелёный
pytest **не означает прохождения HA-набора**. Backend runner
проверяет доступность harness до запуска. Он сохраняет coverage XML вместе с
запланированными backend-тестами; порог используется только перед stable.
Частичный локальный backend-набор задачи выполняется без сбора coverage.

Запускатель готовит сборку/`test-build/` один раз для зависимых шагов. Не нужно
добавлять вокруг него старый `local:gate`, полный `npm test` или второй CI.
Сборка уже содержит TypeScript-проверку. S7 не запускает тесты и механику.

## Что делает тест осмысленным

Наблюдаем поведение, а не повторяем реализацию в ассерте. Наличие класса или
DOM-узла полезно для диагностики, но само не доказывает отрисовку, доступность
действия или сохранение данных. Фикстура должна содержать защищаемые слои:
тест света без достижимого окна или кадр пустой сцены не проверяют нужный эффект.

Golden-сцена содержит семантические условия, чтобы пустой или неверный кадр не
стал хорошим эталоном лишь потому, что совпал с другим пустым кадром. Обычные
отрицательные входы проверяют неизменённую реализацию. Мутационная оценка её
чувствительности живёт отдельно в фоне; регистрация мутанта и успешный обычный
тест не являются доказательством его поимки.

Нулевой выбранный набор, совпадение `--test-name-pattern` без выполненных кейсов,
ошибка сборки/collection, недоступный браузер, timeout и отмена не обозначаются
успехом продукта. Отчёт сохраняет причину и фактический результат. После
исправления повторяют упавшие и связанную группу по правилам PROCESS.md, не
теряя первоначальные отказы.
Красные проверки полного прогона разбирают по [отдельной инструкции](process/STABLE-AUDIT.md).

## Браузерный фасад и пользовательский путь

`demo/helpers/hp-test.mjs` устанавливает `window.__hpTest` в тестовый harness,
но не в продуктовый bundle. Смок входит через реальный UI, события HA и
контрактные селекторы из `docs/data-hp-contract.json`. Присваивание приватному
полю вместо нажатия кнопки скрывает дефекты самого пользовательского пути.
Приватное чтение может помочь ассертам, но не заменяет наблюдение результата.

| Метод фасада | Действие |
|---|---|
| `setMode`, `setTool`, `switchSpace` | Нажимает режим, инструмент или пространство |
| `openRoomEdit`, `openMarkerDialog`, `openSpaceDialog` | Открывает редактор через соответствующий контрол |
| `input`, `close` | Вводит значение и завершает диалог через UI |
| `setServerConfig`, `setLayout` | Доставляет серверное событие и ждёт принятия ревизии |
| `waitForWrites` | Наблюдает завершение настоящих очередей записи, ничего не сбрасывая |
| `settled`, `toast`, `waitForToastClear` | Дожидается рендера и наблюдает пользовательские уведомления |

После перезагрузки страницы фасад устанавливается заново через
`installHpTestOnPage(page)`. `setServerConfig`/`setLayout` моделируют изменение
на сервере; несохранённый пользовательский draft вводят через UI. Перед заменой
серверного снимка после редактирования дожидаются `waitForWrites()`, а после
принятия config — повторно перед layout. Fixtures соблюдают `expected_rev` и
ответ `conflict`; сброс очереди ради зелёного теста искажает поведение продукта.
`ha-dialog` не предоставляет фасаду публичного крестика из своего private
shadow root: для него доступны Escape и cancel.

## Визуальные кадры, E2E и измерения

Основная поверхность снимков — панель `/houseplan`; Lovelace имеет отдельную
небольшую выборку, Static остаётся read-only. Состав выбранных кадров задаёт
`process-next/catalog/golden-selection.mjs`; полный технический справочник —
[demo/golden/README.md](../demo/golden/README.md). Эталон принимается явно после
просмотра отличий, не автоматически после любого красного сравнения.

Статичный кадр не доказывает команды HA, сохранение после перезапуска,
обновление установленной версии или работу нативной оболочки HA. Это задачи
E2E. Отсутствие E2E checkout или окружения показывается как недоступная проверка,
а не заменяется demo-смоком. Данные для публичных материалов синтетические.

Размеры и время сравниваются на выпуске по PROCESS.md. Команды замера, сцены и
ограничения описаны в [demo/performance/README.md](../demo/performance/README.md).
Время headless-сценария не является измерением реального GPU пользователя;
небольшие отклонения не создают новую обязательную проверку каждой задачи.

## Что автоматический результат не обещает

Синтетический harness не доказывает поведение всех реальных HA установок,
мобильных WebView и GPU. Важны ограничения конкретного опыта: устройство,
версия браузера, настоящий touch, размер дома, параллельные клиенты. Ручные
наблюдения полезны для таких случаев, но этот справочник не вводит обязательный
ручной маршрут на каждую задачу или выпуск.

Продуктовые контракты сохранены в [ARCHITECTURE.md](ARCHITECTURE.md),
[CONFIG-COMPATIBILITY.md](CONFIG-COMPATIBILITY.md),
[TOUCH-SUPPORT.md](TOUCH-SUPPORT.md), [VACUUM.md](VACUUM.md) и других профильных
документах. Для конкретной правки выбирают проверку её поведения; перечень
упоминаний старого issue не превращают в список дополнительных гейтов.

Фоновые мутации и смысл их исходов:
[mutation-browser-guards.md](testing-notes/mutation-browser-guards.md).


## Центральная выборка S6 (#1239)

Состав задаёт PROCESS, данные — `process-next/lib/task-selection.mjs`, фактические команды — существующий catalog/runner. Просмотр всех активных типов: `node process-next/cli.mjs catalog`; снимок по конкретному diff: `plan --event task --track show --changed-file src/example.ts` (файл примера заменить реальным; удалённые пути допустимы). Читаемый план объясняет области/связи, причины, неизвестные cases/стоимость и явно отложенные дополнения. `--json` сохраняет машинный формат. `run` и `finish` исполняют эту же выборку; файлы не объединяются в меняющуюся по меткам команду. Адресные infrastructure unit проверяют механизм выбора на temp fixtures/подменённых исполнителях, не поднимая весь продукт, HA E2E или старые Validate.

### Mode transition witnesses (#1344)

`demo/smoke_mode_endpoints.mjs` retains the actual controller's settling RAF,
captures frame(to), then releases that same token and captures the first stable
stage. It uses the existing stage pixel policy, fixed time, actual card widths
1280/390, overlapping markers, and an accepted HA update during motion. It also
checks exact CSS endpoint writes, style/inert/effect cleanup and current marker
input roles. It creates no accepted baselines.

For #1483, `demo/smoke_mode_style_ownership.mjs` clears the viewport's SVG
promotion hint before the first mode RAF. Both directions must settle with
the target paper, room fill and Plan-only layers.

For #1484, `demo/smoke_mode_marker_camera.mjs` holds the first and settling
frames from native panel controls. It checks marker alignment on a cold Flat
entry and a rotated plan, and keeps the raised marker silhouette until the
projection swap. A side summary and the wide editors exercise the stage resize.

The room/opening transition witnesses inspect the effective alpha of both
retained endpoints. The opening fixture uses a fixed north-door point inside its
floor continuation; projection opacity is checked separately. They retain the
contact animation, reversal, color/alpha endpoint and no-overshoot assertions.

`demo/performance/mode-transition.mjs` is diagnostic: RAF samples are proxies.
Its numbers and part-build counts pass through the existing large-house report
and measurement/metrics path outside primary readiness. Addressed trace events
and actual endpoint captures provide presentation evidence; the smoke does not
add a cadence gate. Compare timings on the same browser/machine without another
benchmark or a test-build preparation running concurrently.

### WebGL 3D

Текущие адресные сценарии находятся в `demo/smoke_plan_3d_*.mjs`. В частности,
`smoke_plan_3d_live_camera.mjs` проверяет движение камеры живой сцены,
`smoke_plan_3d_marker_height.mjs` — высоту маркеров, а
`smoke_plan_3d_resume.mjs` — восстановление 3D. Для замеров см.
[справочник бенчмарков](../demo/performance/README.md).

<a id="кадры-колеса-25d-1485"></a>

### Исторические кадры колеса SVG 2.5D (#1485)

Ниже параметры прогона на SVG-рендерере до v2.0.0. Их результаты описывают
ту сборку. Имена нескольких диагностических файлов с `iso` по-прежнему есть
в дереве, но этот протокол не проверяет живую сцену WebGL.

`node demo/benchmark_iso_wheel_series.mjs` записывает три серии колеса с шагом
140 мс и отличает принятые события от попыток ввода. В отчёте есть записи
`viewBox`, публикации растров, изменения маркеров, точный коммит и длинные
кадры. По умолчанию окно 1920×1080 при DPR 1. `HP_WHEEL_SIZE=owner` выбирает
1408×952 при DPR 2. `HP_ISO_PAINT_REFERENCE` принимает корень отдельной
сборки для сравнения. Сопоставляйте её с кандидатом при одинаковом браузере,
размере окна и нагрузке. Старые материалы требуют явного разрешения стенда
на запуск с отличающимся бандлом.

Отдельный прогон с `HP_WHEEL_TRACE` сохраняет трассу по указанному пути.
Номер слоя SVG берётся из снимков LayerTree, по нему считаются RasterTask
между началом серии и точным коммитом. В отсутствие такого соответствия
счётчик остаётся `null`. Трасса влияет на время кадра, поэтому проценты
сравнения берите из прогона без неё.

[Сценарий `smoke_iso_raster_session.mjs underlay` в v1.86.1](https://github.com/Matysh/houseplan-card/blob/v1.86.1/demo/smoke_iso_raster_session.mjs) задерживал подготовку
кадра на секунду и проверяет комплементарные маски на пикселях. Варианты
`backdrop` и `fallback` проверяют план с изображением и доступность
векторного пути без createImageBitmap; `composition-fallback` — работу
без смешивания двух растров. Вариант
light меняет свет посреди колеса и проверяет возврат к растру после проявления.
`node demo/smoke_iso_raster_parity.mjs` сравнивает кадр с вектором в той же
камере при DPR 2, четырёх поворотах, двух темах и двух состояниях света.
Порог 0,5 % пикселей при разнице свыше восьми уровней в любом канале.
`node demo/smoke_iso_direct_input.mjs` отправляет события мыши и два
касания через браузер при приближении ×3. Он проверяет покрытие,
отсутствие записей `viewBox` внутри этих жестов и точный кадр после отпускания.
`HP_WHEEL_BROWSER` включает замер 2,5-секундных серий на видимом окне.
`HP_ISO_DIRECT_CAPTURE` задаёт папку для снимков удерживаемого и точного кадров.
Для замеров на видимом окне задайте `HP_WHEEL_HEADED=1` и
`HP_WHEEL_BROWSER` с путём к браузеру. Для пользовательского плана
`demo/performance/iso-live-camera-probe.js` записывает события и кадры без
изменения настроек.

Для контрольной галереи задайте `HP_WHEEL_BROWSER` и `HP_WHEEL_GALLERY`, затем
запустите `node demo/performance/iso-softness-gallery.mjs`. Скрипт сохраняет
пары с удержанным растром и точным кадром той же камеры. В том же
аппаратном профиле запустите `python demo/performance/iso-softness-check.py <каталог галереи>`
с Pillow. Он проверит среднюю ошибку RGB относительно точного кадра с
фиксированным гауссовым размытием. Параметры и исходные замеры описаны в
[отчёте #1485](https://github.com/Matysh/houseplan-card/blob/archive/materials/docs/evidence/1485-camera-performance.md).

<a id="длинный-зум-25d-у-края-1478"></a>

### Исторический длинный зум SVG 2.5D у края (#1478)

`node demo/benchmark_iso_edge_zoom.mjs` использует синтетический этаж iso-paint.
Оба направления используют 14 нативных шагов колеса у края, номинально через
140 мс. Отчёт различает отправленные события, события, доставленные браузером,
и конечную камеру. `HP_EDGE_WIDTH=3840` включает 4K.
При `HP_EDGE_REQUIRE_RASTER=1` длинная серия подтверждает минимум две
подмены растрового кадра и снятие временных поверхностей после остановки.

В отдельном прогоне `HP_EDGE_CAPTURE=1` управляет выпуском кадров Chromium
headless shell. PNG сопоставляется с каждым выпущенным изменившимся кадром.
Контроль скрывает кладку ровно на один кадр. После жеста выполняется точная
повторная отрисовка той же камеры и сравнивается с захваченными кадрами.
Съёмка PNG влияет на длительность. Замеры производительности берутся из
обычного прогона и трассы реального браузера. Эталоны этот стенд не меняет.
`HP_EDGE_GPU=1` добавляет `--enable-gpu` в управляемый Chromium. Для вывода об
аппаратном ускорении отдельно проверяется фактический GPU-рендерер.

На физическом GPU `HP_ISO_VECTORS=1` в `benchmark_iso_hardware.mjs` отключает
растровый кэш внутри синтетического стенда. Два последовательных запуска на
одной сборке и одном размере окна сравнивают отрисовку с кэшем и без него.

`node demo/benchmark_iso_light_fade.mjs` проверяет состав и независимость
двух SVG-кадров при переключении света, совместное движение с камерой и
приём последней цели во время затухания. При `HP_ISO_LIGHT_OUTPUT` сохраняются
исходный, промежуточный и итоговый кадры синтетического плана.


`node demo/benchmark_iso_hardware.mjs` запускает отдельное окно Chrome с
аппаратной композицией и синтетическим этажом. `HP_ISO_CHROME` указывает на
исполняемый файл Chrome. Размеры по умолчанию 1408×952 при DPR 2. Для
ноутбука используются `HP_ISO_HARDWARE_WIDTH=1157` и
`HP_ISO_HARDWARE_HEIGHT=999`. Отчёт записывает модель GPU, приближение,
отдаление и панораму со светом и без него. Частота в отчёте измеряется
по `requestAnimationFrame`. Число показанных кадров и память GPU
проверяются отдельно трассой и системными счётчиками.
