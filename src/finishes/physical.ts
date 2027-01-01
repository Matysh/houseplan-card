import { pendingScans, scanIds } from './library';
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshPhysicalMaterial, MeshStandardMaterial,
  RepeatWrapping, type Material, type MeshStandardMaterialParameters, type Texture } from 'three';
import type { Plan3dLightField } from '../plan-3d-light-field';
import type { SurfaceFinish } from '../surface-finish';
import { canSetGloss } from './catalog';
import { reliefs, type Relief } from './relief';
import { linkProbe, bindReflection, type ProbeTransition, type RoomProbe } from './room-probes';

interface ReliefMaps { normalMap: DataTexture; roughnessMap: DataTexture; users: Set<Texture>; scanned: boolean }
// One pair per relief, shared by its colors on walls and floors.
const maps = new WeakMap<Relief, ReliefMaps>();
function layers(light:Plan3dLightField,map?: Texture | null) {
  if (!map) return;
  const canvas=map.image as HTMLCanvasElement;
  const detail=reliefs.get(canvas);
  if(!detail) return;
  let pair=maps.get(detail);
  if(!pair) maps.set(detail,pair=createMaps(detail,canvas,map.flipY));
  if(!pair.users.has(map)) useMaps(light,map,canvas,detail,pair);
  return { normalMap:pair.normalMap, roughnessMap:pair.roughnessMap };
}

function createMaps(detail: Relief, canvas: HTMLCanvasElement, flipY: boolean): ReliefMaps {
  const channel=(pixels: Uint8Array)=>{
    const tex=new DataTexture(pixels,canvas.width,canvas.height);
    tex.wrapS=tex.wrapT=RepeatWrapping;
    tex.flipY=flipY;
    tex.generateMipmaps=true;
    tex.magFilter=LinearFilter;
    tex.minFilter=LinearMipmapLinearFilter;
    tex.anisotropy=4;
    tex.needsUpdate=true;
    return tex;
  };
  return {normalMap:channel(detail.normals),roughnessMap:channel(detail.surface),users:new Set(),scanned:detail.scanned};
}

function useMaps(light:Plan3dLightField, map: Texture, canvas: HTMLCanvasElement, detail: Relief, pair: ReliefMaps): void {
  pair.users.add(map);
  map.anisotropy=4;
  void pendingScans.get(canvas)?.then(()=>{
    const id=scanIds.get(canvas);
    if(!id||!pair.users.has(map))return;
    map.name=id;
    map.needsUpdate=true;
    if(!pair.scanned)pair.scanned=pair.normalMap.needsUpdate=pair.roughnessMap.needsUpdate=true;
    light.reflections.mark();
    light.finishReady?.();
  });
  map.addEventListener('dispose',()=>{
    if(!pair.users.delete(map)||pair.users.size)return;
    pair.normalMap.dispose();pair.roughnessMap.dispose();
    if(maps.get(detail)===pair)maps.delete(detail);
  });
}
export function reflects(finish:SurfaceFinish) {
  return canSetGloss(finish) && (finish.gloss==='gloss'||finish.gloss==='satin');
}

function trackFinish<T extends Material>(light: Plan3dLightField, material: T): T {
  light.reflections.mark();
  material.addEventListener('dispose', () => light.reflections.mark());
  return material;
}

export function physicalFinish(light:Plan3dLightField, finish:SurfaceFinish, options:MeshStandardMaterialParameters, probe?: RoomProbe, shadeSides = false, floorPaint = false, transition?: ProbeTransition) {
  const gloss=canSetGloss(finish) ? finish.gloss : 'matte';
  const roughness=gloss==='gloss' ? .135 : gloss==='satin' ? .46 : .97;
  const metal=finish.material==='metal';
  const glaze=gloss==='gloss' && ['tile','stone','wood'].includes(finish.material);
  const detail = layers(light, options.map);
  if (!detail && gloss === 'matte' && !metal) {
    return trackFinish(light, light.material(options, shadeSides, floorPaint));
  }
  const params = { ...options, ...detail, roughness, metalness: metal ? .79 : 0 };
  const source=glaze ? new MeshPhysicalMaterial({...params,clearcoat:.65, clearcoatRoughness:.11,
    clearcoatNormalMap:params.normalMap??null}) : new MeshStandardMaterial(params);
  const material=light.physicalMaterial(source, shadeSides ? 'wall-finish' : 'finish');
  source.dispose();
  if(probe) linkProbe(material,probe,transition?.to);
  trackFinish(light, material);
  material.vertexColors=false;
  material.userData.hpFinish=finish.material;
  const compile=material.onBeforeCompile;
  const key=material.customProgramCacheKey;
  material.customProgramCacheKey=()=>key()+':finish-v2'+(transition?':threshold':probe?':room':'');
  material.onBeforeCompile=(shader, renderer)=>{
    compile.call(material,shader,renderer);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        #ifdef USE_ROUGHNESSMAP
          roughnessFactor = mix(roughnessFactor, .96, texelRoughness.r);
        #endif`)
      .replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
        #if defined(USE_CLEARCOAT) && defined(USE_ROUGHNESSMAP)
          material.clearcoat *= 1.0 - texelRoughness.r;
        #endif`);
    if(probe) bindReflection(shader,probe,transition);
  };
  return material;
}
