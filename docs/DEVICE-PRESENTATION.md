# Отображение маркера устройства: таблица решений

System LQI visibility (#1130) shares `signal-visibility.ts` across full, preview,
3D and static consumers. The resolved value is boolean or `low`; low filters
only `lqiText` at LQI ≤ 50 without suppressing diagnostic facts in the tooltip,
configured LQI values/badges, colour bands or room aggregates. Local marker hide
always wins. Snapshot keys distinguish low from true, and only a configured
low-only floor adds the third projection; settings/state changes invalidate it
through the existing coherent frame/reuse boundaries.


In ordinary View, right-click a device to choose Device settings, HA more-info, Device card, Hide (or Show on plan for a hidden device shown through the eye), or Delete. Read-only users retain informational commands; writer commands are disabled with a reason. Kiosk keeps its existing refusal and touch hold keeps opening the device card. Delete removes the plan representation only after the existing confirmation. The menu uses the common UI Kit and leaves the current mode, floor and camera unchanged. (#1089)


In 3D, device marker bodies, badges, LED strips and locks use the same physical
scene as walls and furniture. Marker and strip height can be authored through
`height_cm`, measured to the underside. Auto places the top at the wall cut.
Wall depth can obscure the covered part of a body. The projected anchor is
derived from the saved plan coordinate. Floor shadows are non-interactive.
See [3D View](ISOMETRIC.md) for height, projection and picking.

## Effective consumer dependencies (#1093)

Only current-floor demanded faces are resolved; hidden/off-floor light controllers and room aggregate sources remain in the coherent HA projection when a visible consumer reads them. Per-device metadata, effective battery overrides, activity and confirmed alert issues drive incremental face invalidation; equivalent roster clones and unrelated paint revisions do not reset all faces. Registry removal/disable, source metadata and authority changes fail open to current roster/ownership checks. Hidden confirmation clocks keep authoritative condition edges, suspend visual deadlines, and consume elapsed confirmation on reveal; route/card/HA retirement still discards the owner. Hidden decor sources are captured again before reveal, including pending display previews.



## Home Assistant dialog target (#1087)

The HA dialog target is independent of presentation primary and state/value/badge sources. Auto prefers the already-resolved functional domain (for example climate of a thermostat), then retains the historical primary for passive devices. An optional own more_info_entity overrides only HA opening; exact entity bindings stay exact and virtual bindings gain no HA target. Missing/foreign/disabled/unreadable explicit targets refuse rather than opening a different sensor. Existing unavailable/unknown states can still be opened in HA. The More Info tap action, Open in HA footer and #1089 View menu HA command use one resolver.

## Custom threshold causes (#1000)

An optional View chunk owns the strict codec, selected-field reader, monotonic confirmation clock and cause wording. The initial bridge checks only presence of a potential alert_sources array; unsupported input creates no producer/timer. Ordinary plans make no alert-chunk request. Each exact rule confirms both activation and removal continuously for 3000 ms, using one earliest-deadline scheduler. The callback rechecks the current card/HA generation, rule, marker placement/binding and canonical entity ownership before reading a selected field. Unknown/incomparable data cancels activation and starts removal; an existing cause shows unavailable current value during that interval. Retired authority/definition disappears immediately. Reconnect and reattach confirm afresh.

Native, threshold and external cause identities are independent of entity_id. Native maintenance classification remains unchanged. Threshold and external alarms use the existing red alarm priority and pulse. Native critical alarms retain priority. Attention has its own passive alert-outline, 55% shell size, #F0A00C, left gap12% shell. If a native wrench is visible it keeps its nearest slot and attention occupies the next slot left. Alarm suppresses the extra attention glyph while all causes remain in separate Alarm/Attention/Maintenance reason groups.

External causes (#1001) come from the authenticated HA signal subscription. The integration stores them separately from plan configuration, resolves HA targets to placed bindings and sends a private snapshot. Clients match both the marker ID and current binding. The signal uses the same live-state and display policy as a threshold. External text and time appear in the device card and design preview.

The same confirmed cause projection feeds 2D, 3D, reason card and actual preview. An unchanged preview can use the accepted confirmed frame immediately; unsaved/new rules confirm locally without writing. A timer transition invalidates the immutable snapshot and its incremental presentation version even without an HA tick. Static modes and live_states:false create no custom live clock; lifecycle/hidden/offline and existing native policy are preserved.


## Own availability (#1026)

`device-own-availability.ts` resolves one runtime fact from the existing active
`DevItem.entities` roster. Exact-entity markers have only that allowed entity;
physical devices use their existing residual/enabled roster. `allEntities`,
controls, selected state/value/badge sources and physical siblings outside that
roster cannot supply own network evidence. Virtual/inactive bindings and empty
rosters have unknown physical availability. No registry enumeration, timer,
subscription or persisted field is added.

| Own permitted states | Fact | Offline content |
| --- | --- | --- |
| At least one real state other than empty/unknown/unavailable | available | no |
| Nonempty roster, every row explicitly unavailable | unavailable | yes, subject to policy gates |
| Missing/unknown/empty/malformed row without positive data | unknown | no |

Off/idle/standby/paused remain real available samples. A composite Power=off
neutralizes ordinary work/activity without marking every role unavailable.
The existing binary sample-quality field still gates work/pulse; it is not an
own-network conclusion. Controller source eligibility derives from the same
resolved fact and existing virtual/active-entityless metadata, without a second
state scan. Unknown own telemetry cannot fabricate work, while virtual and
active physical controllers with no own entities retain their target behavior.

`ResolvedDevicePresentation.ownAvailability` and the policy's eligible `offline`
boolean belong to the accepted immutable frame. Only eligible confirmed own
offline emits `.unavail`, a device-unavailable explanation and a11y state.
Static modes, live-states:false and lifecycle gates keep their existing policy.
Alarm authority, reasons and red paint are independent. UI-007 r3 (#1119)
supersedes the #1026 ordinary content-only appearance: eligible `.unavail`
dims the whole ordinary marker/circle to 0.35, including its frame, contact ink
and diagnostics; inner glyph/value/badge remains at opacity 1 for this reason,
so the fade is not multiplied. The separate 3D floor shadow keeps its ordinary
paint; hit sizes and geometry stay unchanged. Existing confirmed-offline hover policy and
ordinary actions remain unchanged.

`deviceOwnPowerOff` reads only the permitted own roster through the shared
native role resolver, independently of the selected visual/control sources.
Composite `power_gate` roles take priority; otherwise own light/switch/fan/
climate/media_player/humidifier/water_heater/remote sources must all explicitly
be `off`. Virtual bindings, static/live/lifecycle/protected gates, binary off,
unknown/missing and foreign selected values/controls cannot invent Power Off.
#1132 retains semantic `.power-off` and its tooltip but uses ordinary opaque
MDI paint, on the plan, preview and embedded cards. The upper inset bevel is
also removed; external shadows and status contours remain. Confirmed whole-marker
unavailability retains priority and its single0.35 fade. One resolved presentation
also supplies the localized Off/Unavailable line after tooltip name/model;
normal states have no extra line. An already-visible pointer/focus tip refreshes from the current resolved device at the existing View commit; it does not wait for another pointer event. No extra registry scan, timer or subscription is added.

LED source loss suppresses light and uses the same inactive shape as off.
The previous unavailable enum/grey/dash paint branch is retired. With no badge
there is no extra offline sign; with a badge only its content gets own-offline
opacity. The topology endpoint copies those actual strokes/mask through the
existing owner, without a second availability classifier or geometry change.

Tests: `device-own-availability`, the existing presentation/policy/visual and LED
units; native/Golden evidence is recorded in the issue handoff. No config or
archive migration is needed.

The semantic source inventory remains separate from that universal own fact:

| Actual classifier branch | Existing work/activity meaning retained |
| --- | --- |
| Critical binary classes, siren, triggered alarm panel | Alarm/service classification and critical priority come from `device-issues` |
| Binary motion/vibration/sound | Witnessed rising event |
| Binary occupancy/presence | Continuous presence while on |
| Binary door/window/garage_door/opening | Open status and rising edge |
| Binary moving, running/power, remaining binary classes | Transition, running, or neutral respectively |
| Cover | Neutral body; exact icon morph and opening/closing transition |
| Lock and valve | Existing open/locked state and terminal transition |
| Climate | Action attribute, then enabled HVAC mode fallback |
| Light/switch/fan/humidifier | On means working; ordinary off remains available |
| Media player | All real power/transport states stay neutral; off is available |
| Vacuum | Cleaning/returning activity, otherwise neutral |
| Script, automation, button/event | Script execution; automation enablement neutral; witnessed button/event change |
| Other domains/custom operation sensors | Existing work-action/state fallback, otherwise neutral |
| Composite Power role | Power off suppresses ordinary work without fabricating source loss; unavailable power still gates ordinary samples |
| Controls/manual state/value/badge/virtual sources | Existing source authority and sample-quality gates; none enlarges the own roster |

The domain matrix test exercises off/idle/standby/paused/unknown/unavailable in
all explicit domain families and the custom-domain fallback through the real
presentation resolver. Existing domain, alarm, source and activity units cover
their positive work and transition branches.

## Manual ordinary state source (#977)

`marker-state-source.ts` resolves optional `marker.state_source` independently
of native action/value/control/light sources. Own-device authority is checked
in O(1) before state reads; only editor candidate enumeration uses a cached
registry ownership index. Diagnostic/config siblings need not enter the action
roster. Foreign/disabled/missing sources give explicit unknown, never Auto.
The editor's entity options read only canonical candidates; a saved ineligible
choice stays selected without reading its HA state (#978/#979). Its single
manual input writes a singleton `active_states` array; Auto/Set manually and
standard contextual help replace the multi-row editor. The shared format and
resolver still accept their previous schema; no migration or legacy UI exists.
Preview places its bounded-height (184px, scrollable for larger effects) image
above full-width facts instead of squeezing facts alongside the image.
The searchable source picker (#991) filters only eligible entity names/IDs,
keeps Auto available, and uses the shared #989 overlay lifecycle for Escape.
Open/filter state does not dirty or serialize the marker; selecting the current
entity does not reset its manual condition. Invalid saved IDs remain visible
without reading their states. Virtual/protected faces keep the picker disabled.

`resolvePresentationSources` replaces ordinary samples only, retaining native
availability and critical samples. The resolved cover/lock/contact face is
protected; an unrelated sibling capability does not protect a mixed light.
A selected critical entity remains critical even for an explicit nonmatch.
Native visualSources stay unchanged for icon, value and RGB/light graph.
`stateSource` carries exact facts to preview; mode/list/owner/failure identity
fences short activity. Full/incremental snapshots track sibling/attribute-only
changes. Auto stays identical; manual standard mode reuses canonical domain,
class and lifecycle semantics. Explicit states are exact raw equality, never
thresholds/templates, and unknown/unavailable never match.

## Current alarm and service reasons (#972)

`ResolvedDevicePresentation.issues` is a runtime-only, entity-deduplicated list of
active sources (source id/name, raw and HA-formatted state, device class, integration,
severity and reason key). It includes actual visual sources and owned diagnostic
siblings, without making ordinary configuration rows actionable. Clearing or
unavailability removes the cause; hidden, disabled and orphaned markers cannot
revive stale issues. The accepted immutable frame owns this list, including
incremental updates and registry changes. Static icons retain the closed-card
source fast path; opening their info card resolves details against that frame.

All existing safety classes, sirens and triggered panels remain alarms. The only
maintenance override is an active problem binary from `homeconnect_ws` with
`binary_sensor_machinecarereminder`,
`binary_sensor_machinecareandfiltercleaningreminder` or
`binary_sensor_smartfiltercleaningreminder` as its exact translation key. When that
key is absent, the exact `-<key>` unique-id suffix is accepted on the same platform.
Names, entity ids, diagnostic category and substrings are never service evidence.

An alarm wins on the plan. Maintenance alone adds a passive yellow wrench to the
left of the whole shell, without changing genuine working/open/presence effects.
`live_states: false` still shows it; both static modes suppress it. The top of
the existing info card and the actual preview group all current causes by severity,
with technical details and an exact-source HA more-info button. They never clear,
acknowledge or control a source. Unknown alarm causes receive an honest fallback.

Этот документ — developer-facing канон для issue
[#267](https://github.com/Matysh/houseplan-card/issues/267). Пользовательские
названия и обещания остаются в [USER-GUIDE.ru.md](USER-GUIDE.ru.md#12-визуальные-состояния-устройств);
здесь зафиксировано, как уже разрешённые факты превращаются в одно «лицо»
маркера. Любое изменение результата требует изменения строки, fixture и
mutation evidence в одном коммите. Правила выбора источника лица (порядок
cover → light sources → device role, шторы и медиаплееры) — в разделе
«Source precedence: what a marker shows» ниже; `FILTERING.md` решает только,
есть ли устройство на плане.

## Границы ответственности

- `device-visual.ts` классифицирует состояния сущностей.
- `device-presentation.ts` выбирает source graph и форматирует HA-данные.
- `device-presentation-policy.ts` — единственный владелец приоритета lifecycle,
  availability, static/live/value и диагностических gates.
- `device-pulse.ts` — единственный владелец эффекта activity.
- `device-battery.ts` — независимая диагностика собственного физического
  устройства; не меняет функциональный roster и граф управляемых целей.
- `device-face.ts` только рисует готовую проекцию.
- View, static card и preview получают один `ResolvedDevicePresentation`.
- Тексты preview наследуют эффективный язык карточки от родительской формы,
  включая explicit override, auto и живую смену языка. Самостоятельный preview
  без language property сохраняет прежний HA fallback. Ключи и lazy registry
  остаются общими; выбор лица и service targets от языка не меняется (#907).
- Черновик диалога маркера проецируется `deviceFromMarkerDraft()` через
  `buildDevices` по полному сохранённому roster, где заменён только
  редактируемый маркер; поэтому владение целями, tombstones и лицо контроллера в
  preview совпадают с планом (#274).
- Иконка группы света (`light.*` платформы `group` или устройства с моделью
  `Group` — определение `isLightGroupEntity`, то же, что у автоматических групп
  `lightGroups`) без ручной иконки — `mdi:lightbulb-group` на плане до и после
  сохранения маркера, в preview диалога и в поле «Auto» при выборе привязки
  (`autoIconForBinding`). Правила иконок к группе не применяются, ручная иконка
  главнее; область и `group_lights` влияют на размещение, не на иконку (#878).
  Для привязки `device:` точная модель `Group` дополнительно подтверждается
  дочерней `light.*` из HA Entity Registry; общий индекс детей не сканируется
  заново на каждом устройстве. Обычные похожие названия и несветовые группы
  сохраняют прежнюю иконку. Это правило одинаково для Auto, preview, View и
  static card (#894).

`decisionIds` — внутренний bounded trace. Он не показывается человеку, не
содержит entity IDs и не сохраняется в конфигурацию.

## Батарея (#792)

`ResolvedDevicePresentation.battery` передаётся всем поверхностям вместе с
остальными фактами того же HA-кадра. Источник — собственный `sensor` класса
`battery`, затем `binary_sensor`, в стабильном порядке entity ID; явно привязанная
батарейная сущность остаётся точным источником. Нет заимствования из `controls`,
групп, `via_device` или совпадений имён. Отключённая/недоступная выбранная
сущность даёт `unknown`, а не подменяется следующей.

Пороги: `[60,100]` normal, `[20,60)` warning, `[0,20)` low; некорректное значение
unknown. Двоичный `on` означает low, `off` normal. Неизвестно, батарейное ли
устройство, — `null`, не вопрос. Индекс владельцев кешируется по identity полного
реестра, значения читаются из активных HA rows. Snapshot отдельно включает
собственных sensor/binary siblings и у маркера сущности: обновление заряда не
ждёт изменения основного датчика или пересборки roster.

`settings.show_device_battery` отсутствует — включено, exact false — выключено,
exact `"low"` (#807) — только состояние `low`: резолвер `deviceBatteryModeOf`
даёт опцию `batteryLowOnly`, и `resolveDevicePresentation` отбрасывает батарею
в остальных состояниях; поверхности получают режим из одного резолвера.
`marker.hide_battery:true` сильнее глобального default-on и скрывает батарею
только этого маркера; отсутствие/false сохраняет общее поведение. Тот же
предикат используется в 2D/3D View, preview и static space card, поэтому draft
диалога не расходится с сохранённым представлением.
Батарея намеренно независима от static/live policy (`static_icon`,
`value_static_icon`, `live_states:false`); прочие diagnostic gates не меняются.
Lifecycle hidden/disabled/orphaned и виртуальные маркеры не оживляют индикатор;
user-hidden design preview сохраняет реальный дизайн. LED-представление не
рисует батарею, сохранённая неактивная LED-форма не влияет на обычный маркер.
Значок располагается вне capsule, не расширяет hit area, а текст Zigbee-сети
остаётся выше него. По решению владельца от 2026-10-06 используются штатные
`ha-icon`: `mdi:battery`, `mdi:battery-30`, `mdi:battery-outline`,
`mdi:battery-unknown`; отличие заполнения жёлтой и внутренний `?` разрешены.
Цвета, размеры фрейма и отступы берутся из макета, отдельные SVG не поставляются.
На сам `ha-icon` наложена одобренная мягкая `drop-shadow`: контрольные точки
0.7/1.8/1.3 px при фрейме 19 px и 1.6/3.6/3.2 px при 56 px, между ними —
непрерывное масштабирование. Тень пассивна и не расширяет hit area.

Строка заряда основной подсказки (#817) берёт тот же источник через
`deviceBatteryReading` (`device-battery.ts`) — значение, а не полосу; текст
собирает `deviceBatteryTipText` в `live-hover.ts`. По решению владельца она не
проходит через `ResolvedDevicePresentation.battery` и не зависит от
`show_device_battery`, `"low"`, `hide_battery` и LED: эти настройки касаются
только значка на плане. Чтение — активные rows кадра (`_renderPlanHass`) и
полный реестр; некорректное, недоступное или отключённое значение даёт `null` —
строки нет. Как `lqiText` уступает LQI-бейджу, строка уступает бейджу значения,
который уже показывает `entity_state` выбранного источника
(`valueBadge.source.entity_id === sourceEntityId`): число не повторяется в meta
в другом формате. Бейдж другой сущности, атрибута или выключенный бейдж строку
не убирают.

Свидетели: `test/device-battery.test.mjs`, `test/device-presentation.test.mjs`,
`test/render-device-snapshot.test.mjs`, `test/device-battery-tip.test.mjs`;
browser/golden — матрица батарей #792, `demo/smoke_device_battery_tooltip.mjs`.

## Lifecycle и видимость

Zigbee diagnostics (#1077) consume the effective display roster, retaining the
original user-hidden provenance. A valid concealed marker is an informational
visibility fact, not a missing placement/provider error; showing it through the
local eye enables the normal direct-link endpoints. Removed/disabled/orphaned/
unverified/virtual rows never gain real Zigbee authority from this preference.

Системная строка LQI и её существующее отражение в tooltip получают effective
флаг через `signal-visibility.ts` (#876): новое локальное on/off → прежнее
локальное false → точное YAML false → общее значение → default-on.
Исторические true карточки/пространства наследуют. Static/live/lifecycle gates
сохраняются; этот флаг не меняет источник LQI, room average/fill, `label_lqi`,
явный LQI value/value-badge или батарею. Локальное `hide_signal` (#867) может
дополнительно скрыть системную строку, но не включить effective false.

| ID | Вход | Решение | Наблюдаемый результат | Интерактивность | Доказательство |
|---|---|---|---|---|---|
| L01 | `marker.removed:true` | `pre.lifecycle.removed` | marker отсутствует в roster/DOM | отсутствует | `devices` tombstone test; `presentation-row-contract` |
| L02 | HA-disabled, View/киоск/static | `lifecycle.ha_disabled_hidden` | face скрыт, live state не участвует | отсутствует на View | `device-presentation-policy-lifecycle`; `presentation-row-contract` |
| L03 | HA-disabled, Device editor | `lifecycle.ha_disabled_hidden` | служебный ghost/preview с причиной `ha_disabled`, без live face | editor-owned, без service action | `device-presentation-policy-lifecycle`; `presentation-row-contract` |
| L04 | user-hidden, local eye Off; static always | `lifecycle.user_hidden` | marker и hit-area скрыты | отсутствует | `device-presentation-policy-user-hidden`; `presentation-row-contract` |
| L05 | user-hidden, design preview | `lifecycle.user_hidden_preview` | сохранённый дизайн видим; notice `hidden_design_preview` | preview inert | `device-presentation-policy-user-hidden-preview`; `presentation-row-contract` |
| L06 | orphaned binding | `lifecycle.orphaned_diagnostic` | нейтральная диагностическая проекция с причиной, pulse/service не оживают | surface-owned safe path | `device-presentation-policy-orphaned`; `presentation-row-contract` |

#919: the full card/panel may reveal an **active** user-hidden row through its
browser-local eye. `HiddenDeviceRoster` supplies a cached shallow display copy
with `hidden:false`; the raw roster and `marker.hidden` remain unchanged.
`showUserHidden` in `resolveDevicePresentation` permits that ordinary face only
with positive active/virtual lifecycle authority. Disabled, removed, orphaned
and unverified rows never inherit the override. Snapshot reuse keys include
the display roster and choice; its live updates equal a complete capture.

#1161: the full card's live runtime retains up to eight independent per-floor
reuse windows. Every begin refreshes LRU recency; each window keeps the complete
source/presentation/row/light guards, including changed hidden-state facts on
return. Capture remains narrowed to current consumers. Evicted floors rebuild;
reset/disconnect or an unfinished capture retires all windows. Public work
counters aggregate actual work without forgetting evicted or reset history.
The static card never supplies this override. LED replacement, activity,
contacts, light fill/Glow and actions consume the same display rows; room
climate and LQI retain their existing registry-scoped single contributions.

## Источник лица и доступность

| ID | Вход | Решение | Наблюдаемый результат | Интерактивность | Доказательство |
|---|---|---|---|---|---|
| S01 | cover — primary/роль | `source.cover` | `sourceKind=cover`; morph с exact cover | normal surface action | `presentation-source-decision-trace`; `presentation-row-contract` |
| S02 | cover — побочная capability при light/role | `source.cover_capability_bypassed` | cover не перехватывает выбранный face | normal | `presentation-source-decision-trace`; `presentation-row-contract` |
| S03 | есть active external controls | `source.controls` + `availability.controller_available` | status берётся от целей, availability — от контроллера | normal | `controller-availability-follows-target`; `presentation-row-contract` |
| S04 | цели unavailable, controller имеет live diagnostic | `availability.controller_available` | доступная нейтральная подложка, не `unavail` | normal | `controller-diagnostics-do-not-prove-online`; `presentation-row-contract` |
| S05 | у controller есть собственные entities, но ни одной live entity; цель работает | `availability.controller_unavailable` | source quality suppresses yellow/pulse; own offline whole-marker paint only when every own row is unavailable, otherwise unknown without fade | normal action сохраняется | `controller-availability-follows-target`; `presentation-row-contract` |
| S06 | virtual controller + controls | `source.virtual_controller` | controller доступен; status следует цели | normal | `presentation-source-decision-trace`; `presentation-row-contract` |
| S07 | все saved controls отфильтрованы tombstone | `source.filtered_saved_controls` | controller-role сохранён, availability дают свои diagnostics | normal | `wireless-controller-loses-filtered-target-role`; `wireless-controller-preview-drops-sibling-markers` |
| S08 | manual virtual light с outgoing controls | `source.manual_virtual_light` | собственный manual source владеет face | normal | `presentation-source-decision-trace`; `presentation-row-contract` |
| S09 | owned real/forced light | `source.owned_light` | собственный light владеет face | normal | `presentation-source-decision-trace`; `presentation-row-contract` |
| S10 | есть functional device role | `source.device_role` | aggregate роли становится face | normal | `presentation-source-decision-trace`; `presentation-row-contract` |
| S11 | registry role временно отсутствует, есть primary | `source.primary_fallback` | deterministic primary fallback | normal | `presentation-source-decision-trace`; `presentation-row-contract` |
| S12 | пригодного source нет | `source.none` | neutral base-icon fallback | normal | `presentation-source-decision-trace`; `presentation-row-contract` |
| S13 | critical alarm sibling вне обычного source | `source.critical_sibling` + `status.alarm` | alarm добавлен в aggregate и побеждает normal status | normal | `device-presentation-policy-alarm`; `presentation-row-contract` |
| S14 | static plan fast path без source details | `source.skipped_static_fast_path` | source graph намеренно не вычисляется; static face остаётся neutral | normal; без source-derived данных | `presentation-static-source-fast-path`; `presentation-row-contract` |
| S15 | active physical `device:` controller с пустым собственным roster + controls | `availability.controller_available` | status следует цели: working = yellow, off/unavailable/missing = neutral; controller не faded | normal | `entityless-active-controller-stays-available`; `presentation-row-contract` |

## Финальное лицо, контент и диагностика

| ID | Вход | Решение | Наблюдаемый результат | Интерактивность | Доказательство |
|---|---|---|---|---|---|
| F01 | dynamic + alarm | `status.alarm` | красный alarm face | normal | `device-presentation-policy-alarm`; `presentation-row-contract` |
| F02 | dynamic + unavailable sample | `status.unavailable` | no fabricated work/pulse; own confirmed offline fades the whole ordinary marker once; inner opacity is not multiplied | normal action сохраняется | `device-presentation-policy-unavailable`; `device-unavailable-hover-restored` |
| F03 | lock locked/unlocked | `source.device_role` + `status.neutral/open` | `lock-locked` / `lock-unlocked`, согласованный a11y state | normal | `presentation-source-decision-trace`; `presentation-row-contract` |
| F04 | working available | `status.working` | yellow plate | normal | `device-presentation-policy-status`; `presentation-row-contract` |
| F05 | open available, не cover | `status.open` | orange plate | normal | `device-presentation-policy-status`; `presentation-row-contract` |
| F06 | neutral available | `status.neutral` | theme-neutral plate | normal | `device-presentation-policy-status`; `presentation-row-contract` |
| F07 | `live_states:false`, не alarm | `face.live_states_disabled` | neutral/base icon; ordinary activity off | normal | `device-presentation-policy-live-gate`; `presentation-row-contract` |
| F08 | `static_icon` | `face.static` | neutral/base icon; state/RGB/value/metrics/pulse/vacuum off | normal | `device-presentation-policy-static`; `presentation-row-contract` |
| F09 | value + один scalar source | `content.value` | HA-formatted full Text face | normal | `device-presentation-policy-value`; `device-long-value-ellipsis-restored` |
| F10 | value auto + missing/unavailable/non-scalar | `content.value_fallback_icon` + `content.value_no_state/non_scalar` | icon fallback и точная причина | normal | `device-presentation-policy-value`; `presentation-row-contract` |
| F11 | value + несколько равноправных sources | `content.value_ambiguous_sources` | icon fallback `value_ambiguous_sources` | normal | `device-presentation-policy-value`; `presentation-row-contract` |
| F12 | value + virtual marker | `content.value_virtual` | icon fallback `value_virtual` | normal | `device-presentation-policy-value`; `presentation-row-contract` |
| F13 | dynamic icon + известный morph | `diagnostics.dynamic_icon` | state icon; действующее cover override сохранено | normal | `device-presentation-policy-diagnostics`; `presentation-row-contract` |
| F14 | explicit value badge | `diagnostics.value_badge` | один badge с resolved tone/position; bottom сдвигает LQI | normal | `device-presentation-policy-diagnostics`; `presentation-row-contract` |
| F15 | legacy automatic metric | `diagnostics.metrics_enabled` | прежняя temperature/humidity эвристика без записи config | normal | `device-presentation-policy-diagnostics`; `presentation-row-contract` |
| F16 | LQI 0/40, 41/179, 180+ | `diagnostics.lqi_low/mid/high` | low/mid/high и continuous canonical colour | normal | `device-marker-lqi-low-boundary-shifted`; `presentation-row-contract` |
| F17 | vacuum dynamic/static | `diagnostics.vacuum_live/vacuum_static` | live overlay только у видимого dynamic face | normal | `device-presentation-policy-diagnostics`; `presentation-row-contract` |
| F18 | value explicit + missing/unavailable/non-scalar | `content.value` + `content.value_no_state/non_scalar` | выбранный source сохраняется, Text face показывает `—` без auto/icon fallback | normal | `device-presentation-policy-value`; `presentation-row-contract` |

## Activity и pulse

The wave follows the combined face and badge, not the group frame. On joined
sides each marker uses at most 46% of the visible gap. In WebGL the two alarm
waves travel above and below the middle of the body. The 3.3/3.6/2.4 s clocks
and reduced-motion indicators match the flat view.

| ID | Вход | Решение | Наблюдаемый результат | Интерактивность | Доказательство |
|---|---|---|---|---|---|
| A01 | alarm, dynamic; `live_states` любое | `pulse.alarm_alarm` | красный alarm pulse; hidden/disabled/static подавляют | normal | `device-presentation-policy-alarm`; `presentation-row-contract` |
| A02 | ordinary activity, display не `icon_ripple` | `activity.pulse_suppressed` | pulse нет; notice `activity_display_disabled` | normal | `device-presentation-policy-pulse-gate`; `presentation-row-contract` |
| A03 | witnessed event/transition, окно 3.3 s | `pulse.short_event/transition` | short pulse с generation/deadline; после deadline `none` | normal | `device-presentation-policy-pulse-gate`; `presentation-row-contract` |
| A04 | presence active | `pulse.continuous_presence` | continuous green | normal | `device-presentation-policy-pulse-gate`; `presentation-row-contract` |
| A05 | opening/closing transition | `pulse.continuous_transition` | continuous blue | normal | `device-presentation-policy-pulse-gate`; `presentation-row-contract` |
| A06 | running/working | `pulse.continuous_running` | continuous amber/live-RGB/configured | normal | `device-presentation-policy-pulse-gate`; `presentation-row-contract` |
| A07 | unavailable/hidden/disabled/static | `activity.pulse_suppressed` + `pulse.none_none` | retained runtime не рисуется | normal либо отсутствует по lifecycle | `device-presentation-policy-pulse-gate`; `presentation-row-contract` |
| A08 | reduced motion | `pulse.continuous_presence` (либо соответствующий `pulse.short_*`) | ordinary wave заменён dot; alarm остаётся красным без ordinary dot | normal | `device-presentation-policy-pulse-gate`; `presentation-row-contract` |

## Порядок приоритетов

1. lifecycle и effective visibility;
2. static face;
3. critical alarm;
4. live-state gate;
5. controller availability против target aggregate;
6. stable status;
7. value/icon fallback;
8. metrics, live colour и vacuum live;
9. единственный `resolveDevicePulse()`.

Неуказанная ось не влияет на строку. Новая комбинация получает новый ряд
только тогда, когда меняет победившее решение или наблюдаемый результат; полное
декартово произведение binding × source × display × activity запрещено.

## Shared light frame (#895)

Full and static captures share one indexed `PresentationLightFrame` for their
resolved plan graph. Marker-state choices are lazy and built at most once per
capture; ordinary faces do not request them. Preview source candidate discovery
is unchanged. Incremental View reuse records consumed source keys as well as
actual HA state rows, including passive incoming-driver state without a local
entity. Changes to graph topology, registry, ownership, config, manual state,
locale/theme or activity context retain the conservative full invalidation.
Missing/ambiguous dependency proof never authorises reuse. The canonical full
path remains available before the live chunk and for differential comparison;
no colour, status, alarm, battery/LQI, service target or LED geometry policy
changes. `test/presentation-light-frame.test.mjs` covers 200 markers × 100 lamp
ticks, complete/unindexed parity and reset/bounded retention.

The [paired 50×50 observations](https://github.com/Matysh/houseplan-card/blob/archive/materials/docs/reviews/evidence-895/README.md) retain all six
raw samples and exact measured material/input identities. Their 99.5% lower
independent-light rebuild count is scenario-specific, not a new timing budget
or an execution claim for a later review commit.

## LED strip representation (#780)

A marker may be shown as an LED strip instead of an icon (`space.led_strips`,
`active` ≠ `false`). It is the same device: name, `hidden`, light source and
state, `tap_*`, confirmation, `controls`, light colour/brightness/radius and
the value badge keep working; the individual `display`, `size`, `angle`,
`ripple_*` neither shape the strip nor get erased, and apply again on «Show as
icon». While shown as a strip the icon is not drawn, its saved position and
auto-grid slot are not used; the anchor — the point at half the polyline
length — replaces the position for the room, tooltip, label and badge (an
explicit valid `room_id` wins — also for the strip's Glow room). The value
badge is drawn at the anchor as a passive satellite (`data-led-badge`) — no
icon core, pulse or auto-slot (r1 M1). A hidden shape (`active: false`) changes
nothing: the icon works normally. No pulses and no alarm red on the stripe.
`hidden` / HA-disabled suppress the stripe, its target and its light like an
icon; unavailable/unknown light samples keep the ordinary inactive shape without
inventing light. Own offline affects only badge content when present. In the device
catalogue the marker stays «On the plan».

Opt-in admin/mouse/View topology includes the same real radio device when its
icon is replaced by a strip (#1004). The endpoint is halfway along the current
derived visible SVG path, projected through its own CTM.
It is independent of the hidden icon slot, value badge and hovered end. A
14-CSS-pixel halo stays fixed on screen. The participant's actual top strokes
are lent to a pointer-transparent layer above the routes, with their original
alpha/mask/dashes, while its hit/focus/actions remain with the LED renderer.
Only those top strokes are hidden temporarily: keeping two off cores would
compound their alpha. Hover/representation/context retirement restores them
synchronously through the existing endpoint ownership. No source, stored
point, control, offline style or topology permission is changed.

## Implementation notes

<a id="derived-contacts-in-flat-and-25d-866-1451"></a>

### Derived contacts in 2D and 3D (#866, #1451, #1608)

#### Contact reflow and contour (#1003)

The accepted UI-017 r3 is the base appearance; the owner's 2026-10-23
amendments add live reflow and the common free edge of equal-diameter vertical
icon/value rows. Normalisation changes empty shell padding, never core centres,
actual text or an arbitrary L-shaped group's empty corner. Ink and individual
hit silhouettes use that same projection. Only finite wall-coincident stroke
segments disappear; the hit stays closed. All-virtual groups and wall/corner
singletons use `4 3` dashes; any physical member makes a group solid.

New placement has one exact face-derived contact target, not a saved capture
interval. A perpendicular corner can own two finite wall faces, also when the
corner is inclined. Content stays upright. Legacy loose contacts remain readable
until explicit movement normalises the affected component. Temporary guide lines
remain, but the redundant “Join outlines” / “Attach to wall” labels are gone.

`device-contact-layout` derives effective positions from a stable reference,
not the previous displayed frame. A changing value in the middle of a group
reflows the whole component from its reference. As the fitted badge widens,
neighbours move to preserve their contacts and make room for the value.
When the new face cannot fit, #1003 uses safe separation. When the full card's requested diameter
changes (#1517), a proved contact component keeps its wall faces and neighbour
edges. The solver prefers a corner or wall, then the first original anchor by
Y, X and ID. It checks the whole component after positioning. If the requested
size cannot fit, the solver uses a checked size between the original and
requested sizes and explains the limit in View. If even the original diameters
with the current faces cannot fit, the existing safe separation is explained.
An unrelated free marker keeps its centre. Growth into a proved neighbouring
contact can limit that free marker's size.

The same effective positions and diameters drive paint, hit testing and
occlusion in Flat. WebGL 3D uses the effective anchors with physical heights
and depth. This calculation stays local to each card or screen. Applicable references are materialised only on explicit edits;
see CONFIG-COMPATIBILITY.md. On a cold legacy load, the full card proves
contacts from saved centres and current faces at the card's unprofiled size
and the standard panel size. It keeps a single proof when these disagree.
An unknown earlier text width is still not reconstructed.
Metrics are bounded and font-context aware;
unchanged fitted geometry reuses indexes and solver results.

Quarter-turn contact presentation (#1119) derives a screen scene from these
world positions. Marker anchors, wall endpoints/normals and masonry share the
exact turn matrix; measured asymmetric badge boxes remain upright. Contours and
individual hit silhouettes are recomputed in that frame rather than rotating
the previous contour. At 180° in Flat View, the editors and the static card (#2041), the solver reverses the current
badge footprint in plan coordinates. The badge stays on its configured side on
screen and a proved row or column refits around that footprint. A shared wall
face still owns its alignment. A drag at 180° snaps with the reversed footprint
and saves that orientation in its basis. Rotation does not re-author placement, clear physical
pools or add a config/layout write; live moves update the affected screen index.

The frozen designer handoff governs the shared outer silhouette. A free core
keeps D and its historical 101.5/80 outer-shell ratio; contact calibration changes
only empty outer space, never shrinks the core. Connected shells have one neutral
union outline, convex corners limited by the small participant and square inner
corners; the empty corner of an L is neither filled nor a group hit target.
At a visible physical wall the complete contact edge is flat, closed and flush.
Inclined-wall contact rotates only the outer geometry; content and the user's
icon angle stay upright/unchanged. Badge bounds come from the shared real face,
not prototype bbox approximations. Each member keeps its own status, alarm,
activity, focus, tooltip, confirmation and action owner. Passive battery/LQI
satellites do not enlarge the outline or hit area. Individual own silhouette
wins before the usual core-centred 44px fallback. Static cards remain passive;
isolated previews have no neighbours. In WebGL 3D a contact edge joins only
neighbours at the same height. Automatic markers can group with other automatic
markers. The WebGL pick pass retains individual device actions.

Decor-only edits do not invalidate contact walls or the contact graph (#935).
The wall key excludes only decor from the existing floor-record fingerprint;
architectural edits, scale, visibility and distinct preview records still count.

Contact SVGs are block-level boxes, not font-line participants (#951): even a
core smaller than the inherited line height keeps its path registered during
zoom. Their non-scaling stroke uses the ordinary shell's effective border-width
variable, rounded down to the same whole CSS-pixel used width, with the shared
width as a fallback for older engines without CSS `round()`. There is no separate
1.5 px contact thickness. Camera changes update CSS sizes, not the contact graph
or saved positions; full and static cards share these rules.

- `device-value-badge.ts` owns candidate discovery, source keys, HA formatting,
  units and unavailable handling for `marker.value_source` (inner Value face)
  and `marker.value_badge` (satellite). Absent `value_source` keeps the legacy
  automatic face resolver; absent `value_badge` keeps the legacy
  temperature/humidity satellite. Bottom badges stack above the system LQI row;
  a derived-LQI badge or value source suppresses that row.
- LQI: `device-signal.ts` (also re-exported by `devices.ts`) first resolves the
  exact own-radio direct reading (#1029), then averages existing HA
  `*_linkquality`, `*_lqi`/unit `lqi` sensors or a `linkquality`/`lqi` attribute
  as the compatibility fallback. Available direct data win without averaging
  sources. A disconnected direct cache is used only without a HA fallback;
  its tooltip identifies the last known value. `logic.ts::lqiColor()` maps 40→180 to hue
  0→120; `markerLqiColor()` delegates to it; `markerLqiBand()` is marker-only
  accessibility metadata.
- #867: an entity marker's diagnostic roster uses its exact registry
  `entity.device_id`, never controls, names or the radio router. A registry-identity
  index includes potential sibling rows in the frozen snapshot independently of
  battery settings; state-only sibling updates invalidate the recorded own reads.
  This does not enlarge the functional roster, primary or action targets. Existing
  battery inheritance is reused, including a live entity whose parent marker alone
  was removed from the plan. Unknown/disabled/missing parents do not lend data.
  HA child devices (#1678) use the explicit `parent_device_id` for their radio
  reading and share its topology endpoint. They keep separate functional rosters.
  A parent's saved toggle entity may still reference its exact child channel.
  Exact `marker.hide_signal:true` hides only `lqiText`; `lqiTipText`, explicitly
  selected derived LQI and topology remain. LQI owners may sit above room captions;
  topology strokes remain above unrelated owners and below participating endpoints.
  Layer checks compare this order, without assuming an unrelated owner's `z-index`
  is always `auto` (#1132). The effective `showSignal` still gates
  system line/tooltip and ordinary static/LED policies remain unchanged.
  The direct feed is independent of system-line visibility and topology:
  device/entity aliases of one physical radio still contribute once per room.
  Runtime revision invalidates frozen presentations and value candidates even
  without a `hass.states` tick; a saved `derived_lqi` remains selectable during
  temporary loss. No diagnostic entities are created or enabled.
  Full/space hosts own their shared feed only while connected (#1053): a late
  detached HA assignment cannot read metadata or subscribe, and removing one
  consumer leaves a mounted neighbour live. Reconnect uses metadata-only
  capability discovery and never adopts that reply as a plan or signal reading.
- Face geometry: the saved coordinate is the icon-core centre; Text is
  shell-centred and a Double shell extends around the anchored core. The
  101.5/80 shell/core ratio (`--device-shell-size`), shared centre, Light/Dark
  context, full-text fitting and the 44×44 core-centred interaction floor are
  renderer facts, not surface DOM. A positioned shell frame owns the whole
  visible capsule hit area and bubbles to the marker's one action path;
  Enter/Space call the same `_clickDevice()` path as pointer activation.
- Hit ownership: painted shells share one layer above all invisible 44 px
  floors, so DOM order never decides. `device-hit-owner.ts` resolves the owner in
  screen coordinates (painted capsule, else nearest core, stable id tie-break)
  from a small spatial index measured only after render/resize invalidation,
  never per pointer move, and latches it from pointerdown through
  hover/action/long-press/context menu and Devices-editor drag.
- Pulse storage: `ripple_color`/`ripple_size` remain the stored names for every
  pulse kind (alarm keeps safety red); absent size is 1.5; explicit colour/size
  wins, then live RGB, then presence-green/work-amber/transition-blue. The
  backend accepts legacy `display: ripple` only for compatibility; the server
  decoder and the read-only View projection turn it into `icon_ripple`.
  Activity parameters survive saving every inactive Display, including an LED
  presentation. The existing colour field shows `ordinaryPulseColor` from the
  shared presentation (HEX projection of live RGB where needed), never alarm
  red or a fixed placeholder. Reading/unchanged confirmation does not persist
  an automatic colour. An open picker holds its editing session during live
  updates; an explicit colour draft remains authoritative. Legacy sizes through
  20 remain readable; the unchanged UI range is 1–8, default 1.5 (#865).
- Activity baselines are seeded as soon as a rebuilt registry becomes
  authoritative, before the next HA snapshot is classified; a source-key change
  resets any finite effect immediately.
- The marker dialog builds its draft through `buildDevices`; `hp-device-preview`
  shows the actual projection, integration provenance from registry/config-entry
  metadata and isolated short/continuous demonstrations, fitting and centring the
  complete face bounding box so satellites never clip.
- Glow never replaces the yellow working plate: a light pool is spatial
  information, not a status indicator.

## Source precedence: what a marker shows

A marker's live indication — status plate, state-morphed icon and semantic
activity — is derived by one resolver from one effective source set. Action
selection is separate but shares `resolveToggleIntent` whenever the effective
action is Toggle state; `_actEntity` is legacy terminology and is not an
independent target resolver. Presentation source precedence is:

`display: static_icon` is the deliberate presentation exception to the matrix
below. The resolver still retains source metadata for preview diagnostics, but
the rendered marker always uses its base icon on a neutral dark plate: no state
morph, work/open/alarm/unavailable paint, activity, RGB, value or satellite
temperature/humidity/LQI badge. The live vacuum puck, trail and route warning
are also suppressed. This changes presentation only: hover/focus, service-call
feedback, controls, Glow and room light aggregation keep using the real device.
Hidden, removed or HA-disabled lifecycle rules still outrank display mode.

1. the resolved **cover** when `resolveToggleIntent` selected cover semantics.
   This includes current explicit `toggle` and losslessly-read legacy
   `tap_action: 'cover'`; the same exact entity drives open/close/stop and icon
   morph/activity. It wins over EVERYTHING below;
2. the marker's **resolved light sources** (`resolvedLightSources`): external
   `controls` plus its own primary controllable entity when `is_light: true`
   (an `entity:*` marker's bound entity and a `device:*` marker's child entities
   are excluded from the external list); `is_light: false` suppresses that own
   candidate, while missing/null discovers automatic `light.*` only when `light` is the
   device's resolved functional role. An auxiliary LED/display light on a
   media player or appliance does not turn the whole marker into a lamp. This
   exact set feeds Light fill, room light stats, marker feedback and group
   toggle. Glow additionally requires a spatial source: an external control
   never places a pool at the controller, while a real lamp marker or explicit
   `is_light: true` marker does. When both name the same entity, the physical marker
   owns its one Glow position regardless of registry order;

   A pre-v1.60 marker that lists its own `switch.*` in `controls` is ignored as
   a self-reference; it is not interpreted as `is_light`. Marker Save removes
   it, and Optimize Plans can remove the directly identifiable `entity:*` case.
   The dialog preserves the ordered raw list of genuine external controls,
   including duplicates and temporarily unknown targets; runtime consumers
   separately de-duplicate and keep only currently controllable entities.
3. otherwise the device's **resolved state role**
   (`resolvedDeviceStateEntities`): functional device domains first, then
   semantic binary signals, then one representative switch, then passive
   readings together. A switch-only device does not aggregate sibling feature
   toggles into its working state; this covers integrations which expose power,
   modes and options as uncategorised peer switches. If HA metadata identifies
   a dedicated Power entity in that composite controller, Power=on is neutral
   and Power=off stops work while remaining a real available sample. A lone relay is
   unchanged and remains yellow while on.
   `primaryEntity` is only the first entity of this same set for actions which
   require one target; it no longer defines marker availability by itself.

For `climate.*`, a recognized real `hvac_action`/equivalent action remains
authoritative: `idle` stays neutral even while the selected mode is `heat`,
while `heating`, `cooling`, `preheating` and `defrosting` are working. Unknown
vendor mode-like values in action attributes are ignored instead of suppressing
the normal enabled-mode fallback. If the integration exposes no recognized
action, the current non-off state is matched against HA's `hvac_modes` (plus the
standard modes) and used as the best available enabled/working approximation.

The original cover-first rule was added 2026-08-04 on the owner's report: his Aqara «Roller shade
driver E1» curtains ship the `cover.*` hidden by the integration and a visible
`switch.*_reverse_direction`, so `primaryEntity` picked the service switch —
the plan showed no ring while a curtain travelled, no `curtains` /
`curtains-closed` morph, and a yellow «включено» plate whenever the
reverse-direction option happened to be on. Issue #94 moves target selection
from the former `coverEntityOf` branch into the shared action resolver; the
indication still follows exactly the entity the tap would drive.

**Why the cover is FIRST and not third** (audit DEV-1DA1-01, fixed the same
day). It went in below `controls` and the lit light at first, and that left
the contract below («у штор не должно быть жёлтой подложки НИКОГДА») with two
holes big enough to walk through: a mixed device — a lamp that also ships a
blind — using the former explicit «Открыть/закрыть» action went yellow off its own lit `light.*`, and a
curtain marker with a bound wall switch went yellow off `controls`. In both
the early `return 'on'` never reached the cover branch, so the travelling
curtain also lost its breathing ring, and in glow fill (where the renderer
strips `on` from a shining source) it was left with no indicator at all —
while the tap still drove the cover. A rule that «шторы никогда не жёлтые»
cannot have exceptions decided by the neighbours in the entity list.

**Why it hangs on the resolved action target and not merely on “the device has
a cover”.** A mixed device may be a lamp with an auxiliary blind. The universal
action resolver first honours explicit controls, then an exact entity binding,
then the device's resolved functional role. Presentation adopts cover semantics
only when that same result selected the cover, so the option, hint, service call
and state shown cannot disagree. A no-target or unsupported result falls through
to ordinary light/device-role presentation and never invents a service target.

### Action authority (#94, #381)

`src/device-toggle.ts` is the only authority for Toggle: origin, exact target,
capability/security filtering, next effect and service command. The dialog hint,
click path, confirmation re-resolution and cover presentation consume the same
immutable `resolveToggleIntent` result. Exact `entity:` bindings never retarget
to siblings, persisted `controls` never fall back to the controller's own
entity, and secure targets are explicit no-ops. `POWER_ADAPTERS` is the explicit
domain allow-list and carries per-entity HA feature masks where a domain-wide
service is no capability proof; the HA service catalog is a second fail-closed
guard. `_clickDevice()`, shared by pointer and Enter/Space, stops propagation,
re-resolves the current marker by stable id (a retained #73 visual snapshot is
read-only presentation) and returns on explicit `tap_action: none` before
capability lookup, confirmation, cards/toasts, press feedback or HA dispatch;
hold and context-menu handlers stay independent.

`settings` is a local UI action (#1050), not a Toggle/Run intent. Short pointer
and keyboard activation enter the existing marker dialog before service binding
or confirmation checks. In ordinary View, right click first opens the device
menu; its Settings command uses the same guarded dialog entry independently of
the saved tap action. The shared dialog request owns lazy loading, current writer/
kiosk/loaded authority, navigation retirement and exact current marker binding.
No service or successful-command press feedback is created. Denial shows the
localized permission hint without loading the editor or opening another card.
Virtual/offline devices do not inherit a new service-capability ACL. Static
space cards remain noninteractive; Devices keeps its existing context menu.

Information-card row toggles use `resolveInfoRowToggleIntent` from the same
authority, explicitly bypassing marker-group resolution: each row retains its
own exact entity. `infoCardTapConfirmationRequired` mirrors the editor's
Toggle/Run-only checkbox visibility. The consumer rechecks current card/binding
and row membership before resolving fresh direction, availability and security;
opening/cancelling the confirmation never produces dispatch feedback (#849).

### A media player is powered, not "working" (owner 2026-08-07)

The resolved role stays `media_player.*` for every TV, receiver, speaker and
soundbar; no model/name exception is involved. Its HA transport states
(`on`, `idle`, `playing`, `paused`, `standby`, etc.) all produce a neutral
marker with no running effect. Explicit `off` is a real available neutral sample.
Own offline is resolved separately: every active own row must explicitly be
`unavailable`. Unknown/missing or a single unavailable selected source cannot
substitute that fact. Only eligible own-offline glyph/badge contents fade.

The media role also outranks auxiliary `light.*`/`switch.*` entities belonging
to the same physical device. Status LEDs, display illumination and vendor
options therefore neither paint the media marker nor enter room light
aggregates automatically. Explicit marker `controls` or `is_light` remains the
user override for a real light source.

### A cover is never painted (owner 2026-08-04)

«У штор не должно быть жёлтой подложки НИКОГДА, индикация открыто/закрыто за
счёт морфинга иконки.» For the `cover` domain — and for the cover selected by
the universal toggle resolver, rule 1 above — the visual resolver returns
no working/open plate in any state:

| cover state | plate | pulse | icon |
|---|---|---|---|
| `closed` | neutral | — | closed glyph |
| `open`, ajar (`open` + position) | neutral | — | open glyph |
| `opening`, `closing` | neutral | continuous pulse in Icon + state and activity | open glyph |
| `unknown` / no state | neutral | — | base icon, no morph |
| `unavailable` | ordinary whole-marker fade for own-confirmed offline | — | base icon |

Until this the domain shared one branch with `valve` and wore `.dev.open` —
an orange FILLED badge (`--hp-open`), not a mere border — while open or
opening. The open/closed story is now told by the icon alone (`stateIcon` /
`COVER_ICONS`), so the morph has to be exhaustive: every device class maps
its two states to two DIFFERENT glyphs, and a cover with no `device_class` at
all (z2m ships plenty) morphs within the family of its own base icon —
`mdi:roller-shade` (what the name rule «штор|curtain|blind|shade» hands out),
`mdi:garage-variant`, `mdi:blinds-horizontal`, `mdi:door`. The one place a
hand-picked icon is not final: a cover whose custom icon IS one of those pair
members morphs inside that pair — never traded for another family — because
otherwise choosing an icon would silently switch the marker's only indicator
off.

WHAT KEEPS THE FRAME. `.dev.open` is untouched everywhere else: door / window
/ garage_door / opening binary sensors, an unlocked `lock`, and `valve`. A
valve is deliberately left out of the owner's rule — no icon pair morphs for
it, so the frame is the only thing it has to say «открыт» with. If the owner
ever wants the two domains to read alike, a valve needs an icon pair first.


Device editor preview (#947) projects the same resolved face at scale=1 regardless of marker size; icon rotation remains from the projection, while values/badges remain upright. Oversized effects and long faces use an unscaled scrollable preview canvas. This editor-only normalization does not change plan/static/kiosk geometry, source precedence, availability or service targets.

## Device placement and invalid drafts (#1512)

An explicit HA Area with exactly one current room (or an exact manual room with area:null) proves its owning space. Ordinary frontend writes and the core config/optimize commands reconcile an existing explicit marker.space with that owner, including hidden records and tombstones. Live explicit floors of virtual markers and manual rooms remain unchanged: only HA markers whose display already follows an explicit Area can reconcile an existing floor. Absent registry-following overrides stay absent, ambiguous/missing room evidence is not guessed, and this repair never writes layout. Optimize includes these metadata repairs in its reference report even without a registry snapshot; its existing independent geometry/grid alignment policy is unchanged.

The marker dialog repairs the candidate before resolving its target. An unresolved space refuses with an explanation and reveals the room selector; it does not silently discard a click. All mounted draft sections contribute to validation. The footer’s review-fields action reveals and focuses an invalid field in another tab. Bounded text and glow radius (10–10000 cm, rounded exactly as storage) are checked before writing. Empty radius uses the shared default; non-numeric/nonpositive input is an explicit error, replacing the previous silent fallback. Raw invalid number input survives navigation until corrected; a dormant glow field remains editable if it has an error.
