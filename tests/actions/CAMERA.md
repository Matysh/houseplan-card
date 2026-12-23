# Камера: зум, сдвиг и вращение

Как смотрят на план в просмотре, 3D и редакторах
([houseplan-card#1953](https://github.com/Matysh/houseplan-card/issues/1953)). Файл собран из `camera-matrix.mjs`
командой `npm run actions:table` — править таблицу нужно там. Квартира та же, что в [README](README.md).

После каждого жеста сверяется картинка: точка под курсором осталась под ним, при сдвиге план прошёл
ровно столько же, сколько рука, значок лампы стоит на своём месте плана. План в данных не меняется.

✅ — проверка есть, номер ведёт к её названию. — — такого нет. ⚠️ — пробел. 🐞 — проверка есть и ловит
заведённую ошибку. Такая проверка обёрнута в `known(…)`: прогон остаётся зелёным, а ошибка видна в отчёте.
Задача, которая исправляет ошибку, указывает в `until` последний выпуск с ней: новее проверка работает всерьёз.

## Где и чем

| Где | Колесо | Кнопки − и + | Щипок | Сдвиг | Вписать | Поворот |
|---|---|---|---|---|---|---|
| Просмотр, панель | ✅ 1, 2, 3, 4 | ✅ 5 | ✅ 6 | ✅ 1, 2, 3, 4 | ✅ 5, 7, 8 | ✅ 9, 1, 2, 3, 4 |
| Просмотр, карточки на дашборде | ✅ 10 | ⚠️ 11 | ⚠️ 12 | ✅ 10 | ⚠️ 13 | ⚠️ 11 |
| Киоск | ✅ 14 | — 15 | ✅ 16 | ✅ 14 | ✅ 14 | — 17 |
| 3D, точный ракурс | ✅ 18 | — 19 | ✅ 20 | — 21 | ✅ 22 | ✅ 22 |
| 3D, свободная камера | ✅ 18, 23 | — 19 | ✅ 20 | ✅ 18 | ✅ 18 | ✅ 18 |
| 3D в киоске | ✅ 24 | — 15 | ⚠️ 12 | ⚠️ 25 | ✅ 24 | ✅ 24 |
| Редакторы | ✅ 26 | ✅ 27 | ⚠️ 28 | ✅ 26 | ✅ 29 | ✅ 30, 31, 32 |

## Редакторы: посреди работы

С каждым инструментом план приближают, сдвигают и отдаляют. Инструмент, введённые числа и начатое действие
остаются, ничего не сохраняется. Затем действие завершают там, где объект виден теперь, и сверяют сантиметры
в сохранённом плане. Часть проверок идёт на повёрнутом плане. Где инструмент сам забирает нажатие (фигуры,
текст, лестницы), план двигают только колесом.

| Инструмент | Ничего не начато | Объект выделен | Число введено и не сохранено | Действие начато |
|---|---|---|---|---|
| План: выбор | ✅ 26 | ✅ 33, 34, 35 | ✅ 36 | — 37 |
| План: стены | ✅ 38 | — 37 | — 37 | ✅ 38 |
| План: комнаты | ✅ 39 | — 37 | — 37 | ✅ 39 |
| План: колонна | ✅ 30 | — 37 | — 37 | — 37 |
| План: проёмы | ✅ 40 | — 37 | — 37 | — 37 |
| План: мансардное окно | ✅ 41 | — 37 | — 37 | — 37 |
| План: лестницы | ✅ 42, 43 | — 37 | — 37 | — 37 |
| Подложка: выбор | ✅ 44 | ✅ 45, 46, 47, 🐞 [#1955](https://github.com/Matysh/houseplan-card/issues/1955) | ✅ 48 | — 37 |
| Подложка: фигуры | ✅ 49, 31 | — 37 | — 37 | — 37 |
| Подложка: линия | ✅ 50 | — 37 | — 37 | ✅ 50 |
| Подложка: текст | ✅ 51 | — 37 | — 37 | — 37 |
| Подложка: картинка | ✅ 52 | — 37 | — 37 | ✅ 52 |
| Подложка: мебель | ✅ 53 | — 37 | — 37 | ✅ 53 |
| Подложка: 3D-модель | ✅ 54 | — 37 | — 37 | ✅ 54 |
| Подложка: сама подложка | ✅ 55 | — 37 | — 37 | — 37 |
| Подложка: ластик | ✅ 56 | — 37 | — 37 | — 37 |
| Устройства: выбор | ✅ 57 | ✅ 58 | ⚠️ 59 | — 37 |
| Устройства: LED-лента | ✅ 32 | — 37 | — 37 | ✅ 32 |

## План виден и вписан

- Открытие и перезагрузка панели: ✅ 60
- Масштаб, который выбрал пользователь, помнится для этажа: ✅ 61
- Другой этаж и обратно: ✅ 62
- Этаж удалён: ✅ 63
- Вход в редакторы и выход: ✅ 29
- Узкое и низкое окно: ✅ 64, 65
- Карточки на дашбордах: ✅ 10
- Киоск: ✅ 66
- Киоск на втором этаже: ✅ 67
- Киоск на повёрнутом экране: ✅ 68
- 3D после перезагрузки: ✅ 69
- 2D после открытия сразу в 3D: 🐞 [#1956](https://github.com/Matysh/houseplan-card/issues/1956)
- Копия пространства без комнат: ⚠️ 70
- Сводка и боковая панель: ⚠️ 71

## После камеры

- Нажатие попадает в видимый объект на повёрнутом и сдвинутом плане: ✅ 72
- То же в 3D: ✅ 73
- Свободный вид 3D сохраняется после перехода в 2D: ✅ 23
- И после работы в редакторе: ✅ 74

## Примечания

1. `camera view · wheel and pan at 0`
2. `camera view · wheel and pan at 90`
3. `camera view · wheel and pan at 180`
4. `camera view · wheel and pan at 270`
5. `camera view · buttons`
6. `camera view · pinch`
7. `camera view · double click`
8. `camera view · limits`
9. `camera view · turn and back`
10. `camera fitted · dashboards`
11. Не проверяется: те же кнопки, что в панели.
12. Не проверяется: тот же ввод, что в панели.
13. Не проверяется: та же команда, что в панели.
14. `camera kiosk · by hand and back`
15. Не применимо: в киоске нет кнопок.
16. `tests/panel-kiosk.mobile.spec.mjs` — «1103-6 mobile all/fixed native swipe, pinch, pan, double tap, local sizes and orientation»
17. Не применимо: поворот задаёт карточка, кнопок нет.
18. `camera 3d · by hand and back to an exact view`
19. Не применимо: на этой ширине кнопок нет: они прячутся первыми.
20. `camera 3d · pinch`
21. Не применимо: перетаскивание вращает дом, вид становится свободным.
22. `camera 3d · eight views`
23. `camera 3d · to the flat plan and back`
24. `camera 3d · kiosk`
25. Не проверяется: правая кнопка мыши в киоске.
26. `camera plan · nothing selected`
27. `camera plan · buttons`
28. Не проверяется: ввод пальцем проверяет задача про телефон, houseplan-card#1954.
29. `camera fitted · editors`
30. `camera plan · column`
31. `camera decor · oval`
32. `camera devices · a strip begun`
33. `camera plan · a column selected`
34. `camera plan · a door selected`
35. `camera plan · stairs selected`
36. `camera plan · a number typed`
37. Не применимо: у инструмента нет такого состояния.
38. `camera plan · a wall begun`
39. `camera plan · a room picked to merge`
40. `camera plan · door`
41. `camera plan · skylight`
42. `camera plan · straight stairs`
43. `camera plan · spiral stairs`
44. `camera decor · nothing selected`
45. `camera decor · furniture selected`
46. `camera decor · a picture selected`
47. `camera decor · a line selected`
48. `camera decor · a number typed`
49. `camera decor · rectangle`
50. `camera decor · a line begun`
51. `camera decor · text`
52. `camera decor · a picture in the hand`
53. `camera decor · furniture in the hand`
54. `camera decor · a model in the hand`
55. `camera decor · the backdrop`
56. `camera decor · eraser`
57. `camera devices · nothing selected`
58. `camera devices · a device selected`
59. Не проверяется: те же «Свойства», что в плане.
60. `camera fitted · open and reload`
61. `camera fitted · the scale of a floor is remembered`
62. `camera fitted · another floor and back`
63. `camera fitted · a deleted floor`. До v2.2.0-beta.6 включительно ловит [#1949](https://github.com/Matysh/houseplan-card/issues/1949)
64. `camera fitted · a narrow window`
65. `camera fitted · a low window`
66. `camera kiosk · open`. До v2.2.0-beta.6 включительно ловит [#1949](https://github.com/Matysh/houseplan-card/issues/1949)
67. `camera kiosk · second floor`. До v2.2.0-beta.6 включительно ловит [#1949](https://github.com/Matysh/houseplan-card/issues/1949)
68. `camera kiosk · a turned screen`. До v2.2.0-beta.6 включительно ловит [#1949](https://github.com/Matysh/houseplan-card/issues/1949)
69. `camera 3d · reload`
70. Не проверяется: рамка не учитывает стены нулевой толщины, houseplan-card#1951.
71. Не проверяется: сводка на этой квартире пуста; её камеру проверяют smoke_summary_camera* в houseplan-card.
72. `camera view · a click after moving`
73. `camera 3d · a click after moving`
74. `camera 3d · to an editor and back`
