# Отличия кадров E2E

Собирается разбором кадров ([houseplan-card#1923](https://github.com/Matysh/houseplan-card/issues/1923)), вручную не правится.

## Ждут решения владельца

Ничего.

## Ошибки

- [#1949](https://github.com/Matysh/houseplan-card/issues/1949): План открыт не вписанным, часть этажа за краем экрана. С v2.2.0-beta.6: `admin/panel-profiles/profile-url-local-precedence.png`, `admin/spaces/space-deleted.png`, `mobile/panel-kiosk/native-mobile-kiosk.png`.
- [#1950](https://github.com/Matysh/houseplan-card/issues/1950): Новая надпись получает размер 4,8 см и не видна на большом этаже. По решению владельца нужно 30 см. С v2.2.0-beta.6: `admin/editor-decor/text-after-reload.png`, `admin/editor-decor/text-dialog.png`.
- [#1951](https://github.com/Matysh/houseplan-card/issues/1951): План вписан по одному дивану, контур из стен нулевой толщины остался за краем экрана. С v2.2.0-beta.6: `admin/space-copy-lifecycle/copy-composition-10-after-reload.png`.

## Шум съёмки, причину нужно убрать

- В кадре напечатан размер архива, а он растёт вместе с планом. Сценарий теперь режет архив до постоянного размера и снимает кадр под другим именем. С v2.2.0-beta.6: `admin/transfer-import/import-refused-damaged-zip.png`.
