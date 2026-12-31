# Исходники 1K для сравнения · UI Lab #2145

Для поставки утверждены [70 WebP разрешением 512 × 512](../pbr512/) по [реестру](../../../docs/ui-lab-reference/2145/maps-512.csv). Исходные JPG из этого каталога служат для сравнения и повторного кодирования. Исключить их из релиза.

В каталоге 20 наборов с картами цвета, нормалей и шероховатости в формате JPG 1K. Для кирпича и жаккарда также используются карты высоты, для четырёх вариантов кирпича есть карты затенения. Файлы хранятся локально. При открытии плана стенд не обращается к сайтам коллекций.

## Источники и лицензии

Все перечисленные текстуры опубликованы под [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Официальные условия для материалов [Poly Haven](https://polyhaven.com/license) и [ambientCG](https://docs.ambientcg.com/license/).

| Отделка | Источник |
| --- | --- |
| Мрамор | [ambientCG Marble012](https://ambientcg.com/view?id=Marble012) |
| Ковролин | [ambientCG Carpet016](https://ambientcg.com/view?id=Carpet016) |
| Шлифованный металл | [ambientCG Metal009](https://ambientcg.com/view?id=Metal009) |
| Бетон | [Poly Haven Concrete Wall 009](https://polyhaven.com/a/concrete_wall_009) |
| Грубый камень | [Poly Haven Rock Face 03](https://polyhaven.com/a/rock_face_03) |
| Доска | [Poly Haven Wood Floor](https://polyhaven.com/a/wood_floor) |
| Ламинат | [Poly Haven Laminate Floor 03](https://polyhaven.com/a/laminate_floor_03) |
| Ёлочка | [Poly Haven Herringbone Parquet](https://polyhaven.com/a/herringbone_parquet) |
| Гладкая штукатурка | [Poly Haven White Plaster 02](https://polyhaven.com/a/white_plaster_02) |
| Декоративная штукатурка | [Poly Haven Grey Plaster 03](https://polyhaven.com/a/grey_plaster_03) |
| Кирпич, классический | [Poly Haven Red Brick 03](https://polyhaven.com/a/red_brick_03) |
| Кирпич, облицовочный | [ambientCG Bricks051](https://ambientcg.com/view?id=Bricks051) |
| Кирпич, ручная формовка | [Poly Haven Large Red Bricks](https://polyhaven.com/a/large_red_bricks) |
| Кирпич, состаренный | [Poly Haven Brick Wall 005](https://polyhaven.com/a/brick_wall_005) |
| Кирпич, тёмный клинкер | [Poly Haven Dark Brick Wall](https://polyhaven.com/a/dark_brick_wall) |
| Обои под покраску | [ambientCG Wallpaper001A](https://ambientcg.com/view?id=Wallpaper001A) |
| Обои в полоску | [ambientCG Fabric071](https://ambientcg.com/view?id=Fabric071) |
| Обои с узором | [Poly Haven Quatrefoil Jacquard Fabric](https://polyhaven.com/a/quatrefoil_jacquard_fabric) |
| Льняные обои | [Poly Haven Rough Linen](https://polyhaven.com/a/rough_linen) |
| Керамика внутри плитки | [Poly Haven Interior Tiles](https://polyhaven.com/a/interior_tiles) |

Poly Haven использует суффиксы Diffuse, nor_gl и Rough, ambientCG — Color, NormalGL и Roughness. Использованы оригинальные файлы с изменёнными именами. При отрисовке код подстраивает цвет и шероховатость под выбранную отделку. Для плитки и кирпича сетку, фаску и швы задаёт HousePlan. В режиме сравнения 1K готовые карты для плитки собираются в разрешении 512 × 512, для остальных материалов — 1024 × 1024.

Для кирпича используется единый размер 25 × 6,5 см плюс шов. Атлас из 5 × 16 элементов собирается из лицевых сторон кирпичей. Координаты в src/finishes/brick-faces.json указаны в пикселях [x, y, ширина, высота] между углублениями швов на исходной 1K карте высоты. Выход за границу означает переход на соседний повтор. Рельеф и углубления швов передаются нормалями и затенением, геометрия стены остаётся плоской.

## Сравнение
- /?materials=brick — пять фактур кирпича.
- /?materials=wallpaper — четыре вида обоев.

- / — рабочая сессия с WebP 512.
- /?textures=1k — исходные JPG в той же сессии.
- /compare-512/index.html — сравнение шести ракурсов.
- /?materials=1 — отдельная демонстрационная сессия с готовой отделкой в пространстве «Светильники».
- /?materials=1&textures=procedural — та же демонстрационная сессия с процедурными материалами.

После сохранения правок в одной вкладке обновите вторую для сравнения. Обе ссылки с materials=1 используют общий план и не изменяют рабочую сессию.
