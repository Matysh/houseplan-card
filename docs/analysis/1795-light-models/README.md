# #1795: 3D-модель светильника как вид устройства

Изолированный прототип. Продукт, формат планов и каталог не меняются: правки лежат в `prototype.patch` и к `src/` не применены. Выводы и решения для владельца записаны в теле #1795.

## Повторить

База: `779b920281` (2.3.0-beta.1). Каталог 2026.12.22.1 берётся из коммита `ea27804d` ветки `furniture-catalog`: `specs.json`, `manifest.json` и файлы `objects/` в одной папке, путь в `HP_LIGHT_CATALOG`.

```sh
npm ci --ignore-scripts
D=docs/analysis/1795-light-models
node $D/check-catalog.mjs $HP_LIGHT_CATALOG/specs.json $HP_LIGHT_CATALOG/manifest.json $HP_LIGHT_CATALOG/objects  # results-catalog
python $D/storage_scenarios.py $HP_LIGHT_CATALOG/manifest.json   # results-storage, нужен пакет voluptuous
git apply $D/prototype.patch
npx tsc -p tsconfig.test.json && node scripts/fix-test-build.mjs
npx rollup -c && node scripts/bundle-sync.mjs
node $D/transform.mjs      # results-transform
node $D/light.mjs          # results-light
node $D/interaction.mjs    # results-interaction
node $D/perf.mjs           # results-perf
node $D/frames.mjs frames  # кадры
git apply -R $D/prototype.patch
```

`HP_CHROME` задаёт браузер, по умолчанию `/opt/pw-browsers/chromium`.

## Что здесь

- `check-catalog.mjs`: 14 светильников, спецификация против манифеста и самих GLB.
- `storage_scenarios.py`: два способа хранить выбор. Каждая запись проходит настоящую серверную схему. Переходы, старые планы, старая вкладка, копия, удаление.
- `scene.mjs`: две комнаты с общей стеной и имитация Home Assistant. Личных данных нет.
- `transform.mjs`: формула пересчёта точек против матриц three.js для повёрнутых, отражённых и растянутых моделей.
- `light.mjs`: яркость пола в пяти точках. Собственная тень, луч, пропавшая модель, старый каталог.
- `interaction.mjs`: клики и касания, подтверждение, права, состояния, возврат значка, опущенные стены.
- `perf.mjs`: одни и те же устройства значками и моделями.
- `frames.mjs`, `frames/`: кадры.
- `prototype.patch`: правки карточки. Поле `light` каталога подставляет сцена, выпущенный каталог его не содержит.

## Чего проверка не покрывает

- Рисует программный WebGL в Chromium 159 без видеокарты, а не закреплённая в репозитории версия 151. Времена годятся только для сравнения строк между собой. На планшете и телефоне замеров не было.
- Правило «один активный вид» проверено отдельной функцией рядом с настоящей схемой, в сервер оно не встроено.
- Выбор вида задавался данными плана. Кнопок в диалоге, редактора и кнопки отмены в прототипе нет: отмена проверена возвратом прежнего документа.
- Управление с клавиатуры, долгое нажатие, контекстное меню, тревога и значение датчика на модели не сделаны.
- Угол луча 80° выбран для пробы, в спецификации каталога его нет.
- Кадр со скрытым светильником получен удалением значка со страницы.
