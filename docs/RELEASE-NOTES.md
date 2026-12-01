<!-- release: v2.0.1-beta.3 -->

## Что изменилось

- Импортированные GLB-модели лучше показывают глубину, а при возврате на недавно открытый этаж появляются вместе с планом. У моделей, мебели и фигур обновлены ручки поворота и изменения размеров. [#1644](https://github.com/Matysh/houseplan-card/issues/1644)
- У лестницы наверх можно задать высоту до верхней ступени. В 3D уточнены откосы и контуры комнат. Клик по подсвеченному контуру, в том числе по стене внутри него, приближает комнату. [#1644](https://github.com/Matysh/houseplan-card/issues/1644)
- Меню разделов настроек остаётся на месте при прокрутке полей. Переходы между 3D и редакторами показывают сцену целиком. [#1644](https://github.com/Matysh/houseplan-card/issues/1644)
- При переподключении Home Assistant сохраняется готовый 3D-план. После выгрузки браузером вкладка дожидается полного кадра. [#1642](https://github.com/Matysh/houseplan-card/issues/1642)

## What's changed

- Imported GLB models show depth more clearly. Recently opened floors display their models together with the plan. Rotation and resize handles work consistently for models, furniture and shapes.
- Set an ascending stair's height to its top tread. Opening reveals and room outlines are more consistent in 3D. Click inside a highlighted room outline, including on a wall, to zoom to the room.
- Settings navigation stays in place while you scroll the fields. Transitions between 3D and editors show the whole scene together.
- Home Assistant reconnection preserves the last complete 3D view. After the browser discards a tab, the plan waits for the full frame.
