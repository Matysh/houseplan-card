import type { SurfaceFinish } from '../surface-finish';

export interface FinishSample {
  file: string;
  cm: number;
  contrast: number;
  bump: number;
}
const library: Record<string, FinishSample> = {
  marble: {file:'Marble012',cm:240,contrast:1.35,bump:.38},
  rough: {file:'rock_face_03',cm:200,contrast:1.12,bump:.85},
  concrete: {file:'concrete_wall_009',cm:181,contrast:1.42,bump:1.1},
  carpet: {file:'Carpet016',cm:120,contrast:1.55,bump:.95},
  fine: {file:'white_plaster_02',cm:100,contrast:.85,bump:.72},
  decorative: {file:'grey_plaster_03',cm:100,contrast:1,bump:.95},
  board: {file:'wood_floor',cm:170,contrast:1.12,bump:.82},
  herringbone: {file:'herringbone_parquet',cm:340,contrast:1.15,bump:.9},
  laminate: {file:'laminate_floor_03',cm:195,contrast:1.1,bump:.6},
  metal: {file:'Metal009',cm:75,contrast:1.25,bump:.65},
  tile: {file:'interior_tiles',cm:0,contrast:1.08,bump:.47},
  standard: {file:'red_brick_03',cm:1,contrast:1,bump:1},
  facing: {file:'Bricks051',cm:1,contrast:1,bump:1},
  handmade: {file:'large_red_bricks',cm:1,contrast:1,bump:1},
  aged: {file:'brick_wall_005',cm:1,contrast:1,bump:1},
  smoked: {file:'dark_brick_wall',cm:1,contrast:1,bump:1},
  plain: {file:'Wallpaper001A',cm:65,contrast:1.8,bump:1.1},
  stripe: {file:'Fabric071',cm:84,contrast:.48,bump:.38},
  pattern: {file:'quatrefoil_jacquard_fabric',cm:180,contrast:.9,bump:.64},
  linen: {file:'rough_linen',cm:72,contrast:1.4,bump:.65},
};
export function sampleFor(f: SurfaceFinish) {
  const name=f.material==='brick' ? f.variant??'standard' : f.material==='wallpaper' ? f.variant??'plain'
    : f.material==='wood'||f.material==='stone'||f.material==='plaster' ? f.variant : f.material;
  return name && Object.hasOwnProperty.call(library,name) ? library[name] : undefined;
}

// One brick size, independent of the mortar thickness and the source scan.
export const brickCm: [number, number] = [25, 6.5];
export const brickColumns = 5, brickRows = 16;
export function brickPeriod(f: SurfaceFinish): [number, number] {
  const joint = (f.joint?.mm ?? 9) / 10;
  return [(brickCm[0] + joint) * brickColumns, (brickCm[1] + joint) * brickRows];
}
