import type { Lang } from './i18n/registry';

const copy = {
  en: {
    lighting_hint: 'This weather source also affects realistic lighting in 3D.',
    title: 'Weather', show: 'Show weather', source: 'Weather source', choose: 'Choose a weather source',
    no_source: 'Add a weather integration in Home Assistant to show the weather.',
    select_source: 'Choose a weather source in the panel settings.',
    deleted: 'Weather source removed. Choose another in the panel settings.',
    unavailable: 'Weather temporarily unavailable', removed: 'Source removed',
    feels: 'Feels like', wind: 'Wind', humidity: 'Humidity', today: 'Today', more: 'More about the weather',
    directions: ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'],
    conditions: ['Clear night', 'Cloudy', 'Exceptional', 'Fog', 'Hail', 'Lightning', 'Thunderstorms', 'Partly cloudy', 'Pouring', 'Rainy', 'Snowy', 'Sleet', 'Sunny', 'Windy', 'Windy and cloudy'],
  },
  ru: {
    lighting_hint: 'Источник погоды также влияет на реалистичное освещение в 3D.',
    title: 'Погода', show: 'Показывать погоду', source: 'Источник погоды', choose: 'Выберите источник погоды',
    no_source: 'Добавьте погодную интеграцию в Home Assistant, чтобы показывать погоду.',
    select_source: 'Выберите источник погоды в настройках панели.',
    deleted: 'Источник погоды удалён. Выберите другой в настройках панели.',
    unavailable: 'Погода временно недоступна', removed: 'Источник удалён',
    feels: 'Ощущается', wind: 'Ветер', humidity: 'Влажность', today: 'Сегодня', more: 'Подробнее о погоде',
    directions: ['северный', 'северо-восточный', 'восточный', 'юго-восточный', 'южный', 'юго-западный', 'западный', 'северо-западный'],
    conditions: ['Ясная ночь', 'Облачно', 'Необычная погода', 'Туман', 'Град', 'Гроза', 'Гроза с дождём', 'Переменная облачность', 'Ливень', 'Дождь', 'Снег', 'Дождь со снегом', 'Солнечно', 'Ветрено', 'Ветрено и облачно'],
  },
  de: {
    lighting_hint: 'Die Wetterquelle beeinflusst auch die realistische Beleuchtung in 3D.',
    title: 'Wetter', show: 'Wetter anzeigen', source: 'Wetterquelle', choose: 'Wetterquelle auswählen',
    no_source: 'Fügen Sie in Home Assistant eine Wetterintegration hinzu.',
    select_source: 'Wählen Sie in den Panel-Einstellungen eine Wetterquelle.',
    deleted: 'Wetterquelle entfernt. Wählen Sie in den Panel-Einstellungen eine andere.',
    unavailable: 'Wetter vorübergehend nicht verfügbar', removed: 'Quelle entfernt',
    feels: 'Gefühlt', wind: 'Wind', humidity: 'Luftfeuchtigkeit', today: 'Heute', more: 'Mehr zum Wetter',
    directions: ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'],
    conditions: ['Klare Nacht', 'Bewölkt', 'Außergewöhnliches Wetter', 'Nebel', 'Hagel', 'Gewitter', 'Gewitter mit Regen', 'Teilweise bewölkt', 'Starkregen', 'Regen', 'Schnee', 'Schneeregen', 'Sonnig', 'Windig', 'Windig und bewölkt'],
  },
  fr: {
    lighting_hint: 'La source météo influe aussi sur l’éclairage réaliste en 3D.',
    title: 'Météo', show: 'Afficher la météo', source: 'Source météo', choose: 'Choisir une source météo',
    no_source: 'Ajoutez une intégration météo dans Home Assistant.',
    select_source: 'Choisissez une source météo dans les paramètres du panneau.',
    deleted: 'Source météo supprimée. Choisissez-en une autre dans les paramètres du panneau.',
    unavailable: 'Météo temporairement indisponible', removed: 'Source supprimée',
    feels: 'Ressenti', wind: 'Vent', humidity: 'Humidité', today: "Aujourd’hui", more: 'Détails de la météo',
    directions: ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'],
    conditions: ['Nuit claire', 'Nuageux', 'Temps exceptionnel', 'Brouillard', 'Grêle', 'Orage', 'Orage et pluie', 'Partiellement nuageux', 'Forte pluie', 'Pluie', 'Neige', 'Pluie et neige', 'Ensoleillé', 'Venteux', 'Venteux et nuageux'],
  },
  nl: {
    lighting_hint: 'De weerbron beïnvloedt ook de realistische verlichting in 3D.',
    title: 'Weer', show: 'Weer tonen', source: 'Weerbron', choose: 'Kies een weerbron',
    no_source: 'Voeg in Home Assistant een weerintegratie toe om het weer te tonen.',
    select_source: 'Kies een weerbron in de paneelinstellingen.',
    deleted: 'Weerbron verwijderd. Kies een andere in de paneelinstellingen.',
    unavailable: 'Weer tijdelijk niet beschikbaar', removed: 'Bron verwijderd',
    feels: 'Voelt als', wind: 'Wind', humidity: 'Luchtvochtigheid', today: 'Vandaag', more: 'Meer over het weer',
    directions: ['noord', 'noordoost', 'oost', 'zuidoost', 'zuid', 'zuidwest', 'west', 'noordwest'],
    conditions: ['Heldere nacht', 'Bewolkt', 'Uitzonderlijk weer', 'Mist', 'Hagel', 'Onweer', 'Onweer met regen', 'Halfbewolkt', 'Stortregen', 'Regen', 'Sneeuw', 'Natte sneeuw', 'Zonnig', 'Winderig', 'Winderig en bewolkt'],
  },
  es: {
    lighting_hint: 'La fuente meteorológica también influye en la iluminación realista en 3D.',
    title: 'Tiempo', show: 'Mostrar el tiempo', source: 'Fuente meteorológica', choose: 'Elige una fuente meteorológica',
    no_source: 'Añade una integración meteorológica en Home Assistant para mostrar el tiempo.',
    select_source: 'Elige una fuente meteorológica en los ajustes del panel.',
    deleted: 'Fuente meteorológica eliminada. Elige otra en los ajustes del panel.',
    unavailable: 'Tiempo no disponible por ahora', removed: 'Fuente eliminada',
    feels: 'Sensación', wind: 'Viento', humidity: 'Humedad', today: 'Hoy', more: 'Más sobre el tiempo',
    directions: ['norte', 'noreste', 'este', 'sureste', 'sur', 'suroeste', 'oeste', 'noroeste'],
    conditions: ['Noche despejada', 'Nublado', 'Tiempo excepcional', 'Niebla', 'Granizo', 'Tormenta', 'Tormenta con lluvia', 'Parcialmente nublado', 'Lluvia intensa', 'Lluvia', 'Nieve', 'Aguanieve', 'Soleado', 'Ventoso', 'Ventoso y nublado'],
  },
  tr: {
    lighting_hint: 'Hava durumu kaynağı 3D görünümdeki gerçekçi aydınlatmayı da etkiler.',
    title: 'Hava durumu', show: 'Hava durumunu göster', source: 'Hava durumu kaynağı', choose: 'Hava durumu kaynağı seçin',
    no_source: 'Hava durumunu göstermek için Home Assistant’a bir hava durumu entegrasyonu ekleyin.',
    select_source: 'Panel ayarlarından bir hava durumu kaynağı seçin.',
    deleted: 'Hava durumu kaynağı kaldırıldı. Panel ayarlarından başka bir kaynak seçin.',
    unavailable: 'Hava durumu geçici olarak kullanılamıyor', removed: 'Kaynak kaldırıldı',
    feels: 'Hissedilen', wind: 'Rüzgâr', humidity: 'Nem', today: 'Bugün', more: 'Hava durumu ayrıntıları',
    directions: ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'],
    conditions: ['Açık gece', 'Bulutlu', 'Olağan dışı hava', 'Sis', 'Dolu', 'Gök gürültülü', 'Gök gürültülü yağmur', 'Parçalı bulutlu', 'Şiddetli yağmur', 'Yağmurlu', 'Karlı', 'Karla karışık yağmur', 'Güneşli', 'Rüzgârlı', 'Rüzgârlı ve bulutlu'],
  },
} satisfies Record<Lang, unknown>;
type Key = Exclude<keyof typeof copy.en, 'directions' | 'conditions'>;
const conditions = ['clear-night', 'cloudy', 'exceptional', 'fog', 'hail', 'lightning', 'lightning-rainy', 'partlycloudy', 'pouring', 'rainy', 'snowy', 'snowy-rainy', 'sunny', 'windy', 'windy-variant'];
export const weatherText = (lang: Lang, key: Key): string => (copy[lang] ?? copy.en)[key];
export const weatherWindText = (lang: Lang, index: number): string => (copy[lang] ?? copy.en).directions[index];
export const weatherConditionText = (lang: Lang, condition: string): string =>
  (copy[lang] ?? copy.en).conditions[conditions.indexOf(condition)] || condition;
