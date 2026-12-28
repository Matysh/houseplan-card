import { RAY_ELEVATION_MIN, dayCycleSunOf } from './sun';
import { moonSample, MOON_ELEVATION_MIN, MOON_MIN_ILLUMINATION } from './moon';
import { lightingWeather, type WeatherConfig } from './summary-weather';
import type { SummaryHass } from './summary-panel-host';

export type SkyRGB = [number, number, number];
export type ConstantLight3d = 'day' | 'night' | 'twilight';
export interface WindowSource {
  azimuth: number; elevation: number; color: SkyRGB; intensity: number; haze: number; fog?: number; lunar?: number;
}

const byCondition: Record<string, number> = {
  sunny: 0, 'clear-night': 0, partlycloudy: .46, cloudy: .93, rainy: .94, snowy: .92,
  'snowy-rainy': .96, pouring: 1, hail: .98, lightning: .92, 'lightning-rainy': 1,
};
const precipitating = new Set(['rainy', 'snowy', 'snowy-rainy', 'pouring', 'hail', 'lightning', 'lightning-rainy']);
function atmosphereOf(states: SummaryHass['states'], config?: WeatherConfig): {
  cloud: number; fog: number; daylightClouds?: boolean;
} {
  const state = lightingWeather(config, states);
  if (!state) return { cloud: 0, fog: 0 };
  if (state.condition === 'fog') return { cloud: 1, fog: 1 };
  const cloud = state.coverage ?? byCondition[state.condition] ?? 0;
  return { cloud, fog: 0, daylightClouds: !precipitating.has(state.condition) };
}

// The return values are linear RGB. Avoid an 8-bit round trip when a small
// elevation change only shifts a channel by a fraction of a display step.
const mix = (a: SkyRGB, b: SkyRGB, t: number): SkyRGB =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smooth = (lo: number, hi: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
const height = (degrees: number) => Math.sin(Math.max(0, Math.min(90, degrees)) * Math.PI / 180);
const linear = (rgb: SkyRGB): SkyRGB => rgb.map(c => ((c / 255 + .055) / 1.055) ** 2.4) as SkyRGB;
const horizon = Math.exp(-3.7);
const warmthOf = (sine: number) => (Math.exp(-3.7 * sine) - horizon) / (1 - horizon);

// A continuous proxy for the background clock's 05–08 / 18–21 twilight
// intervals. With no solar azimuth it never invents a directional beam.
function clockElevation(now: Date): number {
  const hours = Math.abs(now.getHours() + now.getMinutes() / 60 - 13);
  return hours < 5 ? 6 + 46 * Math.cos(hours * Math.PI / 10) : Math.max(-18, 6 - 4 * (hours - 5));
}

function daylight(sun: { azimuth: number; elevation: number }, cloud: number, fog: number, daylightClouds = false): WindowSource {
  const sine = height(sun.elevation);
  const warmth = warmthOf(sine);
  // Clouds soften and cool the sun before they significantly dim it.
  // At 96% cover keep the former 53% light profile, including its penumbra.
  const cover = Math.min(1, cloud / .96);
  const scatter = daylightClouds ? .53 * cover : cloud;
  const attenuation = daylightClouds ? .53 * cover ** 4 : cloud;
  const color = linear(mix([255, 247 - 90 * warmth, 220 - 150 * warmth], [229, 238, 255], scatter));
  // Fade into the existing physical aperture threshold. Incidence on each
  // receiving surface is evaluated separately in the light field.
  const strength = (.19 + .88 * sine ** .59) * smooth(RAY_ELEVATION_MIN, 5, sun.elevation);
  return { ...sun, color, fog,
    intensity: strength * (.17 + .83 * (1 - attenuation) ** 1.65 + .32 * fog),
    haze: scatter + (1 - scatter) * .40 * warmth,
  };
}

function ambientAt(elevation: number, moonLift = 0): SkyRGB {
  const warmth = warmthOf(height(elevation));
  const day: SkyRGB = [1 - .24 * warmth, 1 - .417 * warmth, 1 - .545 * warmth];
  const twilight = smooth(-18, -5, elevation) * (1 - smooth(-5, 5, elevation));
  const night: SkyRGB = [.108 + .043 * twilight + .105 * moonLift,
    .161 + .06 * twilight + .142 * moonLift, .26 + .1 * twilight + .25 * moonLift];
  return mix(night, day, smooth(-10, 10, elevation));
}

// Sample the same sky without pinning a directional light to a fixed azimuth.
const fixedAmbient: Record<ConstantLight3d, SkyRGB> = {
  day: [1, 1, 1],
  night: ambientAt(-18),
  twilight: ambientAt(0),
};
export function planSky(hass: SummaryHass, config: unknown, weather?: WeatherConfig, now = new Date(),
    realistic = true, preset: ConstantLight3d = 'day', weatherStates = hass.states):
    { ambient: SkyRGB; source?: WindowSource } {
  const sample = dayCycleSunOf(hass);
  const azimuth = hass.states?.['sun.sun']?.attributes?.azimuth;
  const sun = sample && typeof azimuth === 'number' && azimuth >= 0 && azimuth <= 360
    && sample.elevation >= -90 && sample.elevation <= 90 ? sample : null;
  const elevation = sun?.elevation ?? clockElevation(now);
  const { cloud, fog, daylightClouds } = realistic ? atmosphereOf(weatherStates, weather) : { cloud: 0, fog: 0 };
  let moonLift = 0;
  let source: WindowSource | undefined;
  if (sun && elevation > RAY_ELEVATION_MIN) {
    source = daylight(sun, cloud, fog, daylightClouds);
  } else if (elevation < RAY_ELEVATION_MIN) {
    // Limit ephemeris changes to the minute. No orbital work on daytime frames.
    const moon = moonSample(config, new Date(Math.floor(now.getTime() / 60000) * 60000));
    if (moon && moon.altitude > 0) {
      const sine = height(moon.altitude);
      const moonlight = moon.fraction ** 1.65 * (1 - cloud) ** 1.65 * (1 - smooth(-9, RAY_ELEVATION_MIN, elevation));
      moonLift = moonlight * sine ** .7;
      if (moon.altitude > MOON_ELEVATION_MIN && moon.fraction >= MOON_MIN_ILLUMINATION && moonlight > 0) {
        const low = warmthOf(sine);
        source = {
          azimuth: moon.azimuth, elevation: moon.altitude, lunar: 1,
          color: linear(mix([141, 187, 255], [192, 177, 193], low)),
          intensity: .296 * moonlight * sine ** .55 * smooth(MOON_ELEVATION_MIN, 6, moon.altitude),
          haze: .18 + .82 * cloud + .2 * low * (1 - cloud),
        };
      }
    }
  }
  const ambient = realistic ? ambientAt(elevation, moonLift)
    : fixedAmbient[preset === 'night' || preset === 'twilight' ? preset : 'day'];
  return { ambient, source };
}
