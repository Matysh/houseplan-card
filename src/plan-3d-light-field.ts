import { RoomReflections } from './finishes/room-probes';
import { InstancedMesh, Mesh, Scene, type Camera, CanvasTexture, Color, DataTexture, EquirectangularReflectionMapping, FloatType, LinearFilter, MeshBasicMaterial, NearestFilter, RGBAFormat, RGFormat,
  PMREMGenerator, Vector4, type WebGLRenderTarget, type WebGLRenderer, type MeshStandardMaterial, type MeshBasicMaterialParameters } from 'three';
import type { LightBounds, LowLightWall } from './glow-scene';
import type { PlanPoint } from './iso-projection';
import { isoOpeningMasonry, type IsoOpeningBasis } from './iso-openings';
import { packFloorMask } from './plan-3d-floor-mask';
import { grainShader, grainTexture, type SurfaceGrain } from './plan-3d-surface-grain';
import { Plan3dPhysicalShadows, PHYSICAL_SHADOW_GLSL, LED_SHADOW_PROBE_TEXELS,
  LED_SHADOW_REDUCED_PROBES_PER_STRIP } from './plan-3d-physical-shadows';
import { relativeLightPower, lightMaskTileSize, LIGHT_MASK_PAD, POINT_SHADOW_SOFTNESS_CM } from './plan-3d-light-quality';

export interface PlanLightFieldSource {
  lowWalls?: readonly LowLightWall[];
  key: string;
  color: string;
  intensity: number;
  receivers?: LightBounds;
  radius: number;
  /** One point for a lamp; a continuous polyline for an LED strip. */
  points: readonly (readonly number[])[];
  shadowOnly?: boolean;
  /** Emission height in world units; absent for ordinary Glow. */
  ribbon?: { levels?: number[]; height: number; automatic: boolean };
  visible: readonly string[];
  /** Bare transport. LED fan paths already represent transport. */
  wallVisible?: readonly string[];
  rule?: CanvasFillRule;
  floorClip?: readonly string[] | null;
  entering: boolean;
  leaving: boolean;
}

type WorldVector = readonly [x: number, height: number, z: number];

/** Transformed emitting rectangle in world units. The two orthogonal half-axes
 * include rotation and scale. Zero axes describe a point or a line. */
export interface LightSurface {
  center: WorldVector;
  halfU: WorldVector;
  halfV: WorldVector;
}

export interface Plan3dLight {
  haze?: number;
  fog?: number;
  /** Lunar fraction of the window light, blended during sky transitions. */
  lunar?: number;
  levels?: number[];
  lowWalls?: readonly LowLightWall[];
  id?: string;
  /** A model replaces the marker with its luminous parts, never its mount.
   * One shared transport mask covers their union. */
  surfaces?: readonly LightSurface[];
  /** #1778: full beam angle around a world direction. */
  beam?: { axis: readonly [number, number, number]; degrees: number };
  /** #1778: the body with this owner does not block its own light. */
  owner?: string;
  /** Plan points for ordinary lamps, strips and solar apertures. */
  points: readonly PlanPoint[];
  height: number;
  /** Artificial power control expressed in plan units. Never a clipping distance. */
  receivers?: LightBounds;
  radius: number;
  color: string | import('./plan-3d-sky').SkyRGB;
  intensity: number;
  visible: readonly string[];
  wallVisible?: readonly string[];
  wallClip?: readonly string[] | null;
  ribbon?: boolean;
  /** Dark reservation for an LED whose geometric samples must stay in the atlas. */
  shadowOnly?: boolean;
  /** Placement mode only. Auto uses the same spatial falloff. */
  automaticRibbon?: boolean;
  rule?: CanvasFillRule;
  floorClip?: readonly string[] | null;
  sun?: { inward: PlanPoint; direction: [number, number, number]; bottom: number; top: number };
}

const INITIAL_TILE = 128;
const LED_RECEIVER_MASK_SIDE = 512;
const PAD = LIGHT_MASK_PAD;
const SOLAR_FEATHER_TEXELS = 4;
const STRIDE = 1024;
const LIGHT_TEXELS = 9;
const NO_OPENINGS: readonly IsoOpeningBasis[] = [];
type MaskBounds = LightBounds;
type PortalLimit = { data: readonly number[]; bounds: MaskBounds };
/** The planar mask decides which spans transmit. Check the actual sill
 * and head for both a single window and each part of a mixed opening. */
export function openingLightPortalLimits(openings: readonly IsoOpeningBasis[]): PortalLimit[] {
  function portal(basis: IsoOpeningBasis, lower: number, upper: number): PortalLimit[] {
    if (!(basis.face.depth > 1e-9) || lower <= 0 && upper < 0) return [];
    const { center, tangent, start, end } = basis.axis;
    const halfSpan = Math.hypot(end[0] - start[0], end[1] - start[1]) / 2;
    const halfDepth = basis.face.depth / 2;
    const ring = [basis.face.selectedStart, basis.face.selectedEnd, basis.face.oppositeStart, basis.face.oppositeEnd];
    const xs = ring.map(point => point[0]), ys = ring.map(point => point[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return [{ data: [...center, ...tangent, halfSpan, halfDepth, upper, lower],
      bounds: [x, y, Math.max(...xs) - x, Math.max(...ys) - y] }];
  }
  return openings.flatMap(basis => {
    if (basis.sections || basis.type === 'window') return (basis.sections ?? [basis]).flatMap(section => portal(section,
      section.hiddenByCut ? section.wallHeight : section.windowProfile?.frameBottom ?? 0,
      section.apertureTop < section.wallHeight ? section.apertureTop : -1));
    const body = isoOpeningMasonry(basis);
    return body && body.top > body.bottom ? portal(basis, 0, body.bottom) : [];
  });
}

function overlaps([x, y, w, h]: MaskBounds, [xx, yy, ww, hh]: MaskBounds): boolean {
  return x <= xx + ww && xx <= x + w && y <= yy + hh && yy <= y + h;
}
// Include the complete segment between any emitting part and either kind
// of receiver when culling low walls and openings, including clipped floors.
function rayBounds(source: Plan3dLight, ...masks: MaskBounds[]): MaskBounds {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  if (source.surfaces?.length) {
    for (const { center, halfU, halfV } of source.surfaces) {
      const dx = Math.abs(halfU[0]) + Math.abs(halfV[0]);
      const dz = Math.abs(halfU[2]) + Math.abs(halfV[2]);
      minX = Math.min(minX, center[0] - dx); maxX = Math.max(maxX, center[0] + dx);
      minY = Math.min(minY, center[2] - dz); maxY = Math.max(maxY, center[2] + dz);
    }
  } else for (const [x, y] of source.points) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  for (const [x,y,w,h] of masks) {
    minX = Math.min(minX,x); minY = Math.min(minY,y);
    maxX = Math.max(maxX,x+w); maxY = Math.max(maxY,y+h);
  }
  return [minX,minY,maxX-minX,maxY-minY];
}

function sourceBounds(source: Plan3dLight, visibility = source.visible): MaskBounds {
  // Polygon fans narrow the tile to the visible geometry. Free LED arcs
  // have no polygon bounds, so clip their raster to the actual plan.
  const extent = source.receivers;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const path of visibility) {
    if (extent && /[Aa]/.test(path)) return extent;
    const coordinates = path.replace(/[HV]\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/g, axis => {
      const n = Number(axis.slice(1));
      if (axis[0] === 'H') { left = Math.min(left,n); right = Math.max(right,n); }
      else { top = Math.min(top,n); bottom = Math.max(bottom,n); }
      return ' ';
    });
    const xy = coordinates.match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/gi)?.map(Number) ?? [];
    for (let i=0; i+1<xy.length; i+=2) {
      left = Math.min(left, xy[i]); top = Math.min(top, xy[i+1]);
      right = Math.max(right, xy[i]); bottom = Math.max(bottom, xy[i+1]);
    }
  }
  if (extent) {
    left = Math.max(left,extent[0]); top = Math.max(top,extent[1]);
    right = Math.min(right,extent[0]+extent[2]); bottom = Math.min(bottom,extent[1]+extent[3]);
  }
  if (right > left && bottom > top) return [left, top, right-left, bottom-top];
  if (source.sun) {
    const [x,y,w,h] = rayBounds(source), r = source.radius;
    return [x-r,y-r,w+2*r,h+2*r];
  }
  return extent ?? [0,0,1,1];
}

function dataTexture(values: number[], previous?: DataTexture): DataTexture {
  const row = Math.max(1, Math.ceil(values.length / (STRIDE * 4)));
  const data = previous?.image.height === row ? previous.image.data as Float32Array : new Float32Array(row * STRIDE * 4);
  data.set(values);
  const texture = data === previous?.image.data ? previous : new DataTexture(data, STRIDE, row, RGBAFormat, FloatType);
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

// A small neutral studio. Filter once, before the first model draw, never
// during a material switch, a camera gesture or a furniture recolor.
function studioMap(renderer: WebGLRenderer): WebGLRenderTarget {
  const w = 256, h = 128, pixels = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = (y + .5) / h, u = (x + .5) / w;
    const panel = Math.abs(v - .61) < .14 && (Math.abs(u - .26) < .045 || Math.abs(u - .69) < .085);
    const light = panel ? 248 : Math.round(14 + 72 * v * v + (v > .83 ? 64 : 0));
    pixels.set([light, light, light, 255], (y * w + x) * 4);
  }
  const studio = new DataTexture(pixels, w, h);
  studio.mapping = EquirectangularReflectionMapping;
  studio.minFilter = studio.magFilter = LinearFilter;
  studio.needsUpdate = true;
  const generator = new PMREMGenerator(renderer);
  try {
    return generator.fromEquirectangular(studio);
  } finally {
    generator.dispose();
    studio.dispose();
  }
}

const LIGHT_GLSL = `
  varying vec3 vHpWorld;
  varying vec3 vHpNormal;
  uniform sampler2D uHpMasks;
  uniform sampler2D uHpWallMasks;
  uniform sampler2D uHpLights;
  uniform int uHpLightCount;
  uniform float uHpTileCount;
  uniform float uHpMaskSize;
  uniform float uHpCentimeter;
  uniform float uHpMeter;
  uniform float uHpNormalOffset;
  uniform bool uHpLedReceiversRestricted;
  uniform sampler2D uHpLedReceiverMask;
  uniform vec4 uHpLedReceiverBounds;
  uniform vec3 uHpSky;
  uniform float uHpNightTint;
  uniform float uHpSkyGrey;
  uniform bool uHpMoonInScene;
  uniform float uHpSideShade;
  uniform bool uHpFloorPaint;
  uniform bool uHpGlassReceiver;
  vec4 hpData(int index) {
    return texelFetch(uHpLights, ivec2(index % ${STRIDE}, index / ${STRIDE}), 0);
  }
  vec2 hpMaskUv(float slot, vec2 uv) {
    vec2 tile = vec2(mod(slot,uHpTileCount),floor(slot/uHpTileCount));
    return (tile + (${PAD}.0 + uv * (uHpMaskSize - ${PAD * 2}.0)) / uHpMaskSize) / uHpTileCount;
  }
  float hpSolarReceiver(float slot, vec4 bounds, vec2 probe, vec2 probeDx, vec2 probeDy, float softness) {
    vec2 uv = (probe - bounds.xy) / bounds.zw;
    if (any(lessThan(uv,vec2(0.0))) || any(greaterThan(uv,vec2(1.0)))) return 0.0;
    vec2 sampleUv = hpMaskUv(slot,uv);
    float encoded = texture2D(uHpMasks,sampleUv).r;
    if (encoded <= .5) return 0.0;
    if (encoded >= 1.0) return 1.0;

    // The distance band is in tile texels. Convert along the actual edge
    // normal because the rectangular receiver can stretch the tile.
    float distance = (encoded - .5) * (2.0 * ${SOLAR_FEATHER_TEXELS}.0);
    vec2 worldPerTexel = bounds.zw / (uHpMaskSize - ${PAD * 2}.0);
    float minWorldPerTexel = min(worldPerTexel.x,worldPerTexel.y);
    float worldFade = 2.0 * softness;
    float maxFootprint = 1.25 * (length(probeDx) + length(probeDy));
    if (distance * minWorldPerTexel >= max(worldFade,maxFootprint)) return 1.0;

    float stepSize = 1.0 / (uHpTileCount * uHpMaskSize);
    vec2 du = vec2(stepSize,0.0), dv = vec2(0.0,stepSize);
    vec2 tileGradient = vec2(
      texture2D(uHpMasks,sampleUv+du).r - texture2D(uHpMasks,sampleUv-du).r,
      texture2D(uHpMasks,sampleUv+dv).r - texture2D(uHpMasks,sampleUv-dv).r);
    float tileLength = length(tileGradient);
    float unit = minWorldPerTexel, footprint = maxFootprint;
    if (tileLength > .00001) {
      vec2 worldGradient = tileGradient / worldPerTexel;
      float worldLength = length(worldGradient);
      vec2 normal = worldGradient / worldLength;
      unit = tileLength / worldLength;
      footprint = 1.25 * (abs(dot(normal,probeDx)) + abs(dot(normal,probeDy)));
      // Filter the raster contour along its tangent to suppress sub-texel
      // ripples without widening the transition normal to the edge.
      vec2 tangent = vec2(-tileGradient.y,tileGradient.x) * (stepSize * 1.25 / tileLength);
      float alongEdge = (2.0 * encoded + texture2D(uHpMasks,sampleUv+tangent).r
        + texture2D(uHpMasks,sampleUv-tangent).r) * .25;
      distance = (alongEdge - .5) * (2.0 * ${SOLAR_FEATHER_TEXELS}.0);
    }
    // Feather entirely on the receiving side, with no glow in the next room.
    float fade = min(max(worldFade,footprint), ${SOLAR_FEATHER_TEXELS}.0 * unit);
    return smoothstep(0.0,fade,distance * unit);
  }
  vec3 hpAxisOffset(vec3 offset, vec4 axis) {
    return axis.xyz * clamp(dot(offset,axis.xyz)*axis.w,-1.0,1.0);
  }
  bool hpLowWallBlocks(vec3 emitter, vec3 receiver, vec2 rows) {
    if (rows.y <= 0.0) return false;
    vec2 ray = receiver.xz - emitter.xz;
    for (int j = 0; j < int(rows.y); j++) {
      vec4 edge = hpData(int(rows.x) + j * 2);
      float top = hpData(int(rows.x) + j * 2 + 1).x;
      vec2 side = edge.zw - edge.xy, offset = edge.xy - emitter.xz;
      float cross = ray.x * side.y - ray.y * side.x;
      if (abs(cross) < .000001) continue;
      float t = (offset.x * side.y - offset.y * side.x) / cross;
      float u = (offset.x * ray.y - offset.y * ray.x) / cross;
      float height = mix(emitter.y, receiver.y, t);
      // Do not shadow a surface by its own end point or the emitting face.
      if (t > .00001 && t < .99999 && u >= 0.0 && u <= 1.0 && height >= 0.0 && height < top - .0001) return true;
    }
    return false;
  }
  bool hpOpeningBlocks(vec2 from, vec2 to, float fromHeight, float toHeight, vec4 portals) {
    if (portals.y <= 0.0 || (max(fromHeight, toHeight) <= portals.z &&
        (portals.w <= 0.0 || min(fromHeight, toHeight) >= portals.w))) return false;
    int first = int(portals.x);
    for (int door = 0; door < int(portals.y); door++) {
      vec4 span = hpData(first + door * 2 + 1);
      // A low sill elsewhere shouldn't force clipping through every door.
      if ((span.z < 0.0 || max(fromHeight, toHeight) <= span.z)
          && (span.w <= 0.0 || min(fromHeight, toHeight) >= span.w)) continue;
      vec4 axis = hpData(first + door * 2);
      vec2 normal = vec2(-axis.w, axis.z);
      vec2 a = from - axis.xy, b = to - axis.xy;
      float d0 = dot(a, normal), d1 = dot(b, normal);
      // Clip to the open interior of the wall. A strip on a face lights
      // its own side, but a ray directed into the lintel starts inside
      // the slab at t=0. A ray parallel to the face may also start inside.
      // Interpolated face coordinates and the axis lose a few float
      // bits on large plans. Touching the lit face is not a crossing.
      float eps = max(.0001, max(abs(axis.x),abs(axis.y)) * .000002);
      if (min(d0,d1) >= span.y - eps || max(d0,d1) <= -span.y + eps) continue;
      float enter = 0.0, exit = 1.0;
      if (abs(d1-d0) >= eps) {
        vec2 slab = (vec2(-span.y, span.y) - d0) / (d1 - d0);
        enter = max(enter, min(slab.x, slab.y));
        exit = min(exit, max(slab.x, slab.y));
      }
      float along = dot(a, axis.zw), tangentStep = dot(b - a, axis.zw);
      if (abs(tangentStep) < eps) {
        if (abs(along) > span.x) continue;
      } else {
        vec2 limits = (vec2(-span.x, span.x) - along) / tangentStep;
        enter = max(enter, min(limits.x, limits.y));
        exit = min(exit, max(limits.x, limits.y));
      }
      if (enter >= exit) continue;
      // Test the actual intersection interval, including a diagonal ray
      // that enters or exits the head through one of its jamb planes.
      vec2 height = mix(vec2(fromHeight), vec2(toHeight), vec2(enter, exit));
      if (span.z >= 0.0 && max(height.x, height.y) > span.z + eps) return true;
      if (span.w > 0.0 && min(height.x, height.y) < span.w - eps) return true;
    }
    return false;
  }
  #if defined(HP_EXTENDED_EMITTERS) && !defined(HP_MODEL_PBR) && !defined(HP_ARCHITECTURAL_RECEIVER)
  // Ordinary faces see an extended strip, even when its nearest point
  // passes behind the face. Integrate the positive incidence over each
  // segment, weighted by 1/(distance^2 + sourceSize^2). The denominator
  // makes the result independent of subdivisions and keeps one falloff.
  vec2 hpStripIncidence(vec3 a, vec3 b, vec3 N, float size2) {
    vec3 span = b - a;
    float len = length(span);
    if (len < .000001) return vec2(0.0);
    vec3 axis = span / max(len,1.e-6);
    float lo = dot(a, axis), hi = lo + len;
    vec3 offset = a - axis * lo;
    float h2 = max(dot(offset, offset) + size2, 1.e-10);
    float h = sqrt(h2);
    float weight = atan(h * len, h2 + lo * hi) / h;
    float na = dot(N, a), nb = dot(N, b);
    if (max(na,nb) <= 0.0) return vec2(0.0,weight);
    // Clip only the part behind the receiver's tangent plane.
    if (na < 0.0) lo = mix(lo,hi,-na/max(nb-na,1.e-10));
    else if (nb < 0.0) hi = mix(lo,hi,na/max(na-nb,1.e-10));
    vec2 ends = vec2(lo,hi);
    vec2 inv = inversesqrt(h2 + ends * ends);
    float integral = dot(N,offset) * (hi * inv.y - lo * inv.x) / h2
                   + dot(N,axis) * (inv.x - inv.y);
    return vec2(clamp(integral,0.0,weight),weight);
  }
  #endif
  #if defined(HP_PHYSICAL_SHADOWS) && defined(HP_EXTENDED_EMITTERS)
  // Each stratum owns equal emitter length. Integrate its geometric visibility
  // with the same softened distance weighting as the continuous line. Keep
  // one power curve for the entire strip, including around bends.
  vec4 hpStripLight(vec4 meta, vec3 N, float size2, bool softFace,
                    bool floorReceiver, out float fraction) {
    vec3 receiver=vHpWorld+N*uHpLedBias;
    float total=0.0, possible=0.0, lit=0.0;
    vec3 direction=vec3(0.0);
    for (int j=0;j<int(meta.w);j++) {
      int row=int(meta.z)+${LED_SHADOW_PROBE_TEXELS}*j;
      vec4 origin=hpLedData(row);
      vec3 delta=origin.xyz-vHpWorld;
      float weight=1.0/(dot(delta,delta)+size2);
      total+=weight;
      float front=dot(N,delta);
      if ((floorReceiver && delta.y < 0.0) || front < (softFace ? -uHpNormalOffset : 0.0)) continue;
      float cosine=sqrt((front*front+(softFace?size2:0.0))*weight);
      float contribution=weight*cosine;
      possible+=contribution;
      float unblocked=hpStripTap(row+1,receiver-origin.xyz,N,origin.w);
      lit+=contribution*unblocked;
      direction+=delta*(weight*sqrt(weight)*unblocked);
    }
    fraction=lit/max(possible,1.e-20);
    return vec4(direction,lit/max(total,1.e-20));
  }
  #endif
  vec2 hpArtificialMaskUv(vec2 position, vec2 probe, vec3 N, vec4 bounds, bool wall, bool ribbon) {
    vec2 samplePoint = probe;
    if (wall) {
      float texel = 1.0 / max(length(N.xz / bounds.zw) * (uHpMaskSize - ${PAD * 2}.0), .0001);
      #if defined(HP_ARCHITECTURAL_RECEIVER) || defined(HP_PBR_WALL_FINISH)
        // Sample beyond the filtered boundary of the plan mask. A grid-pitch
        // cap can leave this probe inside a partial texel on fine-scale
        // plans: solid walls then dim while the aperture's lintel stays lit.
        // Actual obstruction at the receiver still comes from 3D shadows
        // and the physical door-head test, at the unshifted world position.
        float inward = max(uHpNormalOffset, ribbon
          ? min(.84 * texel, max(.8, uHpNormalOffset * 48.0)) : 1.45 * texel);
      #else
        float inward = max(uHpNormalOffset, min(.84 * texel, max(.8, uHpNormalOffset * 48.0)));
      #endif
      samplePoint = position + N.xz * inward;
    }
    return (samplePoint - bounds.xy) / bounds.zw;
  }
  // Linear luminance incident on this fragment, after occlusion. Preserve the
  // window pattern in deep shadows, fade it smoothly under artificial light.
  const vec3 hpLuma = vec3(.2126, .7152, .0722);
  float hpMoonVisibility(float localLight) {
    float ratio = localLight / .048;
    return 1.0 / (1.0 + ratio * ratio);
  }
  #ifdef HP_MODEL_PBR
  vec3 hpModelLight(PhysicalMaterial material, vec3 geometryPosition, vec3 geometryNormal,
                    vec3 geometryViewDir, inout ReflectedLight reflectedLight) {
  #else
  vec3 hpLit(vec3 base, float ambientScale) {
  #endif
    vec3 N = normalize(vHpNormal) * (gl_FrontFacing ? 1.0 : -1.0);
    bool floorReceiver = vHpWorld.y == 0.0 && N.y > .999;
    vec2 position = vHpWorld.xz;
    vec2 probe = position + N.xz * uHpNormalOffset;
    // Derivatives are taken before the per-light visibility branches.
    vec2 probeDx = dFdx(probe), probeDy = dFdy(probe);
    float receiverPixel = .5 * (length(dFdx(vHpWorld)) + length(dFdy(vHpWorld)));
    #ifndef HP_MODEL_PBR
      vec3 remaining = vec3(1.0);
      vec3 reflected = vec3(1.0);
    #endif
    float localLight = 0.0;
    bool meterLocalLight = uHpNightTint > 0.0 || uHpMoonInScene;
    bool wall = abs(N.y) < .01;
    bool cap = false;
    #ifdef HP_ARCHITECTURAL_RECEIVER
      cap = N.y > .999 && !floorReceiver;
    #endif
    for (int i = 0; i < uHpLightCount; i++) {
      int index = i * ${LIGHT_TEXELS};
      vec4 sun = hpData(index + 3);
      bool solar = sun.z > 0.0;
      bool ribbon = sun.w < 0.0;
      // A dark reservation retains geometry but never samples the light masks.
      vec4 pigment = hpData(index + 2);
      if (pigment.a <= 0.0) continue;
      bool stripDepth = false;
      #if defined(HP_PHYSICAL_SHADOWS) && defined(HP_EXTENDED_EMITTERS)
        vec4 strip = vec4(0.0);
        if (ribbon && uHpLedTexel > 0.0) strip = hpLedData(i);
        stripDepth = strip.w > 0.0;
      #endif
      // Room preferences limit who receives light, not what blocks a ray.
      // Use this independent mask only when the physical path is active.
      if (stripDepth && uHpLedReceiversRestricted) {
        vec2 receiver = position + (wall ? N.xz * uHpNormalOffset : vec2(0.0));
        vec2 uv = (receiver-uHpLedReceiverBounds.xy)/uHpLedReceiverBounds.zw;
        if (any(lessThan(uv,vec2(0.0))) || any(greaterThan(uv,vec2(1.0)))
            || texture2D(uHpLedReceiverMask,uv).a < .5) continue;
      }
      float visible = 1.0;
      vec4 maskData = hpData(index+7);
      if (!solar && !stripDepth) {
        vec4 bounds = hpData(index + (wall || cap ? 4 : 0));
        vec2 uv = hpArtificialMaskUv(position,probe,N,bounds,wall,ribbon);
        // Reject exactly the same receivers before loading this source's
        // optical parameters, pigment, and path points.
        if (any(lessThan(uv,vec2(0.0))) || any(greaterThan(uv,vec2(1.0)))) continue;
        maskData = hpData(index+7);
        vec2 maskUv = hpMaskUv(maskData.y,uv);
        if (wall || cap) visible = texture2D(uHpWallMasks,maskUv).a;
        else {
          vec2 mask = texture2D(uHpMasks,maskUv).rg;
          visible = floorReceiver ? smoothstep(.25,.75,mask.r) : mask.g;
        }
        if (visible < .001) continue;
      }
      vec4 optical = hpData(index + 1);
      int start = int(optical.z), count = int(optical.w);
      vec2 next = hpData(start).xy;
      vec3 emitter = vec3(next.x, optical.y, next.y);
      vec3 delta;
      int shadowPart = 0;
      vec3 shadowOrigin = emitter;
      float fall = 1.0, incidence = 1.0, solarSoftness = 0.0;
      float solarFloorY = 1.0, skyScatter = 0.0;
      if (solar) {
        // Parallel transport through the entire vertical aperture. The sun
        // has no distance falloff: geometry alone bounds its reach.
        vec4 solarData = hpData(index + 6);
        vec3 direction = normalize(solarData.xyz);
        if (floorReceiver && solarData.w == 0.0) solarFloorY = direction.y;
        float denominator = -dot(sun.xy,direction.xz);
        if (denominator <= .00001 || count < 2) continue;
        float distanceToPlane = dot(sun.xy, position-next) / denominator;
        if (distanceToPlane < -.001) continue;
        vec3 apertureHit = vHpWorld + direction * distanceToPlane;
        vec2 edge = hpData(start+1).xy-next;
        float along = dot(apertureHit.xz-next,edge)/max(dot(edge,edge),.00001);
        maskData = hpData(index+7);
        float edgeDistance = min(min(along,1.0-along)*length(edge),
          min(apertureHit.y-solarData.w,maskData.x-apertureHit.y));
        // A small penumbra grows with travel from the glass. Screen-space
        // coverage also antialiases the aperture at low zoom and high DPI.
        #ifdef HP_WINDOW_OPTICS
        float haze = max(0.0, sun.w);
        float spread = haze * haze;
        float width = length(edge), height = maskData.x - solarData.w;
        float reach = max(0.0,distanceToPlane);
        // Limit the direct lobe to the padded physical depth map. Broad
        // skylight is indirect, with no projected rectangle or hard frame.
        solarSoftness = min(.085 * max(width,height),
          (.65 + 3.5 * haze) * uHpCentimeter + reach * (.004 + .06 * spread));
        float softness = max(solarSoftness, fwidth(edgeDistance)*1.25);
        float diffuseWeight = smoothstep(.26, .97, haze);
        visible = (1.0 - diffuseWeight) * smoothstep(-softness,softness,edgeDistance);
        if (diffuseWeight > 0.0) {
          vec2 offset = position - next - .5 * edge;
          float inward = max(0.0, dot(offset,sun.xy));
          float lateral = dot(offset,edge)/max(width,.001);
          float rise = vHpWorld.y - .5 * (maskData.x + solarData.w);
          float fog = clamp(optical.y, 0.0, 1.0);
          // Keep the soft core inside the room even for high sills.
          float core = .27 * fog * min(height, max(0.0, -rise));
          vec3 footprint = mix(vec3(.56 * width + .16 * height, 1.18 * height, 1.12 * height),
                               vec3(.46 * width + .105 * height, .86 * height, 1.72 * height), fog);
          vec3 q = vec3(lateral, inward - core, rise) / max(vec3(.01), footprint);
          skyScatter = diffuseWeight * exp(-dot(q,q)) * min(1.0, 2.0 * width / max(height,.001));
        }
        if (visible + skyScatter < .001) continue;
        if (sun.z > 1.5) {
          float receiver = hpSolarReceiver(maskData.y,hpData(index),probe,probeDx,probeDy,.65*uHpCentimeter);
          visible *= receiver;
          skyScatter *= receiver;
          if (visible + skyScatter < .001) continue;
        }
        #else
          solarSoftness = .7 * uHpCentimeter + max(0.0,distanceToPlane)*.004;
          float softness = max(solarSoftness, fwidth(edgeDistance)*1.25);
          visible = smoothstep(-softness,softness,edgeDistance);
          if (visible < .001) continue;
          if (sun.z > 1.5) {
            visible *= hpSolarReceiver(maskData.y,hpData(index),probe,probeDx,probeDy,solarSoftness);
            if (visible < .001) continue;
          }
        #endif
        delta = direction;
        incidence = uHpGlassReceiver ? abs(dot(N,direction)) : max(dot(N,direction),0.0);
      } else {
        float a2=.0625*uHpMeter*uHpMeter;
        #if defined(HP_PHYSICAL_SHADOWS) && defined(HP_EXTENDED_EMITTERS)
          vec4 stripLight=vec4(0.0);
          float stripFraction=0.0;
          if (stripDepth) {
            bool softFace=floorReceiver;
            #ifdef HP_ARCHITECTURAL_RECEIVER
              softFace=softFace || wall;
            #endif
            stripLight=hpStripLight(strip,N,a2,softFace,floorReceiver,stripFraction);
            // Falloff and continuous line incidence cannot contribute when
            // every probe is blocked or points away from this receiver.
            if (stripFraction<=0.0) continue;
          }
        #endif
        vec2 stripResponse = vec2(0.0);
        #ifdef HP_EXTENDED_EMITTERS
        if (sun.w > 0.0) {
          // A compound emitter contributes once, from the closest luminous
          // point. Gaps between shades are not luminous segments.
          float best = 0.0;
          for (int part=0;part<count;part++) {
            int row = start + 3*part;
            vec3 center = hpData(row).xyz, offset = vHpWorld-center;
            vec3 point = center + hpAxisOffset(offset,hpData(row+1)) + hpAxisOffset(offset,hpData(row+2));
            vec3 ray = point-vHpWorld;
            float d2 = dot(ray,ray);
            if (part == 0 || d2 < best) {
              best = d2; emitter = point;
              shadowOrigin = center; shadowPart = part;
            }
          }
        } else if (count > 1) {
          vec3 prev = hpData(start).xzy;
          emitter = prev;
          float best = ribbon && floorReceiver && !stripDepth ? 1.e30 : dot(prev-vHpWorld,prev-vHpWorld);
          for (int segment=1;segment<count;segment++) {
            vec3 a=prev, b=hpData(start+segment).xzy;
            prev=b;
            // Only the above-floor part can illuminate the top of solid
            // flooring in the fallback. Preserve valid crossing segments.
            if (ribbon && floorReceiver && !stripDepth) {
              if (max(a.y,b.y) < vHpWorld.y) continue;
              if (a.y < vHpWorld.y) a=mix(a,b,(vHpWorld.y-a.y)/(b.y-a.y));
              else if (b.y < vHpWorld.y) b=mix(b,a,(vHpWorld.y-b.y)/(a.y-b.y));
            }
            #if !defined(HP_MODEL_PBR) && !defined(HP_ARCHITECTURAL_RECEIVER)
              if (ribbon && !floorReceiver)
                stripResponse += hpStripIncidence(a-vHpWorld,b-vHpWorld,N,a2);
            #endif
            vec3 ab=b-a;
            float t=clamp(dot(vHpWorld-a,ab)/max(dot(ab,ab),.000001),0.0,1.0);
            vec3 point=a+t*ab; float dd=dot(point-vHpWorld,point-vHpWorld);
            if (dd<best) { best=dd; emitter=point; }
          }
          if (best==1.e30) continue;
        }
        #endif
        delta=emitter-vHpWorld;
        if (ribbon && floorReceiver && !stripDepth && delta.y < 0.0) continue;
        if (!stripDepth && wall && stripResponse.y == 0.0 && dot(N.xz,delta.xz)<(ribbon ? -uHpNormalOffset : .00001)) continue;
        // A 25 cm effective source softens the inverse square singularity.
        // Use the nearest point once for falloff, even with multiple shadow origins.
        float d2=dot(delta,delta);
        fall=optical.x/(d2+a2);
        #if defined(HP_PHYSICAL_SHADOWS) && defined(HP_EXTENDED_EMITTERS)
        if (stripDepth) {
          #ifdef HP_MODEL_PBR
            visible*=stripFraction;
            delta=stripLight.xyz/max(length(stripLight.xyz),1.e-24);
          #else
            incidence=stripResponse.y>0.0 ? stripFraction*stripResponse.x/max(stripResponse.y,1.e-20) : stripLight.w;
          #endif
        }
        #endif
        #ifndef HP_MODEL_PBR
          // At grazing incidence a finite source still subtends an angle.
          // Coplanar masonry tops, including door heads, must remain dark.
          float front=max(dot(N,delta),0.0);
          if (!stripDepth) {
            if (stripResponse.y > 0.0) incidence = stripResponse.x / max(stripResponse.y,1.e-20);
            else incidence=floorReceiver || (wall && ribbon)
              ? sqrt((front*front+a2)/(d2+a2))
              : front*inversesqrt(max(d2,1.e-12));
          }
        #endif
      }
      // Avoid a power-dependent cutoff. Even weak lights can add up.
      #ifdef HP_MODEL_PBR
        vec3 lightDir = mat3(viewMatrix) * (delta / max(length(delta), .00001));
        // Match Three's direct response in view space, including normal maps.
        // Clearcoat can have a different normal from the underlying material.
        #ifndef USE_CLEARCOAT
          if (!solar && dot(geometryNormal,lightDir) <= 0.0) continue;
        #endif
      #else
        if (solar ? incidence*(visible + skyScatter) < .001 : incidence <= 0.0) continue;
      #endif
      if (!solar && !stripDepth) {
        // A finite wall or aperture can block even a point light:
        // the depth filter alone cannot resolve every grazing ray.
        if (hpLowWallBlocks(emitter,vHpWorld,maskData.zw)) continue;
        if (hpOpeningBlocks(emitter.xz,position,emitter.y,vHpWorld.y,hpData(index+5))) continue;
      }
      // Both emitter kinds use the same geometry depth test and material
      // response. Blocking one source never darkens light from another.
      #ifdef HP_PHYSICAL_SHADOWS
        #ifdef HP_WINDOW_OPTICS
        if (!stripDepth && visible > .0) visible *= hpPhysicalVisibility(i,shadowPart,vHpWorld,N,shadowOrigin,solarSoftness,receiverPixel,solarFloorY);
        #else
        if (!stripDepth) visible *= hpPhysicalVisibility(i,shadowPart,vHpWorld,N,shadowOrigin,solarSoftness,receiverPixel,solarFloorY);
        #endif
      #endif
      visible += skyScatter;
      if (!solar) {
        vec4 beam = hpData(index+8);
        if (beam.w > -1.5) visible *= smoothstep(beam.w, mix(beam.w,1.0,.35), dot(beam.xyz,-delta)/max(length(delta),.00001));
        if (visible < .001) continue;
      }
      float energy = 1.20*pigment.a*visible*fall;
      #ifdef HP_WINDOW_OPTICS
        if (solar && maskData.z > 0.0) energy *= mix(1.0, hpMoonVisibility(localLight), maskData.z);
      #endif
      #ifdef HP_MODEL_PBR
        if (visible == 0.0) continue;
        // Three applies the (potentially normal-mapped) cosine exactly once.
        if (!solar) {
          energy /= 1.0 + energy;
          if (meterLocalLight) localLight += dot(pigment.rgb,hpLuma) * energy * max(0.0, dot(geometryNormal,lightDir));
        }
        IncidentLight lamp;
        lamp.direction = lightDir;
        lamp.color = pigment.rgb * (PI * energy);
        lamp.visible = true;
        RE_Direct_Physical(lamp, geometryPosition, geometryNormal, geometryViewDir,
#ifdef HP_FINISH_CLEARCOAT
                           geometryNormal, material, reflectedLight);
#else
                           vec3(0.), material, reflectedLight);
#endif
      #else
      energy *= incidence;
      energy = solar ? clamp(energy,0.0,1.0) : energy/(1.0+energy);
      if (meterLocalLight && !solar) localLight += dot(pigment.rgb,hpLuma) * energy;
      remaining *= 1.0-pigment.rgb*energy;
      reflected *= 1.0-(1.0-pigment.rgb)*energy*.48;
      #endif
    }
    // Neutralize only the cool night tint, preserving ambient luminance.
    vec3 localSky = uHpSky;
    if (uHpNightTint > 0.0 && localLight > 0.0)
      localSky = mix(uHpSky,vec3(uHpSkyGrey),uHpNightTint*(1.0-hpMoonVisibility(localLight)));
    #ifdef HP_MODEL_PBR
    return localSky;
    #else
    // Architectural ambient describes orientation, not a synthetic emitter.
    // Keep it anchored in plan space so rotating the view doesn't recolor a wall.
    float ambient = mix(1.0, .78 + .21 * max(0.0, dot(N, normalize(vec3(-.9, .24, .55)))),
      uHpSideShade * (1.0 - abs(N.y)));
    return (1.0 - (1.0 - base * ambient * ambientScale * localSky) * remaining) * mix(vec3(1.0), reflected, base);
    #endif
  }
`;

/** Position/visibility textures are world data. Moving the camera never
 * touches them. Color-only changes leave the cached aperture mask alone. */
export class Plan3dLightField {
  private readonly floorMaskContext: CanvasRenderingContext2D;
  private readonly wallContext: CanvasRenderingContext2D;
  private readonly floorContext: CanvasRenderingContext2D;
  private tile = INITIAL_TILE;
  private floorDistances = new Float32Array(INITIAL_TILE * INITIAL_TILE);
  private masks: DataTexture;
  private wallMasks: CanvasTexture;
  private texture: DataTexture | undefined;
  private maskFormatDirty = true;
  private maskSlots: readonly number[] = [];
  private maskRecipes: readonly string[] = [];
  private maskGrid = 1;
  private bounds: MaskBounds[] = [];
  private wallBounds: MaskBounds[] = [];
  private rays: MaskBounds[] = [];
  private opticalKey: string | undefined;
  private openings: readonly IsoOpeningBasis[] = NO_OPENINGS;
  private apertureHeads: readonly PortalLimit[] = [];
  private nearbyHeads: readonly (readonly PortalLimit[])[] = [];
  readonly shadows = new Plan3dPhysicalShadows();
  readonly ledShadows = new Plan3dPhysicalShadows(true);
  private readonly ledReceiverContext: CanvasRenderingContext2D;
  private readonly ledReceiverTexture: CanvasTexture;
  private ledReceiverKey = '';
  private readonly materials = new Set<MeshBasicMaterial | MeshStandardMaterial>();
  private readonly uniforms;
  // A shader can consume depth data even when no atlas is currently bound.
  // Never downgrade an already lit world just because the last lamp faded.
  private depthProgram = false;
  // A first open with no cached programs shows the plan before the exact
  // shadows are linked. Every receiver keeps its direct variant until then.
  private heldDepth = false;
  private reducedShadows = false;
  // Point lights need the same obstacle tests but no segment or panel search.
  // Like depth, enable that search once per world, never per toggle or fade frame.
  private extendedEmitters = false;
  // Link atmospheric transport only on a world that actually renders it.
  private windowOptics = false;
  private readonly grains: Partial<Record<SurfaceGrain, DataTexture>> = {};
  finishReady?: () => void;
  readonly reflections = new RoomReflections();
  private studio?: WebGLRenderTarget;
  private readonly models = new Set<MeshStandardMaterial>();
  private readonly modelShadowReceivers = new WeakSet<MeshBasicMaterial | MeshStandardMaterial>();

  constructor(document: Document, normalOffset: number, private readonly createGrain = grainTexture) {
    const floorMask = document.createElement('canvas');
    floorMask.width = floorMask.height = this.tile;
    const context = floorMask.getContext('2d', { willReadFrequently: true });
    const wallContext = document.createElement('canvas').getContext('2d');
    const floorTile = document.createElement('canvas');
    floorTile.width = floorTile.height = this.tile;
    const floorContext = floorTile.getContext('2d');
    if (!context || !wallContext || !floorContext) throw new Error('Unable to prepare the plan light mask');
    this.floorMaskContext = context;
    this.wallContext = wallContext;
    this.floorContext = floorContext;
    this.masks = this.floorMaskTexture(this.tile);
    this.wallMasks = this.maskTexture(wallContext.canvas);
    const policy = document.createElement('canvas');
    policy.width = policy.height = LED_RECEIVER_MASK_SIDE;
    const policyContext = policy.getContext('2d');
    if (!policyContext) throw Error('Unable to prepare the LED receiver mask');
    this.ledReceiverContext = policyContext;
    this.ledReceiverTexture = this.maskTexture(policy);
    this.uniforms = {
      ...this.shadows.uniforms,
      uHpLedAtlas: this.ledShadows.uniforms.uHpShadowAtlas,
      uHpLedData: this.ledShadows.uniforms.uHpShadowData,
      uHpLedTexel: this.ledShadows.uniforms.uHpShadowTexel,
      uHpLedBias: this.ledShadows.uniforms.uHpShadowBias,
      uHpLedPointBias: this.ledShadows.uniforms.uHpPointDepthBias,
      uHpLedReceiversRestricted: { value:false },
      uHpLedReceiverMask: { value:this.ledReceiverTexture },
      uHpLedReceiverBounds: { value:new Vector4(0,0,1,1) },
      uHpMasks: { value: this.masks },
      uHpWallMasks: { value: this.wallMasks },
      uHpLights: { value: null as DataTexture | null },
      uHpLightCount: { value: 0 },
      uHpTileCount: { value: 1 },
      uHpMaskSize: { value: this.tile },
      uHpCentimeter: { value: 1 },
      uHpMeter: { value: 100 },
      uHpNormalOffset: { value: normalOffset },
      uHpSky: { value: new Color(1, 1, 1) },
      uHpNightTint: { value: 0 },
      uHpSkyGrey: { value: 1 },
      uHpMoonInScene: { value: false },
    };
  }

  setSky(rgb: import('./plan-3d-sky').SkyRGB = [1,1,1]): void {
    this.reflections.sky(rgb);
    this.uniforms.uHpSky.value.setRGB(...rgb);
    const [r,g,b] = rgb, cold = Math.max(0, Math.min(1, (b - r) * 10));
    this.uniforms.uHpNightTint.value = cold * cold * (3 - 2 * cold);
    this.uniforms.uHpSkyGrey.value = r * .2126 + g * .7152 + b * .0722;
  }

  setUnitsPerCm(units: number, physicalUnits = units): void {
    if (units === this.uniforms.uHpCentimeter.value && physicalUnits * 100 === this.uniforms.uHpMeter.value) return;
    this.uniforms.uHpMeter.value = physicalUnits * 100;
    this.uniforms.uHpCentimeter.value = units;
    this.shadows.uniforms.uHpShadowSoftness.value = POINT_SHADOW_SOFTNESS_CM * units;
    this.maskFormatDirty = true;
  }

  private floorMaskTexture(size: number): DataTexture {
    // RG8: signed distance plus the original coverage, at half the texture
    // size of the previous RGBA canvas atlas and with the same tile count.
    const texture = new DataTexture(new Uint8Array(size * size * 2), size, size, RGFormat);
    texture.minFilter = texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  private maskTexture(canvas: HTMLCanvasElement): CanvasTexture {
    const texture = new CanvasTexture(canvas);
    texture.flipY = false;
    texture.generateMipmaps = false;
    return texture;
  }

  private drawMask(ctx: CanvasRenderingContext2D, paths: readonly string[], rule: CanvasFillRule,
    clip: readonly string[] | null | undefined, [x, y, w, h]: MaskBounds, column: number, row: number): void {
    const left = column * this.tile + PAD, top = row * this.tile + PAD;
    const span = this.tile - 2 * PAD;
    ctx.save();
    ctx.beginPath(); ctx.rect(left, top, span, span); ctx.clip();
    ctx.translate(left, top); ctx.scale(span / w, span / h); ctx.translate(-x, -y);
    ctx.fillStyle = '#fff';
    for (const path of paths) ctx.fill(new Path2D(path), rule);
    if (clip) {
      // Entries union; holes within each room are respected.
      const floor = this.floorContext;
      floor.resetTransform(); floor.clearRect(0, 0, this.tile, this.tile);
      floor.translate(PAD, PAD); floor.scale(span / w, span / h); floor.translate(-x, -y);
      floor.fillStyle = '#fff';
      for (const path of clip) floor.fill(new Path2D(path), 'evenodd');
      ctx.resetTransform(); ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(floor.canvas, left - PAD, top - PAD);
    }
    ctx.restore();
  }

  private setLedReceiverPolicy(sources: readonly Plan3dLight[]): void {
    // Houseplan supplies one room preference mask per space. It is
    // independent of source colour, orientation, occlusion and camera.
    const reference = sources.find(source => source.ribbon && source.levels && source.wallClip != null);
    this.uniforms.uHpLedReceiversRestricted.value = !!reference;
    if (!reference?.wallClip) return;
    const bounds = reference.receivers ?? sourceBounds(reference);
    const key = JSON.stringify([bounds,reference.wallClip]);
    if (key === this.ledReceiverKey) return;
    this.ledReceiverKey = key;
    const [x,y,w,h] = bounds;
    const context = this.ledReceiverContext;
    const side = LED_RECEIVER_MASK_SIDE;
    // Three can keep immutable GPU storage for an already uploaded texture.
    context.resetTransform();
    context.clearRect(0,0,side,side);
    context.setTransform(side/w,0,0,side/h,-x*side/w,-y*side/h);
    context.fillStyle = '#fff';
    for (const path of reference.wallClip) context.fill(new Path2D(path),'evenodd');
    this.uniforms.uHpLedReceiverBounds.value.set(x,y,w,h);
    this.ledReceiverTexture.needsUpdate = true;
  }

  set(sources: readonly Plan3dLight[], openings = this.openings, reducedPointShadowIds?: readonly string[]): void {
    // An empty selection still means the manual screen profile is active.
    const reduced = reducedPointShadowIds !== undefined;
    const modelFilterChanged = this.reducedShadows !== reduced;
    this.reducedShadows = reduced;
    const usable = sources.filter(source => source.radius > 0 && (source.surfaces?.length || source.points.length) && (source.sun || source.ribbon || source.visible.length || source.wallVisible?.length));
    // Evaluate the moon after all lamps in the same pass. Keep the shadow,
    // mask and optical indices in sync, independent of HA entity order.
    const moonInScene = usable.some(s => !!s.lunar);
    this.uniforms.uHpMoonInScene.value = moonInScene;
    if (moonInScene) usable.sort((a, b) => Number(!!a.lunar) - Number(!!b.lunar));
    this.shadows.setSources(usable, reducedPointShadowIds);
    this.ledShadows.setSources(usable, undefined, reduced ? LED_SHADOW_REDUCED_PROBES_PER_STRIP : undefined);
    this.setLedReceiverPolicy(usable);
    const addDepth = !this.depthProgram && !this.heldDepth && (this.shadows.active || this.ledShadows.active);
    const addExtended = !this.extendedEmitters && usable.some(s =>
      !s.sun && (s.ribbon || s.surfaces?.length || s.points.length > 1));
    const addWindowOptics = !this.windowOptics && usable.some(s => s.sun && (s.haze !== undefined || s.fog !== undefined || s.lunar));
    if (addDepth || addExtended || addWindowOptics) {
      this.depthProgram ||= addDepth;
      this.extendedEmitters ||= addExtended;
      this.windowOptics ||= addWindowOptics;
      for (const material of this.materials) material.needsUpdate = true;
    } else if (modelFilterChanged && this.depthProgram) {
      for (const model of this.models) if (this.modelShadowReceivers.has(model)) model.needsUpdate = true;
    }
    const recipes = usable.map(({ points, surfaces, receivers, radius, visible, rule, floorClip, wallVisible, wallClip, sun }) =>
      JSON.stringify([points, surfaces, receivers, sun && radius, visible, rule, floorClip, wallVisible, wallClip, !!sun]));
    const opticalKey = JSON.stringify(usable.map(({ color, levels, height, radius, intensity, sun, haze, fog, lunar, ribbon, automaticRibbon, lowWalls, beam }) =>
      [beam, color, levels, height, radius, intensity, sun, haze, fog, lunar, ribbon, automaticRibbon, lowWalls]));
    const sameMask = !this.maskFormatDirty && recipes.length === this.maskRecipes.length
      && recipes.every((recipe, i) => recipe === this.maskRecipes[i]);
    const openingChanged = openings !== this.openings;
    if (sameMask && !openingChanged && opticalKey === this.opticalKey) return;
    if (!sameMask || opticalKey !== this.opticalKey) this.reflections.mark();
    if (openingChanged) {
      this.openings = openings;
      this.apertureHeads = openingLightPortalLimits(openings);
    }

    if (!sameMask) {
      this.bounds = usable.map(source => sourceBounds(source));
      this.wallBounds = usable.map((source, i) => source.wallVisible
        ? sourceBounds(source, source.wallVisible) : this.bounds[i]);
      this.rays = usable.map((source, i) => rayBounds(source, this.bounds[i], this.wallBounds[i]));
    }
    if (openingChanged || !sameMask) {
      this.nearbyHeads = this.rays.map(bounds => this.apertureHeads.filter(head => overlaps(bounds, head.bounds)));
    }
    const bounds = this.bounds;
    const dim = Math.max(1, Math.ceil(Math.sqrt(usable.length)));
    if (!sameMask) {
      const tile = lightMaskTileSize([...bounds, ...this.wallBounds].flatMap(b => [b[2], b[3]]),
        this.uniforms.uHpCentimeter.value, usable.length);
      const newFormat = this.maskGrid !== dim || this.tile !== tile;
      const previous = new Map<string, number[]>();
      if (!newFormat) this.maskRecipes.forEach((key, index) => {
        const slots = previous.get(key) ?? [];
        slots.push(this.maskSlots[index]);
        previous.set(key, slots);
      });
      // Geometry recipes claim their prior slot before any new emitter can
      // take it. Duplicate recipes have distinct slots, just as on cold paint.
      const reused = recipes.map(key => previous.get(key)?.shift());
      const occupied = new Set(reused.filter(slot => slot !== undefined));
      let firstFree = 0;
      this.maskSlots = reused.map(slot => {
        if (slot !== undefined) return slot;
        while (occupied.has(firstFree)) firstFree++;
        return firstFree++;
      });
      this.maskRecipes = recipes;
      this.maskGrid = dim;
      if (tile !== this.tile) {
        this.tile = tile;
        this.floorDistances = new Float32Array(tile * tile);
        for (const ctx of [this.floorMaskContext, this.floorContext]) ctx.canvas.width = ctx.canvas.height = tile;
        this.uniforms.uHpMaskSize.value = tile;
      }
      const edge = dim * tile;
      if (this.masks.image.width !== edge) {
        // WebGL's immutable texture allocation must match the new atlas size.
        this.masks.dispose();
        this.masks = this.floorMaskTexture(edge);
        this.uniforms.uHpMasks.value = this.masks;
      }
      if (this.wallContext.canvas.width !== edge || this.wallContext.canvas.height !== edge) {
        const wallCanvas = this.wallContext.canvas;
        wallCanvas.width = wallCanvas.height = edge;
        this.wallMasks.dispose();
        this.wallMasks = this.maskTexture(wallCanvas);
        this.uniforms.uHpWallMasks.value = this.wallMasks;
      }
      const context = this.floorMaskContext, pixels = this.masks.image.data as Uint8Array;
      let changed = false;
      for (const [index, source] of usable.entries()) {
        if (reused[index] !== undefined) continue;
        const slot = this.maskSlots[index];
        const column = slot % dim, row = Math.floor(slot / dim), rule = source.rule ?? 'evenodd';
        context.clearRect(0, 0, tile, tile);
        this.drawMask(context, source.visible, rule, source.floorClip, bounds[index], 0, 0);
        packFloorMask(context.getImageData(0, 0, tile, tile).data, tile, pixels, edge, column, row,
          this.floorDistances, source.sun ? SOLAR_FEATHER_TEXELS : undefined);
        this.wallContext.clearRect(column * tile, row * tile, tile, tile);
        if (!source.sun) this.drawMask(this.wallContext, source.wallVisible ?? source.visible, rule,
          source.wallClip, this.wallBounds[index], column, row);
        changed = true;
      }
      if (changed) {
        this.masks.needsUpdate = true;
        this.wallMasks.needsUpdate = true;
      }
    }

    const values: number[] = [], points: number[] = [];
    const payloadBase = usable.length * LIGHT_TEXELS;
    for (const [index, source] of usable.entries()) {
      const color = typeof source.color === 'string' ? new Color(source.color) : new Color(...source.color);
      const sun = source.sun;
      const pointStart = payloadBase + points.length / 4;
      const parts = source.surfaces?.length;
      if (source.surfaces?.length) {
        for (const { center, halfU, halfV } of source.surfaces) {
          points.push(...center, 0);
          for (const axis of [halfU, halfV]) {
            const length2 = axis[0] ** 2 + axis[1] ** 2 + axis[2] ** 2;
            points.push(...axis, length2 ? 1 / length2 : 0);
          }
        }
      } else source.points.forEach(([x,y],i)=>points.push(x,y,source.levels?.[i] ?? source.height,0));
      const firstHead = payloadBase + points.length / 4;
      const heads = sun ? [] : this.nearbyHeads[index];
      let lowest = Infinity;
      let highestSill = 0;
      for (const head of heads) {
        points.push(...head.data);
        if (head.data[6] >= 0) lowest = Math.min(lowest, head.data[6]);
        highestSill = Math.max(highestSill, head.data[7]);
      }
      const firstLow = payloadBase + points.length / 4;
      let wallCount = 0;
      if (source.lowWalls?.length) {
        const reach = this.rays[index];
        for (const { a, b, height } of source.lowWalls) {
          if (!overlaps(reach, [Math.min(a[0], b[0]), Math.min(a[1], b[1]),
            Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])])) continue;
          points.push(...a, ...b, height, 0, 0, 0);
          wallCount++;
        }
      }
      const meter = this.uniforms.uHpMeter.value;
      const flux = relativeLightPower(source.radius / meter * 100) * 1.65 * meter * meter;
      // Parallel light stores altitude in solarData, leaving emitter height free for the fog blend.
      values.push(...bounds[index], sun ? source.radius : flux, sun ? (source.fog ?? 0) : source.height, pointStart,
        parts || source.points.length, color.r, color.g, color.b, source.intensity,
        sun?.inward[0] ?? 0, sun?.inward[1] ?? 0, sun ? (source.visible.length ? 2 : 1) : 0,
        sun ? (source.haze ?? 0) : parts ? 1 : source.ribbon ? -1 : 0,
        ...this.wallBounds[index], firstHead, heads.length, Number.isFinite(lowest) ? lowest : 1e10, highestSill,
        ...(sun?.direction ?? [0,0,0]), sun?.bottom ?? 0, sun?.top ?? 0, this.maskSlots[index],
        // Parallel beams never use the low-wall offset in maskData.z.
        sun ? (source.lunar ?? 0) : firstLow, wallCount,
        ...(source.beam ? [...source.beam.axis, Math.cos(source.beam.degrees * Math.PI / 360)] : [0, 0, 0, -2]));
    }
    const texture = dataTexture(values.concat(points), this.texture);
    if (texture !== this.texture) this.texture?.dispose();
    this.texture = texture;
    this.uniforms.uHpLights.value = texture;
    this.uniforms.uHpLightCount.value = usable.length;
    this.uniforms.uHpTileCount.value = dim;
    this.maskFormatDirty = false;
    this.opticalKey = opticalKey;
  }

  material(params: MeshBasicMaterialParameters, shadeSides = false, floorPaint = false, glass = false, grain?: SurfaceGrain): MeshBasicMaterial {
    const material = new MeshBasicMaterial({ ...params, toneMapped: false });
    return this.bindLight(material, shadeSides, floorPaint, glass, grain);
  }

  /** Physical models and finishes share the BRDF and the plan's lights. */
  physicalMaterial(source: MeshStandardMaterial, receiver: 'model' | 'finish' | 'wall-finish'): MeshStandardMaterial {
    const model = source.clone();
    model.envMap = this.studio?.texture ?? null;
    this.models.add(model);
    if (receiver === 'model') this.modelShadowReceivers.add(model);
    model.addEventListener('dispose', () => this.models.delete(model));
    model.userData.hpPhysicalGlb = true;
    model.envMapIntensity = .95;
    model.vertexColors = true;
    model.toneMapped = false;
    return this.bindLight(model, receiver === 'wall-finish', false, false, undefined, receiver !== 'model');
  }

  prepareModels(renderer: WebGLRenderer): void {
    if (!this.models.size) {
      if (this.studio) this.invalidateModels();
      return;
    }
    if (this.studio) return;
    this.studio = studioMap(renderer);
    for (const model of this.models) {
      model.envMap = this.studio.texture;
      model.needsUpdate = true;
    }
  }

  invalidateModels(): void {
    this.reflections.invalidate();
    this.studio?.dispose();
    this.studio = undefined;
  }

  /** A static startup image uses no emitters. Reuse the live renderer’s
   * linked variants with an empty light list instead of compiling a new set
   * of direct-only shaders on the UI thread during the first interaction.
   * Keep uniforms, shadow maps and all other mutable state independent. */
  inheritProgramVariants(live: Plan3dLightField): void {
    this.depthProgram = live.depthProgram;
    this.extendedEmitters = live.extendedEmitters;
    this.windowOptics = live.windowOptics;
  }

  /** The variants a lit daytime plan draws with, for a scene without lights. */
  assumeLitVariants(depth: boolean): void {
    this.depthProgram = depth;
    this.extendedEmitters = this.windowOptics = true;
  }

  /** The receivers currently draw with exact programs. */
  get depthExact(): boolean { return this.depthProgram; }
  get depthHeld(): boolean { return this.heldDepth; }
  /** More depth will be drawn in the next frames without another change. */
  get shadowsPending(): boolean { return this.ledShadows.pending || this.shadows.refining; }
  get depthWanted(): boolean { return this.shadows.active || this.ledShadows.active; }

  holdDepth(): void {
    if (this.heldDepth) return;
    this.heldDepth = true;
    this.switchDepth(false);
  }

  releaseDepth(): void {
    if (!this.heldDepth) return;
    this.heldDepth = false;
    this.switchDepth(this.depthWanted);
  }

  private switchDepth(depth: boolean): void {
    if (this.depthProgram === depth) return;
    this.depthProgram = depth;
    for (const material of this.materials) material.needsUpdate = true;
  }

  /** Submit the exact receiver variants after the first dark frame. */
  warmDepth(renderer: WebGLRenderer, scene: Scene, camera: Camera, retain: () => void): void {
    const release = this.linkDepth(renderer, scene, camera);
    retain();
    release();
  }

  /** Compile the exact receivers on temporary materials, so a camera move
   * during linking can still paint with the live direct programs. Never
   * render or allocate a depth atlas. The programs live until the returned
   * release, unless something else holds them. */
  linkDepth(renderer: WebGLRenderer, scene: Scene, camera: Camera): () => void {
    if (this.depthProgram) return () => {};
    const preview = new Scene();
    const seen = new Map<WebGLProgram, Set<boolean>>();
    const copies: (MeshBasicMaterial | MeshStandardMaterial)[] = [];
    const release = () => {
      for (const copy of copies) copy.dispose();
      for (const object of preview.children) if (object instanceof InstancedMesh) object.dispose();
    };
    try {
      scene.traverseVisible(object => {
        if (!(object instanceof Mesh) || !camera.layers.test(object.layers)) return;
        for (const source of Array.isArray(object.material) ? object.material : [object.material]) {
          if (!this.materials.has(source)) continue;
          const { currentProgram } = renderer.properties.get(source) as
            { currentProgram?: { program: WebGLProgram } };
          const program = currentProgram?.program;
          // Models and finishes can share a direct program and still need
          // different exact ones with reduced point shadows.
          const model = this.modelShadowReceivers.has(source), receivers = program && seen.get(program);
          if (!program || receivers?.has(model)) continue;
          if (receivers) receivers.add(model);
          else seen.set(program, new Set([model]));
          const copy = source.clone();
          copies.push(copy);
          copy.customProgramCacheKey = source.customProgramCacheKey;
          copy.onBeforeCompile = source.onBeforeCompile;
          preview.add(object instanceof InstancedMesh
            ? new InstancedMesh(object.geometry, copy, 1) : new Mesh(object.geometry, copy));
        }
      });
      if (!copies.length) return release;
      // r187 compile submits links synchronously. Do not query their status
      // or wait on the driver. Output retains only its bounded program refs.
      this.depthProgram = true;
      renderer.compile(preview, camera);
      return release;
    } catch (error) {
      release();
      throw error;
    } finally {
      this.depthProgram = false;
    }
  }

  private bindLight<T extends MeshBasicMaterial | MeshStandardMaterial>(material: T,
    shadeSides: boolean, floorPaint: boolean, glass: boolean, grain?: SurfaceGrain, finishClearcoat = false): T {
    const physical = 'isMeshStandardMaterial' in material;
    const modelReceiver = this.modelShadowReceivers.has(material);
    const pbrWallFinish = physical && shadeSides;
    // A room capture is a small blurred cube and needs another program for
    // every material. Give it the cheap receiver, not a second exact set.
    const exact = () => this.depthProgram && !this.reflections.capturing;
    material.onBeforeCompile = shader => {
      const depth = exact();
      Object.assign(shader.uniforms, this.uniforms);
      const lighting = (pbrWallFinish ? '#define HP_PBR_WALL_FINISH\n' : '')
        + (finishClearcoat ? '#define HP_FINISH_CLEARCOAT\n' : '')
        + (this.extendedEmitters ? '#define HP_EXTENDED_EMITTERS\n' : '')
        + (this.windowOptics ? '#define HP_WINDOW_OPTICS\n' : '')
        + (modelReceiver && depth && this.reducedShadows ? '#define HP_REDUCED_MODEL_POINT_SHADOWS\n' : '')
        + (depth ? '#define HP_PHYSICAL_SHADOWS\n' + PHYSICAL_SHADOW_GLSL : '') + LIGHT_GLSL;
      shader.uniforms.uHpSideShade = { value: shadeSides ? 1 : 0 };
      shader.uniforms.uHpFloorPaint = { value: floorPaint };
      shader.uniforms.uHpGlassReceiver = { value: glass };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHpWorld;\nvarying vec3 vHpNormal;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          #ifdef USE_INSTANCING
            mat4 hpModel = modelMatrix * instanceMatrix;
          #else
            mat4 hpModel = modelMatrix;
          #endif
          vHpWorld = (hpModel * vec4(transformed, 1.0)).xyz;
          vHpNormal = transpose(inverse(mat3(hpModel))) * normal;`);
      const { hpSpiralDepth: fade, hpSpiralStep: step, hpSpiralFloor: floor } = material.userData;
      const falloff = fade ? 'outgoingLight *= 1.0 - 0.88 * clamp(-vHpWorld.y / uHpSpiralDepth, 0.0, 1.0);\n' : '';
      if (fade) {
        shader.uniforms.uHpSpiralDepth = { value: fade };
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHpSpiralDepth;');
      }
      if (physical) {
        // Use the physical material after Three has evaluated the glTF maps.
        // Authored AO (or the placement AO) affects indirect light only.
        const params = '#include <lights_physical_pars_fragment>';
        const lights = '#include <lights_fragment_end>';
        shader.fragmentShader = shader.fragmentShader
          .replace(params, params + '\n#define HP_MODEL_PBR\n' + lighting)
          .replace('#include <opaque_fragment>', falloff + '#include <opaque_fragment>')
          .replace(lights, lights + `
            vec3 hpSky = hpModelLight(material, geometryPosition, geometryNormal, geometryViewDir, reflectedLight);
            vec3 hpN = inverseTransformDirection(geometryNormal, viewMatrix);
            float hpAmbient = 0.48 + 0.20 * hpN.y;
            reflectedLight.indirectDiffuse += material.diffuseColor * hpAmbient;
            float hpOcclusion = 1.0;
            reflectedLight.indirectDiffuse *= hpOcclusion * hpSky;
            reflectedLight.indirectSpecular *= hpOcclusion * hpSky;
          `);
        return;
      }
      // The catalog's tread mesh is a full turn. Measure each wedge from
      // the higher step in local space, before either mirror or rotation.
      if (step) {
        shader.uniforms.uHpStep = { value: step };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform vec3 uHpStep; varying float vHpRun;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            float hpAngle = -floor((position.y - uHpStep.z) * uHpStep.y + .5) * uHpStep.x;
            vec2 hpRadial = vec2(cos(hpAngle), sin(hpAngle));
            vHpRun = clamp(atan(dot(position.xz, vec2(-hpRadial.y, hpRadial.x)),
              dot(position.xz, hpRadial)) / uHpStep.x, 0., 1.);`);
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHpRun;');
      }
      if (floor) {
        shader.uniforms.uHpStepFloor = { value: new Color(floor) };
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uHpStepFloor;');
      }
      const surface = floor ? 'floor' : grain;
      if (surface) {
        shader.uniforms.uHpGrain = { value: this.grains[surface] ??= this.createGrain(surface) };
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D uHpGrain;');
      }
      // Architectural faces sample inside the mask and distinguish horizontal caps.
      const receiver = shadeSides ? '#define HP_ARCHITECTURAL_RECEIVER\n' : '';
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + receiver + lighting)
        .replace('#include <opaque_fragment>', (step ? 'bool hpTop = normalize(vHpNormal).y > .99;\n' : '')
          + (floor ? 'if (hpTop) outgoingLight = uHpStepFloor;\n' : '')
          + 'outgoingLight = hpLit(outgoingLight, 1.0);\n' + falloff
          + (step ? `outgoingLight *= hpTop ? 1.0 - .48 * exp(-5.0 * vHpRun)
            + .09 * smoothstep(.83, 1., vHpRun) : .63;\n` : '')
          + (floor ? 'if (hpTop) {' + grainShader('floor') + '}\n' : '')
          + (grain ? grainShader(grain) : '') + '\n#include <opaque_fragment>');
    };
    material.customProgramCacheKey = () => [physical ? 'houseplan-model-pbr' : shadeSides ? 'houseplan-wall-light' : 'houseplan-world-light',
      pbrWallFinish ? 'wall-finish' : '', finishClearcoat ? 'finish-clearcoat' : '', exact() ? 'depth' : 'direct', modelReceiver && exact() && this.reducedShadows ? 'reduced-point' : '',
      this.extendedEmitters ? 'extended' : 'point', this.windowOptics ? 'sky-rays' : '', grain ?? '',
      material.userData.hpSpiralDepth ? 'spiral' : '', material.userData.hpSpiralStep ? 'steps' : '',
      material.userData.hpSpiralFloor ? 'floor' : ''].join(':');
    this.materials.add(material);
    material.addEventListener('dispose', () => this.materials.delete(material));
    return material;
  }

  dispose(): void {
    this.shadows.dispose();
    this.ledShadows.dispose();
    this.ledReceiverTexture.dispose();
    for (const texture of Object.values(this.grains)) texture.dispose();
    this.materials.clear();
    this.invalidateModels();
    this.models.clear();
    this.masks.dispose();
    this.wallMasks.dispose();
    this.texture?.dispose();
    this.floorMaskContext.canvas.width = this.floorMaskContext.canvas.height = 0;
    this.wallContext.canvas.width = this.wallContext.canvas.height = 0;
  }
}
