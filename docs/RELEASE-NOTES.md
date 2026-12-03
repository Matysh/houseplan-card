<!-- release: v2.1.0-beta.1 -->

## House Plan 2.1.0-beta.1

### Что нового

- Свободная камера в 3D позволяет вращать, перемещать и приближать план и плавно возвращаться к готовым ракурсам. [#1650](https://github.com/Matysh/houseplan-card/issues/1650)
- Для отдельных участков стен и перегородок можно задать свою высоту. Ворота и проходы по умолчанию доходят до верхнего среза стены, поддерживают фиксированную высоту, а откатные ворота могут открываться вверх. [#1659](https://github.com/Matysh/houseplan-card/issues/1659) · [#1661](https://github.com/Matysh/houseplan-card/issues/1661) · [#1662](https://github.com/Matysh/houseplan-card/issues/1662)
- У прямых лестниц можно включить ступенчатый вырез снизу. Для пропущенных GLB-моделей видна причина, включая отдельный сбой 2D-превью. [#1653](https://github.com/Matysh/houseplan-card/issues/1653) · [#1658](https://github.com/Matysh/houseplan-card/issues/1658)
- После ошибки запуска 3D план остаётся доступен в 2D и позволяет повторить запуск. Тени и трафаретный буфер WebGL готовятся по мере необходимости. [#1663](https://github.com/Matysh/houseplan-card/issues/1663)

### What’s new

- Orbit, pan and zoom freely in 3D, then return smoothly to a preset. [#1650](https://github.com/Matysh/houseplan-card/issues/1650)
- Set a custom height for any wall segment or partition. Gates and open passages reach the wall cut by default and support a fixed height. Sliding gates can also lift vertically. [#1659](https://github.com/Matysh/houseplan-card/issues/1659) · [#1661](https://github.com/Matysh/houseplan-card/issues/1661) · [#1662](https://github.com/Matysh/houseplan-card/issues/1662)
- Straight stairs can have a stepped open underside. The plan explains why a GLB model was skipped, including failures limited to the 2D preview. [#1653](https://github.com/Matysh/houseplan-card/issues/1653) · [#1658](https://github.com/Matysh/houseplan-card/issues/1658)
- After a 3D startup failure, the plan stays interactive in 2D and offers a retry. WebGL prepares shadows and stencil only when needed. [#1663](https://github.com/Matysh/houseplan-card/issues/1663)

[Полный список изменений / Full changelog](https://github.com/Matysh/houseplan-card/compare/v2.0.1...v2.1.0-beta.1)
