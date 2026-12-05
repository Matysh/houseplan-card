<!-- release: v2.1.0-beta.4 -->

## House Plan 2.1.0-beta.4

### Что изменилось

- При возврате на вкладку пересозданная панель показывает полный 3D-план из кэша и обновляет его на месте после переподключения Home Assistant. [#1677](https://github.com/Matysh/houseplan-card/issues/1677)
- При копировании этажа можно перенести устройства как статичные значки на тех же местах. Сохраняются и автоматически подобранные MDI-иконки, в том числе в новых экспортах этажа. [#1680](https://github.com/Matysh/houseplan-card/issues/1680)
- Импорт копии этажа больше не перетягивает реальные устройства из комнат с уже занятыми зонами Home Assistant. [#1681](https://github.com/Matysh/houseplan-card/issues/1681)
- Если Home Assistant разделил устройство на каналы, старый значок продолжает управлять выбранным каналом. Каналы показывают Zigbee-сигнал и связи общего физического устройства. [#1678](https://github.com/Matysh/houseplan-card/issues/1678)

### What's changed

- When Home Assistant recreates the panel after a tab return, the complete cached 3D plan appears and updates in place after reconnection. [#1677](https://github.com/Matysh/houseplan-card/issues/1677)
- Copy a floor's device arrangement as static icons at the same positions. Automatically selected MDI icons are also retained in new current-space exports. [#1680](https://github.com/Matysh/houseplan-card/issues/1680)
- Importing a floor copy no longer moves real devices away from existing rooms whose Home Assistant areas are already assigned. [#1681](https://github.com/Matysh/houseplan-card/issues/1681)
- When Home Assistant splits a device into channels, existing icons keep controlling the selected channel. Channels share the physical device's Zigbee signal and links. [#1678](https://github.com/Matysh/houseplan-card/issues/1678)

[Полный список изменений / Full changelog](https://github.com/Matysh/houseplan-card/compare/v2.1.0-beta.3...v2.1.0-beta.4)
