import { pendingScans, scanIds } from './library';
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshPhysicalMaterial, MeshStandardMaterial,
  RepeatWrapping, type Material, type MeshStandardMaterialParameters, type Texture } from 'three';
import type { Plan3dLightField } from '../plan-3d-light-field';
import type { SurfaceFinish } from '../surface-finish';
import { canSetGloss } from './catalog';
import { reliefs } from './relief';
import { linkProbe, bindReflection, type RoomProbe } from './room-probes';

const maps = new WeakMap<Texture, { normalMap: DataTexture; roughnessMap: DataTexture }>();
function layers(light:Plan3dLightField,map?: Texture | null) {
  if (!map) return;
  const cached=maps.get(map);
  if(cached) return cached;
  const canvas=map.image as HTMLCanvasElement;
  const detail=reliefs.get(canvas);
  if(!detail) return;
  const channel=(pixels: Uint8Array)=>{
    const tex=new DataTexture(pixels,canvas.width,canvas.height);
    tex.wrapS=tex.wrapT=RepeatWrapping;
    tex.flipY=map.flipY;
    tex.generateMipmaps=true;
    tex.magFilter=LinearFilter;
    tex.minFilter=LinearMipmapLinearFilter;
    tex.anisotropy=4;
    tex.needsUpdate=true;
    return tex;
  };
  const pair={normalMap:channel(detail.normals),roughnessMap:channel(detail.surface)};
  map.anisotropy=4;
  maps.set(map,pair);
  void pendingScans.get(canvas)?.then(()=>{
    const id=scanIds.get(canvas);
    if(!id||maps.get(map)!==pair)return;
    map.name=id;
    map.needsUpdate=pair.normalMap.needsUpdate=pair.roughnessMap.needsUpdate=true;
    light.reflections.mark();
    light.finishReady?.();
  });
  map.addEventListener('dispose',()=>{
    pair.normalMap.dispose();pair.roughnessMap.dispose();maps.delete(map);
  });
  return pair;
}
export function reflects(finish:SurfaceFinish) {
  return canSetGloss(finish) && (finish.gloss==='gloss'||finish.gloss==='satin');
}

function trackFinish<T extends Material>(light: Plan3dLightField, material: T): T {
  light.reflections.mark();
  material.addEventListener('dispose', () => light.reflections.mark());
  return material;
}

export function physicalFinish(light:Plan3dLightField, finish:SurfaceFinish, options:MeshStandardMaterialParameters, probe?: RoomProbe, shadeSides = false, floorPaint = false) {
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
  if(probe) linkProbe(material,probe);
  trackFinish(light, material);
  material.vertexColors=false;
  material.userData.hpFinish=finish.material;
  const compile=material.onBeforeCompile;
  const key=material.customProgramCacheKey;
  material.customProgramCacheKey=()=>key()+':finish-v2'+(probe?':room':'');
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
    if(probe) bindReflection(shader,probe);
  };
  return material;
}
