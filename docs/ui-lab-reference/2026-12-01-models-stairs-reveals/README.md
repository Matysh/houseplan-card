# UI Lab: модели, лестницы, откосы и настройки — 01.12.2026

Согласованный прототип для [#1644](https://github.com/Matysh/houseplan-card/issues/1644). База — v2.0.1-beta.2, `7c99bdd759aed6006f2fb95a2f44cea31d1009dc`. Текущие требования находятся в issue; [JOURNAL.md](JOURNAL.md) фиксирует решение владельца и наблюдаемое поведение.

Этот каталог — материалы для переноса, а не внесённая в продукт реализация. Патчи следует адаптировать к актуальному dev и проверить по PROCESS. Не заменять актуальные исходники целыми файлами вслепую.

## Состав

- `product-prototype.patch`: точные продуктовые изменения относительно базы, включая новый `src/lab-model-ambient.ts`.
- `lab-harness.patch`: независимые исправления локального UI Lab (GLB/blob, capabilities и идентичность сессии).
- `models.json`, `assets/*.glb`: синтетические стул, стол и стеллаж, без сторонних текстур.
- `prepare-reference.mjs`: создаёт локальную демонстрационную сцену на уже опубликованном default-plan с этими моделями и активным солнцем.
- `BASELINE.json`, `MANIFEST.json`, `VALIDATION.md`: версия, контрольные суммы и границы проверки.

Скриншоты частного плана, приватная конфигурация и пользовательский GLB не публикуются. Синтетическая сцена позволяет повторить поведение; она не объявляется побайтовым снимком пользовательской сессии или принятым golden.

## Восстановление на другом компьютере

В отдельном чистом checkout базы и с копией этого каталога:

```sh
git checkout 7c99bdd759aed6006f2fb95a2f44cea31d1009dc
git apply docs/ui-lab-reference/2026-12-01-models-stairs-reveals/product-prototype.patch
git apply docs/ui-lab-reference/2026-12-01-models-stairs-reveals/lab-harness.patch
npm ci
npm run build
node demo/ui-lab/prepare-ha.mjs
node docs/ui-lab-reference/2026-12-01-models-stairs-reveals/prepare-reference.mjs
node demo/ui-lab/server.mjs --port 8891 --fixture artifacts/ui-lab-1644/fixture.json --assets artifacts/ui-lab-1644/assets --theme demo/ui-lab/default-plan/theme.css
```

Команды предназначены для восстановления; при этой фиксации новый checkout и этот рецепт не запускались. Не переключать занятое рабочее дерево. Если HA cache уже есть, передать его через `--ha-cache`.

После запуска: Ground floor → 3D для затенения/откосов; редактор подложки → синтетические модели для ручки вращения; редактор плана → лестница → свойства; общие настройки и настройки пространства → длинный раздел для скролла. Прозрачность стены в рецепте 63%, акцент проёмов коричневый 60%, солнце азимут 117°, высота 40°, север 198°. Для сравнения «до» использовать отдельный checkout базы с теми же данными, камерой, темой и viewport.
