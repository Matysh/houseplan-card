# Объект × действие

Короткие проверки: один объект, одно действие мышью и клавиатурой в настоящем Home Assistant
([houseplan-card#1922](https://github.com/Matysh/houseplan-card/issues/1922)). Файл собран из `matrix.mjs`
командой `npm run actions:table` — править таблицу нужно там.

- Перед каждой проверкой план возвращается к одной и той же квартире (`tests/lib/actions-flat.mjs`), поэтому каждая запускается отдельно и в любом порядке.
- Сверяется весь сохранённый план по объектам, в сантиметрах: изменилось только названное. Затем страница перезагружается, и план тот же.
- «Отменить и вернуть» сверяет документ целиком, а не отдельные числа.
- Кадры сравниваются с принятыми; отличие показывают, но проверку оно не роняет.

✅ — проверка есть, без номера она в этой папке. — — такого действия нет. ⚠️ — пробел.

## На плане

| Объект | Создать | Переместить | Изменить | Удалить | Отменить и вернуть |
|---|---|---|---|---|---|
| Комната | ✅ 1 | — 2 | ✅ 3 | ✅ 4 | ✅ |
| Стена комнаты | ✅ 1 | ✅ 3 | ✅ | — 5 | ✅ |
| Узел стены | — 6 | ✅ 7 | — 8 | ✅ | ✅ 9 |
| Перегородка | ✅ | ✅ | ✅ | ✅ | ✅ |
| Колонна | ✅ | ✅ | ✅ | ✅ | ✅ |
| Дверь | ✅ | ✅ | ✅ | ✅ | ✅ |
| Окно | ✅ | ✅ | ✅ | ✅ | ✅ |
| Открытый проём | ✅ | ✅ | ✅ | ✅ | ✅ |
| Ворота | ✅ | ✅ | ✅ | ✅ | ✅ |
| Мансардное окно | ✅ | ✅ | ✅ | ✅ | ✅ |
| Прямая лестница | ✅ 10 | ✅ | ✅ | ✅ | ✅ |
| Винтовая лестница | ✅ 10 | ✅ | ✅ | ✅ | ✅ |
| Прямоугольник и овал | ✅ 11 | ✅ | ✅ | ✅ | ✅ |
| Линия | ✅ 11 | ✅ | ✅ | ✅ | ✅ |
| Текст | ✅ 12 | ✅ | ✅ | ✅ | ✅ |
| Своя картинка | ✅ 13 | ✅ | ✅ | ✅ | ✅ |
| Мебель | ✅ 14 | ✅ | ✅ | ✅ | ✅ |
| Своя 3D-модель | ✅ | ✅ | ✅ | ✅ | ✅ |
| Подложка | ✅ | ✅ 15 | ✅ | ✅ | ✅ |
| Устройство | ✅ 16 | ✅ 17 | ✅ 18 | ✅ 17 | ✅ 17 |
| LED-лента | ✅ | ✅ | ✅ | ✅ | ✅ |

Кроме этого:

- Комната, `merge`: ✅
- Комната, `delete with walls`: ✅
- Комната, `split`: ✅ 19
- LED-лента, `copy`: ✅ 20

Открытые вопросы:

- ⚠️ Объединение комнат, когда в общей стене есть дверь: дверь остаётся на плане висеть без стены. Нужно решение, как должно быть.

## В 3D

Точки берутся в сантиметрах плана: луч сверху говорит, что стоит в этой точке и на какой высоте. Цвет — со снимка экрана.

| Объект | Показано на своём месте | Правка видна в 3D | Удалённое исчезло | Нажатие в 3D |
|---|---|---|---|---|
| Стены, перегородка, колонна | ✅ | ✅ | ⚠️ 21 | — 22 |
| Комната | ✅ 23 | ⚠️ 21 | ⚠️ 21 | ✅ |
| Проёмы | ✅ | ✅ | ⚠️ 21 | ⚠️ 24 |
| Мансардное окно | ✅ | ⚠️ 21 | ⚠️ 21 | — 22 |
| Лестницы | ✅ | ✅ | ⚠️ 21 | ✅ |
| Мебель | ✅ | ✅ | ✅ | — 22 |
| Своя 3D-модель | ✅ | ✅ | ✅ | — 22 |
| Фигуры, линии, картинка | ✅ | ⚠️ 21 | ⚠️ 21 | — 22 |
| Подложка | ✅ | ⚠️ 21 | ⚠️ 21 | — 22 |
| Устройство | ✅ 25 | ✅ 25 | ⚠️ 21 | ✅ |
| LED-лента | ✅ | ✅ | ⚠️ 21 | ⚠️ 26 |

- Кнопка 3D включает и выключает объём; меняется только эта настройка: ✅ «3d view · on and off»
- Поворот мышью и колесо меняют вид и ничего не меняют в плане: ✅ «3d view · rotate and zoom»
- Все стороны камеры, переход в редактор и обратно: ✅ `tests/isometric-product.admin.spec.mjs` — «native 2.5D panel uses all camera sides and a read-only Flat editor round-trip»

## Примечания

1. Проверяет `tests/editor-plan.admin.spec.mjs` — «walls drawn into a closed contour become a saved room».
2. Не применимо: комнату целиком не двигают, тянут её стену.
3. Проверяет `tests/editor-plan.admin.spec.mjs` — «a room is resized by dragging its wall».
4. Проверяет `tests/editor-plan.admin.spec.mjs` — «a room deleted with its walls kept is created again in the same walls».
5. Не применимо: отдельно не удаляется, уходит вместе с комнатой.
6. Не применимо: появляется вместе со стеной.
7. Проверяет `tests/editor-plan.admin.spec.mjs` — «a wall node is dragged to a new point».
8. Не применимо: у узла нет свойств.
9. Проверяет `tests/node-save.admin.spec.mjs` — «ordinary node save and independent merge wait for real ACK and retain exact history across spaces».
10. Проверяет `tests/beta185.admin.spec.mjs` — «Straight and Spiral hover have one owner, no write, native cancellation and durable placement».
11. Проверяет `tests/editor-decor.admin.spec.mjs` — «a rectangle, an oval and a line are drawn and kept».
12. Проверяет `tests/editor-decor.admin.spec.mjs` — «a text with a live Home Assistant value is placed and shows the value».
13. Проверяет `tests/editor-decor.admin.spec.mjs` — «an uploaded image is placed on the plan and served back after a reload».
14. Проверяет `tests/editor-decor.admin.spec.mjs` — «a sofa from the furniture palette is placed and kept».
15. Проверяет `tests/editor-decor.admin.spec.mjs` — «the backdrop image of a space is moved in its own tool».
16. Проверяет `tests/first-run/house-journey.admin.spec.mjs` — «a home is built from an empty space and survives undo, optimize and a reload».
17. Проверяет `tests/editor-devices.admin.spec.mjs` — «a device is moved with undo and redo, renamed and copied, and the plan keeps it».
18. Проверяет `tests/editor-devices.admin.spec.mjs` — «the Properties panel changes the size of the selected device».
19. Проверяет `tests/regressions-beta4.admin.spec.mjs` — «#1279 classic Split has one physical divider and exact all-wall thickness history».
20. Проверяет `tests/device-height-132.admin.spec.mjs` — «#132 copying a raised LED strip preserves its independent form and undoes both saved records».
21. Не проверяется: отдельно не проверяется: 3D строится заново из того же плана, что и после правки.
22. Не применимо: нажатие ничего не делает.
23. Проверяет `tests/actions/view-3d.spec.mjs` — «3d walls · shown».
24. Не проверяется: карточка двери по нажатию в 3D.
25. Проверяет `tests/device-height-132.admin.spec.mjs` — «#132 stored marker heights survive reload, preserve Flat and position clickable devices in eight 3D views».
26. Не проверяется: свет ленты по нажатию в 3D.

## Запуск

```
npm run seed -- --variant=empty && npm run houseplan -- --ref=dev && npm run ha:up
npx playwright test --project=actions                       # вся таблица
npx playwright test --project=actions -g "door · move"      # одна клетка
```

House Plan старше 2.2.0-beta.6 эти проверки пропускают: жесты написаны для новых редакторов.
