import { Box3, BufferGeometry, type Camera, Color, DoubleSide, Float32BufferAttribute,
  Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three';

const MAX_SOFTNESS = 8;
export type PulseStyle = 'alarm' | 'running' | 'presence' | 'transition' | 'event' | 'rim';
// Travel relative to the icon diameter. Only alarms use two opposing waves.
export const pulseStyles = {
  alarm:      { period: 2.4, lift: .60, spread: 1,   stroke: .05 },
  running:    { period: 3.6, lift: .16, spread: .56, stroke: .04 },
  presence:   { period: 3.6, lift: .09, spread: .38, stroke: .037 },
  transition: { period: 3.6, lift: .31, spread: .72, stroke: .04 },
  event:      { period: 3.3, lift: .22, spread: .64, stroke: .04 },
} as const;
export interface PulseArea { x: number; y: number; width: number; height: number }

/** Project the entire wave cycle, including the previous frame's ink. Mesh
 * bounds alone exclude shader displacement and the view-facing soft edge. */
export function pulseArea(rings: readonly Plan3dPulseRing[], camera: Camera,
  width: number, height: number): PulseArea | undefined {
  const clip = new Box3(), box = new Box3(), view = new Matrix4();
  for (const ring of rings) {
    if (!ring.motionBounds) continue;
    view.multiplyMatrices(camera.matrixWorldInverse, ring.mesh.matrixWorld);
    box.copy(ring.motionBounds).applyMatrix4(view).expandByScalar(ring.halo);
    if (box.max.z >= 0) return; // Cannot safely project a box crossing the eye.
    clip.union(box.applyMatrix4(camera.projectionMatrix));
  }
  if (clip.isEmpty()) return;
  const x = Math.max(0, Math.floor((1 + clip.min.x) * width / 2) - 2);
  const y = Math.max(0, Math.floor((1 - clip.max.y) * height / 2) - 2);
  const right = Math.min(width, Math.ceil((1 + clip.max.x) * width / 2) + 2);
  const bottom = Math.min(height, Math.ceil((1 - clip.min.y) * height / 2) + 2);
  const w = Math.max(0, right - x), h = Math.max(0, bottom - y);
  if (w * h < width * height * .7) return { x, y, width: w, height: h };
}

/** A single activity rim or one of the two expanding 3D alarm waves. */
export class Plan3dPulseRing {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  readonly motionBounds?: Box3;
  readonly halo: number;
  private readonly expansion = { value: 0 };
  private readonly lift = { value: 0 };
  private readonly softness = { value: 0 };

  constructor(
    width: number, height: number, thickness: number, color: string,
    private readonly timeline: readonly number[],
    private readonly spread: number,
    cornerRadius: number = Math.min(width, height) / 2,
    bodyHeight: number = thickness * 2,
    private readonly verticalTravel: number = 0,
    private readonly style: PulseStyle = verticalTravel ? 'alarm' : 'rim',
    // Available travel in local +x, +z, -x, -z, after the starting rim.
    limits?: readonly number[],
  ) {
    const positions: number[] = [], outward: number[] = [], colors: number[] = [], indices: number[] = [];
    const edge = Math.min(thickness / 2, width / 8, height / 8);
    const radius = Math.max(.001, Math.min(width / 2, height / 2, cornerRadius) - edge);
    const base = new Color(color), depth = Math.max(.001, bodyHeight);
    const path: { x:number; z:number; nx:number; nz:number }[] = [];
    for (let q = 0; q < 4; q++) for (let k = 0; k <= 16; k++) {
      const a = (q + k / 16) * Math.PI / 2, nx = Math.cos(a), nz = Math.sin(a);
      const cx = (q === 0 || q === 3 ? 1 : -1) * (width / 2 - radius - edge);
      const cz = (q < 2 ? 1 : -1) * (height / 2 - radius - edge);
      path.push({x:cx+nx*radius,z:cz+nz*radius,nx,nz});
    }
    // The local origin is the marker top. Every moving contour starts
    // halfway down its body, independent of style, direction and stroke.
    const travelling = verticalTravel !== 0;
    const midpoint = -depth / 2;
    this.halo = travelling ? MAX_SOFTNESS * edge : 0;
    if (travelling || timeline[0] === 1) {
      const x = width / 2 + spread, z = height / 2 + spread;
      this.motionBounds = new Box3(
        new Vector3(-x, travelling ? midpoint + Math.min(verticalTravel, 0) : -depth, -z),
        new Vector3(x, travelling ? midpoint + Math.max(verticalTravel, 0) : 0, z));
    }
    const sides: number[] = [], travel: number[] = [];
    const profile = [[edge,0],[edge,-depth],[-edge,-depth],[-edge,0]];
    if (travelling) {
      // Keep the true normals for antialiasing. Only the displacement is
      // compressed on a joined edge, continuously through the curved corners.
      const factor = (side: number) => !limits || !spread ? 1 : Math.min(1, limits[side] / spread);
      for (const [i, point] of path.entries()) {
        const a = i * 2, b = (i + 1) % path.length * 2;
        const fx = factor(point.nx > 0 ? 0 : 2), fz = factor(point.nz > 0 ? 1 : 3);
        const glow = Math.hypot(point.nx * fx, point.nz * fz);
        for (const side of [-1, 1]) {
          positions.push(point.x, midpoint, point.z);
          outward.push(point.nx, 0, point.nz);
          travel.push(fx, fz, glow);
          sides.push(side);
        }
        indices.push(a, a+1, b+1, a, b+1, b);
      }
    } else for (let s = 0; s < path.length; s++) for(let face=0;face<4;face++) {
      const a=path[s], b=path[(s+1)%path.length];
      const p=profile[face], q=profile[(face+1)%4], first=positions.length/3;
      const rim=face===1||face===3, alpha=rim?.8:.2, shade=rim?1:.86;
      for(const [point,section] of [[a,p],[a,q],[b,q],[b,p]] as const) {
        positions.push(point.x+point.nx*section[0],section[1],point.z+point.nz*section[0]);
        colors.push(base.r*shade,base.g*shade,base.b*shade,alpha);
      }
      indices.push(first,first+1,first+2,first,first+2,first+3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    if (travelling) {
      geometry.setAttribute('hpOutward', new Float32BufferAttribute(outward, 3));
      geometry.setAttribute('hpTravel', new Float32BufferAttribute(travel, 3));
      geometry.setAttribute('hpSide', new Float32BufferAttribute(sides, 1));
    } else geometry.setAttribute('color', new Float32BufferAttribute(colors, 4));
    geometry.setIndex(indices);
    const material = new MeshBasicMaterial({ vertexColors: !travelling, color: travelling ? base : 0xffffff, transparent: true,
      depthTest: true, depthWrite: false, toneMapped: false, side: DoubleSide, forceSinglePass: true });
    if (travelling) material.onBeforeCompile = shader => {
      shader.uniforms.hpExpansion = this.expansion;
      shader.uniforms.hpLift = this.lift;
      shader.uniforms.hpSoftness = this.softness;
      shader.uniforms.hpEdge = { value: edge };
      // Widen in view space across the projected tangent. The contour still
      // moves in world space and depth-tests against the marker and walls.
      shader.vertexShader = `
        attribute vec3 hpOutward, hpTravel;
        attribute float hpSide;
        uniform float hpExpansion, hpLift, hpSoftness, hpEdge;
        varying float vAcross, vSoftness;
      ` + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        transformed += hpOutward * hpExpansion * vec3(hpTravel.x, 1., hpTravel.y);
        transformed.y += hpLift;
      `).replace('#include <project_vertex>', `
        #include <project_vertex>
        vec3 tangentView = mat3(modelViewMatrix) * vec3(-hpOutward.z, 0., hpOutward.x);
        vec2 tangent = tangentView.xy * gl_Position.w - mvPosition.xy * projectionMatrix[2][3] * tangentView.z;
        vec2 normalView = vec2(tangent.y, -tangent.x) / max(length(tangent), .00001);
        vAcross = hpSide;
        vSoftness = mix(1., hpSoftness, hpTravel.z);
        gl_Position.xy += normalView * hpSide * hpEdge * vSoftness
          * vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
      `);
      // Analytic falloff confines the blur to the wave. Keep the centre line
      // legible at plan scale without sampling or blurring the scene.
      shader.fragmentShader = `
        varying float vAcross, vSoftness;
      ` + shader.fragmentShader.replace('#include <alphatest_fragment>', `
        float distanceToLine = abs(vAcross);
        float aa = clamp(.5 * fwidth(vAcross), .001, .45);
        float core = max(1.0 / vSoftness, aa);
        float ink = 1.0 - smoothstep(core - aa, core + aa, distanceToLine);
        float glow = .52 * exp(-4.8 * distanceToLine * distanceToLine);
        diffuseColor.a *= mix(glow, 1.0, ink);
        #include <alphatest_fragment>
      `);
    };
    if (travelling) material.customProgramCacheKey = () => 'hp-expanding-alarm-wave-v3';
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.userData.plan3dPick = { occludes: false };
    this.mesh.userData.plan3dCaption = true;
  }

  update(now: number): void {
    const [kind, start, period, alpha] = this.timeline;
    const elapsed = (now / 1000 - start) / period;
    const active = elapsed >= 0 && (kind === 2 || elapsed < 1);
    const phase = (Math.max(0, elapsed) * (this.style === 'event' ? 3 : 1)) % 1;
    const travelling = this.verticalTravel !== 0;
    const calm = this.style === 'presence' || this.style === 'running';
    const breath = calm ? .5 - .5 * Math.cos(phase * 2 * Math.PI) : 0;
    if (travelling) {
      const progress = calm ? breath : phase * (1.35 - .35 * phase);
      this.expansion.value = this.spread * progress;
      this.lift.value = this.verticalTravel * progress;
      this.softness.value = 2.5 + (calm ? 2 : MAX_SOFTNESS - 2.5) * progress;
    }
    // Both waves are invisible at the seam, including on a delayed frame.
    const smooth = (t: number) => t * t * (3 - 2 * t);
    const envelope = calm ? (this.style === 'presence' ? .34 + .46 * breath : .45 + .55 * breath)
      : travelling ? smooth(Math.min(1, phase / .32, (1 - phase) / .36))
      : kind === 2 ? 1 : phase < .15 ? smooth(phase / .15)
      : phase > .75 ? smooth((1 - phase) / .25) : 1;
    this.mesh.material.opacity = active ? alpha * envelope : 0;
    this.mesh.visible = active;
  }

  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
