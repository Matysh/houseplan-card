import { RENDER_UNITS_PER_CM } from '../test-build/physical-coordinates.js';
import assert from 'node:assert/strict';
import { startIsoPaintScene } from './helpers/iso-paint-scene.mjs';
import { bundledGlbPath } from './helpers/bundled-glb-module.mjs';
import { texturedModelGlbFixture } from './helpers/model-glb-fixture.mjs';
import { reportPageErrors } from './serve.mjs';

const fixtures = [texturedModelGlbFixture(), texturedModelGlbFixture({alphaMode:'MASK'}),
  texturedModelGlbFixture({alphaMode:'BLEND',litBlend:true}), texturedModelGlbFixture({differentTexture:true})]
  .map(({row,bytes}) => ({row,bytes:[...bytes]}));
const file = bundledGlbPath();
const {page,browser} = await startIsoPaintScene({width:1050,height:840,browserArgs:['--enable-unsafe-swiftshader']});
try {
  const report = await page.evaluate(async ({file,fixtures,unitsPerCm}) => {
    const exports = await import(file);
    const {decodeModelAsset} = Object.values(exports).find(value => typeof value?.decodeModelAsset === 'function');
    const assets = new Map(await Promise.all(fixtures.map(async ({row,bytes}) =>
      [row.asset_id, await decodeModelAsset(row, Uint8Array.from(bytes).buffer, false, false)])));
    const sources = [...assets.values()].map(({scene}) => {
      let material;
      scene.traverse(node => { if (node.isMesh) material = node.material; });
      return material;
    });
    const finish = {key:'furn.top', color:'#d4ba97', pattern:'oak_fine', authored:true};
    sources[0].name = finish.key;
    sources[0].color.set(finish.color);
    const texel = map => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 2;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(map.image,0,0);
      return [...ctx.getImageData(0,0,1,1).data];
    };
    const {world,viewport,frame,presentation} = window.__isoPaint._plan3dHost;
    const {decorWidth,decorHeight} = presentation.world;
    // The synthetic catalog uses the same scene and depth pass as ordinary View.
    const lab = world.labModels;
    let active = false, draws = 0;
    const gl = viewport.output.renderer.getContext();
    const modes = ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'];
    const methods = Object.fromEntries(modes.map(name => [name,gl[name]]));
    const renderer = viewport.output.renderer;
    const originalRender = renderer.render;
    let scenePasses = 0;
    renderer.render = function(...args) {
      if (args[0] === frame.scene) scenePasses++;
      return originalRender.apply(this,args);
    };
    const setup = (n, asset = 0, extra = {}) => ({id:`test-${n}`,kind:'model3d',asset_id:fixtures[asset].row.asset_id,
      name:'Catalog sample',x:.12+(n%10)*.075,y:.12+Math.floor(n/10)*.13,w:.035,h:.035,
      angle:(n%4)*90,flip_h:n%3===0,height_cm:45,elevation_cm:0,stock:{opacity:1},...extra});
    const measure = (shapes, revision) => {
      lab.present(shapes,decorWidth,decorHeight,unitsPerCm,assets,revision);
      const restore = [];
      for (const root of [lab.group,lab.stockBatches]) root.traverse(mesh => {
        if (!mesh.isMesh) return;
        const {onBeforeRender,onAfterRender} = mesh;
        mesh.onBeforeRender = function(...args) { onBeforeRender.apply(this,args); active=true; };
        mesh.onAfterRender = function(...args) { active=false; onAfterRender.apply(this,args); };
        restore.push(() => Object.assign(mesh,{onBeforeRender,onAfterRender}));
      });
      draws=0;
      scenePasses=0;
      try { viewport.present({...frame},true); return {draws,batches:lab.stockBatches.children.length,scenePasses}; }
      finally { for (const restoreMesh of restore) restoreMesh(); }
    };
    try {
      for (const name of modes) gl[name] = function(...args) {
        if (active) draws++;
        return methods[name].apply(this,args);
      };
      const physical = () => {
        // The real output must retain GLB properties, including in the shared
        // draw. A successful retry with a basic material is not a PBR pass.
        sources[0].roughness = .28;
        sources[0].metalness = .88;
        measure([setup(0),setup(1)],61);
        const batch = lab.stockBatches.children[0].material;
        const studio = batch.envMap;
        const modes = [];
        for (const [k,stock] of [false,true].entries()) {
          const item = setup(0);
          if (!stock) delete item.stock;
          const original = sources[0];
          const data = original.map.clone();
          data.colorSpace = '';
          original.normalMap = original.metalnessMap = original.roughnessMap = original.aoMap = data;
          original.normalScale.set(.65,-.65);
          original.aoMapIntensity = .42;
          original.emissive.setRGB(.2,.15,.1);
          original.emissiveMap = original.map;
          measure([item],62+k);
          const m = lab.group.getObjectByProperty('isMesh',true).material;
          modes.push(!!m.isMeshStandardMaterial && m.envMap === studio && m.map === original.map &&
            m.normalMap === data && m.normalScale.y === -.65 && m.aoMapIntensity === .42 &&
            m.emissiveMap === m.map && m.roughnessMap === data && m.metalnessMap === data);
        }
        const repeated = measure([0,1,2].map(n=>setup(n,0,{flip_h:false})),66);
        const instances = lab.stockBatches.children[0]?.instanceMatrix?.count;
        measure([setup(0,2)],64);
        const glass = lab.group.getObjectByProperty('isMesh',true).material;
        const result = { repeated, instances, batch: !!batch.isMeshStandardMaterial && !!studio && batch.metalness === .88 && batch.roughness === .28,
          modes, glass: !!glass.isMeshStandardMaterial && glass.transparent && !glass.depthWrite && !glass.alphaTest,
          failures: viewport.output.hadShaderFailure };
        // Exercise the same retry boundary as a failed link, without poisoning
        // the shared WebGL driver or relying on a particular GPU limit.
        const render = renderer.render;
        let passes=0;
        renderer.render = function(...args) {
          const value = render.apply(this,args);
          if (args[0] === frame.scene && ++passes === 1) {
            const program = renderer.properties.get(glass).currentProgram.program;
            viewport.output.failedPrograms.set(program, 'shader-link');
            viewport.output.hadShaderFailure = true;
            viewport.output.shaderFailure = 'shader-link';
          }
          return value;
        };
        try {
          viewport.present({...frame},true);
          const fallback = lab.group.getObjectByProperty('isMesh',true).material;
          result.recovered = passes === 2 && !!fallback.isMeshBasicMaterial && fallback.transparent &&
            fallback.map === glass.map && !viewport.blocked;
        } finally { renderer.render = render; }
        return result;
      };
      return {
        litBlend:sources[2].isMeshStandardMaterial && sources[2].transparent && sources[2].map.channel === 0,
        differentTexel:texel(sources[0].map).some((value,i) => value !== texel(sources[3].map)[i]),
        stencil:gl.getContextAttributes().stencil,
        scales:[1,10,50].map(n=>measure(Array.from({length:n},(_,i)=>setup(i)),n)),
        incompatible:measure([setup(0),setup(1),setup(2,1),setup(3,2),setup(4,3)],51),
        overlap:measure([setup(0),setup(1,0,{x:.12,y:.12}),setup(2)],52),
        sameGeometryDifferentMap:measure([setup(0),setup(1),setup(2,0,{
          stock:{opacity:1,finishes:[finish]},material_patterns:{[finish.key]:'oak_pale'},
        })],53),
        physical:physical(),
      };
    } finally {
      renderer.render = originalRender;
      for (const name of modes) gl[name]=methods[name];
    }
  },{file,fixtures,unitsPerCm:RENDER_UNITS_PER_CM});
  console.log(JSON.stringify(report));
  assert.deepEqual(report.physical,{repeated:{draws:1,batches:1,scenePasses:1},instances:3,batch:true,modes:[true,true],glass:true,failures:false,recovered:true});
  assert.equal(report.stencil,false);
  assert.equal(report.litBlend,true);
  assert.equal(report.differentTexel,true);
  assert.deepEqual(report.scales,[0,1,1].map(batches => ({draws:1,batches,scenePasses:1})));
  // BLEND double-sided is 2 draws; MASK and the different map remain one each.
  assert.deepEqual(report.incompatible,{draws:5,batches:1,scenePasses:1});
  assert.deepEqual(report.overlap,{draws:3,batches:0,scenePasses:1});
  assert.deepEqual(report.sameGeometryDifferentMap,{draws:2,batches:1,scenePasses:1});
  assert.equal(await reportPageErrors(),false);
} finally {
  await browser.close();
}
