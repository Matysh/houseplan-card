/** Loaded only with configured alert runtime or Device settings. */
import type { Lang } from './registry';
type AlertCopy = Record<'attention' | 'alarm' | 'unavailable' | 'external', string>;
const dictionaries: Record<Lang, AlertCopy> = {
  en: { attention: 'Attention', alarm: 'Alarm', unavailable: 'Current value unavailable', external: 'Signal from Home Assistant' },
  ru: { attention: 'Внимание', alarm: 'Тревога', unavailable: 'Текущее значение недоступно', external: 'Сигнал из Home Assistant' },
  de: { attention: 'Achtung', alarm: 'Alarm', unavailable: 'Aktueller Wert nicht verfügbar', external: 'Signal aus Home Assistant' },
  fr: { attention: 'Attention', alarm: 'Alarme', unavailable: 'Valeur actuelle indisponible', external: 'Signal de Home Assistant' },
  nl: { attention: 'Let op', alarm: 'Alarm', unavailable: 'Huidige waarde niet beschikbaar', external: 'Signaal van Home Assistant' },
  es: { attention: 'Atención', alarm: 'Alarma', unavailable: 'Valor actual no disponible', external: 'Señal de Home Assistant' },
  tr: { attention: 'Dikkat', alarm: 'Alarm', unavailable: 'Güncel değer kullanılamıyor', external: 'Home Assistant sinyali' },
};
export function alertT(lang: Lang, key: keyof AlertCopy): string {
  return (dictionaries[lang] || dictionaries.en)[key];
}
