/** Local UI Lab #1627. Browser-local GLB library; no HA storage/API contract. */
import {html, nothing} from 'lit';
import {BoxGeometry, Box3, Vector3, Group, Mesh, Float32BufferAttribute, MeshBasicMaterial, Color, Scene, OrthographicCamera, WebGLRenderer, HemisphereLight, DirectionalLight, ACESFilmicToneMapping, EdgesGeometry, Plane, DoubleSide, type Material, type Object3D} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {LineSegments2} from 'three/addons/lines/LineSegments2.js';
import {LineSegmentsGeometry} from 'three/addons/lines/LineSegmentsGeometry.js';
import {LineMaterial} from 'three/addons/lines/LineMaterial.js';
import {GRID_PITCH, NORM_W} from './canvas-constants';
import {ensureSettingsDialogStyles} from './editors/settings-styles';
import {dialogPresence} from './dialog-presence';

type ModelAsset={id:string;name:string;bytes:ArrayBuffer;scene:Object3D;size:number[];min:number[];triangles:number;builtin?:boolean;preview?:string;topView?:string;shadowMask?:HTMLCanvasElement;contactMask?:HTMLCanvasElement};
export type LabModelFloorShadow={x:number;y:number;w:number;h:number;angle:number;elevation:number;unit:number;mask:HTMLCanvasElement;contact:HTMLCanvasElement};
function shadowMask(source:HTMLCanvasElement){
  const canvas=document.createElement('canvas');canvas.width=source.width;canvas.height=source.height;
  const ctx=canvas.getContext('2d')!;ctx.drawImage(source,0,0);ctx.globalCompositeOperation='source-in';
  ctx.fillStyle='rgb(28,32,38)';ctx.fillRect(0,0,canvas.width,canvas.height);return canvas;
}
export const labModels=new Map<string,ModelAsset>();
let ready:Promise<void>|undefined;
let revision=0;
export const labModelRevision=()=>revision;
export const labModelTopView=(id:string)=>labModels.get(id)?.topView;
const viewHosts=new WeakSet<object>();
export function ensureLabModelViews(host:{requestUpdate():unknown}){
  if(viewHosts.has(host))return;
  viewHosts.add(host);
  void ensureLabModels().then(()=>host.requestUpdate());
}
const thumbnail='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><rect x="3" y="3" width="94" height="94" rx="2" stroke="#03a9f4" stroke-width="2" fill="#03a9f4" fill-opacity=".12"/><path d="M30 38L50 27L70 38V62L50 73L30 62ZM30 38L50 50L70 38M50 50V73" fill="none" stroke="#03a9f4" stroke-width="2"/></svg>');
function topViewEdges(model:Object3D){
  const meshes:Mesh[]=[],materials:Material[]=[],lines:LineSegments2[]=[];
  model.traverse(o=>{if(o instanceof Mesh)meshes.push(o);});
  for(const mesh of meshes){
    // Offset only the temporary face materials, so coplanar edge ink remains
    // clean while the depth buffer still hides legs and other covered parts.
    const face=(source:Material)=>{const m=source.clone();m.polygonOffset=true;m.polygonOffsetFactor=1;m.polygonOffsetUnits=1;materials.push(m);return m;};
    mesh.material=Array.isArray(mesh.material)?mesh.material.map(face):face(mesh.material);
    const edges=new EdgesGeometry(mesh.geometry,25);
    const geometry=new LineSegmentsGeometry().fromEdgesGeometry(edges);edges.dispose();
    const material=new LineMaterial({color:0x343b40,transparent:true,opacity:.8,depthTest:true,depthWrite:false,toneMapped:false});
    // Eight pixels in the 1024px master stay a fine line at normal plan zoom.
    material.linewidth=8;
    const line=new LineSegments2(geometry,material);line.renderOrder=2;mesh.add(line);lines.push(line);
  }
  return ()=>{for(const line of lines){line.removeFromParent();line.geometry.dispose();line.material.dispose();}for(const m of materials)m.dispose();};
}
// Render the actual GLB once, including its materials/textures. Reopening the
// catalog only displays cached images, without keeping another WebGL context.
function ensureModelPreviews(){
  const missing=[...labModels.values()].filter(a=>!a.preview||!a.topView);
  if(!missing.length)return;
  const renderer=new WebGLRenderer({alpha:true,antialias:true});
  try{
    renderer.setClearColor(0,0);
    renderer.toneMapping=ACESFilmicToneMapping;
    for(const asset of missing){
      const scene=new Scene(),center=new Vector3(...asset.min).addScaledVector(new Vector3(...asset.size),.5);
      const model=new Group();model.add(asset.scene.clone(true));model.position.copy(center).negate();scene.add(model);
      scene.add(new HemisphereLight(0xffffff,0xb4bfcc,2.6));
      const light=new DirectionalLight(0xffffff,3);light.position.set(-3,5,-4);scene.add(light);
      const radius=new Vector3(...asset.size).length()/2;
      const camera=new OrthographicCamera(-1,1,1,-1,radius*.01,radius*10);
      camera.position.set(radius*2,radius*1.5,-radius*2);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
      // Fit all eight bounds corners in this view, including unusually wide GLBs.
      let halfWidth=0,halfHeight=0;
      for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
        const p=new Vector3(x*asset.size[0],y*asset.size[1],z*asset.size[2]).applyMatrix4(camera.matrixWorldInverse);
        halfWidth=Math.max(halfWidth,Math.abs(p.x));halfHeight=Math.max(halfHeight,Math.abs(p.y));
      }
      const extent=Math.max(halfHeight,halfWidth/1.2)*1.16;
      camera.left=-extent*1.2;camera.right=extent*1.2;camera.top=extent;camera.bottom=-extent;camera.updateProjectionMatrix();
      renderer.setSize(240,200,false);
      renderer.render(scene,camera);
      asset.preview=renderer.domElement.toDataURL('image/png');
      // Exact X/Z footprint, without catalog padding or perspective. Image +Y
      // points along world +Z, matching decor coordinates and its rotation.
      const top=new OrthographicCamera(-asset.size[0]/2,asset.size[0]/2,asset.size[2]/2,-asset.size[2]/2,radius*.01,radius*10);
      top.up.set(0,0,-1);top.position.set(0,radius*3,0);top.lookAt(0,0,0);
      const pixels=1024/Math.max(asset.size[0],asset.size[2]);
      renderer.setSize(Math.max(1,Math.round(asset.size[0]*pixels)),Math.max(1,Math.round(asset.size[2]*pixels)),false);
      renderer.render(scene,top);asset.shadowMask=shadowMask(renderer.domElement);
      // Keep only the lowest 2.5% of the geometry: legs contact the floor
      // individually, while a cabinet gets a continuous halo around its base.
      const contactMaterial=new MeshBasicMaterial({color:0xffffff,side:DoubleSide});
      scene.overrideMaterial=contactMaterial;
      renderer.clippingPlanes=[new Plane(new Vector3(0,-1,0),-asset.size[1]/2+asset.size[1]*.025)];
      try{renderer.render(scene,top);asset.contactMask=shadowMask(renderer.domElement);}
      finally{renderer.clippingPlanes=[];scene.overrideMaterial=null;contactMaterial.dispose();}
      const disposeEdges=topViewEdges(model);
      try{renderer.render(scene,top);asset.topView=renderer.domElement.toDataURL('image/png');}
      finally{disposeEdges();}
    }
    revision++;
  }finally{renderer.dispose();renderer.forceContextLoss();}
}
async function db(){return new Promise<IDBDatabase>((ok,fail)=>{const r=indexedDB.open('houseplan-ui-lab-models-1627',1);r.onupgradeneeded=()=>r.result.createObjectStore('files',{keyPath:'id'});r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});}
async function persist(asset:ModelAsset){const d=await db(); await new Promise<void>((ok,fail)=>{const t=d.transaction('files','readwrite');t.objectStore('files').put({id:asset.id,name:asset.name,bytes:asset.bytes});t.oncomplete=()=>ok();t.onerror=()=>fail(t.error);});d.close();}
function inspect(bytes:ArrayBuffer){
  if(bytes.byteLength>10*1024*1024) throw Error('Файл больше 10 МБ. Уменьшите модель перед загрузкой.');
  const v=new DataView(bytes); if(bytes.byteLength<20||v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2)throw Error('Нужен файл GLB (glTF 2.0).');
  const json=JSON.parse(new TextDecoder().decode(bytes.slice(20,20+v.getUint32(12,true))));
  if([...json.buffers??[],...json.images??[]].some((x:any)=>x.uri))throw Error('Сохраните модель и текстуры внутри одного GLB, без внешних файлов.');
  const allowed=['KHR_materials_unlit','KHR_texture_transform'];
  if((json.extensionsRequired??[]).some((x:string)=>!allowed.includes(x)))throw Error('Эта модель использует неподдерживаемое сжатие или расширение. Экспортируйте обычный GLB.');
}
async function parse(id:string,name:string,bytes:ArrayBuffer,builtin=false){
  inspect(bytes);
  const gltf=await new GLTFLoader().parseAsync(bytes,'');
  const scene=gltf.scene; scene.updateMatrixWorld(true);
  const bounds=new Box3().setFromObject(scene),size=bounds.getSize(new Vector3());
  if(!size.toArray().every(n=>Number.isFinite(n)&&n>0))throw Error('В модели нет объёмной геометрии.');
  let triangles=0,draws=0;
  scene.traverse(o=>{if(o instanceof Mesh){triangles+=(o.geometry.index?.count??o.geometry.getAttribute('position').count)/3;draws++;}});
  if(triangles>100000||draws>128)throw Error('Модель слишком сложная: максимум 100 000 треугольников и 128 частей.');
  const asset={id,name,bytes,scene,size:size.toArray(),min:bounds.min.toArray(),triangles,builtin}; labModels.set(id,asset);revision++;return asset;
}

// Small original GLB examples: real meshes and materials, in metres.
function boxGlb(parts:number[][]):ArrayBuffer{
  const buffers:Uint8Array[]=[],views:any[]=[],accessors:any[]=[],meshes:any[]=[],nodes:any[]=[],materials:any[]=[];let offset=0;
  const add=(a:Float32Array|Uint32Array,type:string,componentType:number,min?:number[],max?:number[])=>{const b=new Uint8Array(a.buffer);buffers.push(b);const vi=views.push({buffer:0,byteOffset:offset,byteLength:b.length})-1;offset+=b.length;return accessors.push({bufferView:vi,componentType,count:a.length/(type==='VEC3'?3:1),type,...min?{min,max}:{}})-1;};
  for(const [x,y,z,w,h,d,color] of parts){const g=new BoxGeometry(w,h,d);g.computeBoundingBox();const p=g.getAttribute('position'),n=g.getAttribute('normal');
    const pi=add(new Float32Array(p.array),'VEC3',5126,g.boundingBox!.min.toArray(),g.boundingBox!.max.toArray()),ni=add(new Float32Array(n.array),'VEC3',5126),ii=add(new Uint32Array(g.index!.array),'SCALAR',5125);
    const c=new Color(color); const material=materials.push({pbrMetallicRoughness:{baseColorFactor:[c.r,c.g,c.b,1],metallicFactor:0,roughnessFactor:.8}})-1;
    const mesh=meshes.push({primitives:[{attributes:{POSITION:pi,NORMAL:ni},indices:ii,material}]})-1;nodes.push({mesh,translation:[x,y,z]});g.dispose();}
  const json={asset:{version:'2.0',generator:'House Plan UI Lab synthetic models'},scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,meshes,materials,buffers:[{byteLength:offset}],bufferViews:views,accessors};
  const raw=new TextEncoder().encode(JSON.stringify(json)),jl=Math.ceil(raw.length/4)*4,total=12+8+jl+8+offset,out=new ArrayBuffer(total),dv=new DataView(out),u=new Uint8Array(out);
  dv.setUint32(0,0x46546c67,true);dv.setUint32(4,2,true);dv.setUint32(8,total,true);dv.setUint32(12,jl,true);dv.setUint32(16,0x4e4f534a,true);u.fill(32,20,20+jl);u.set(raw,20);dv.setUint32(20+jl,offset,true);dv.setUint32(24+jl,0x004e4942,true);let at=28+jl;for(const b of buffers){u.set(b,at);at+=b.length;}return out;
}
export function ensureLabModels(){return ready??= (async()=>{
  const wood=0x9c785b,blue=0x527a86,white=0xe6e3db;
  const chair=[[0,.46,0,.54,.12,.54,blue],[0,.78,.23,.54,.55,.08,blue],...[-.2,.2].flatMap(x=>[-.2,.2].map(z=>[x,.22,z,.055,.44,.055,wood]))];
  const cabinet=[[0,.75,0,1.1,1.5,.4,wood],[-.267,.77,-.212,.52,1.38,.025,white],[.267,.77,-.212,.52,1.38,.025,white],[-.04,.85,-.24,.025,.18,.025,0x454e54],[.04,.85,-.24,.025,.18,.025,0x454e54]];
  const pendant=[[0,.28,0,.52,.3,.52,white],[0,.61,0,.025,.38,.025,0x53585c],[0,.82,0,.15,.04,.15,wood],[0,.12,0,.4,.02,.4,0xffd997]];
  await Promise.all([parse('lab-chair','Стул · пример.glb',boxGlb(chair),true),parse('lab-cabinet','Шкаф · пример.glb',boxGlb(cabinet),true),parse('lab-pendant','Подвесной светильник · пример.glb',boxGlb(pendant),true)]);
  try{const d=await db();const rows=await new Promise<any[]>((ok,fail)=>{const r=d.transaction('files').objectStore('files').getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});d.close();for(const row of rows)await parse(row.id,row.name,row.bytes);}catch{/* Built-in examples remain available. */}
  ensureModelPreviews();
})();}
const states=new WeakMap<object,{open:boolean;busy:boolean;error:string;selected:string;w:number;d:number;h:number;dialog?:any}>();
function state(host:any){let s=states.get(host);if(!s){s={open:false,busy:false,error:'',selected:'',w:0,d:0,h:0};states.set(host,s);}return s;}
export function openLabModelProperties(runtime:any,shape:any){const s=state(runtime.host);s.dialog={...shape,labModel:{...shape.labModel}};ensureSettingsDialogStyles(runtime.host);runtime.host.requestUpdate();}
function input(label:string,value:number,change:(v:number)=>void,min=.1,help=''){
  return html`<div class="hpf-field"><label class="hpf-label">${label}${help?html`<span class="help" data-hp-tooltip=${help} style="margin-left:8px">?</span>`:nothing}</label><div class="colorrow"><input class="hpf-input namein" type="number" step="1" min=${min} max="10000" .value=${String(Math.round(value*100)/100)} @input=${(e:Event)=>{const n=Number((e.target as HTMLInputElement).value);if(Number.isFinite(n)&&n>=min&&n<=10000)change(n);}}/><span>см</span></div></div>`;
}
export function renderLabModelButton(runtime:any){
  const host=runtime.host,s=state(host);
  return html`<button class="btn dtool" data-hp="tool" data-tool="model3d" @click=${async()=>{ensureSettingsDialogStyles(host);s.open=true;await ensureLabModels();ensureModelPreviews();if(!s.selected&&labModels.size){const a=[...labModels.values()][0];s.selected=a.id;s.w=a.size[0]*100;s.d=a.size[2]*100;s.h=a.size[1]*100;}host.requestUpdate();}}><ha-icon icon="mdi:cube-outline"></ha-icon><span class="ml">3D-модели</span></button>`;
}
export function renderLabModels(runtime:any){
  const host=runtime.host,s=state(host),assets=[...labModels.values()];
  const choose=(a:ModelAsset)=>{s.selected=a.id;s.w=a.size[0]*100;s.d=a.size[2]*100;s.h=a.size[1]*100;host.requestUpdate();};
  const used=(id:string)=>(host._serverCfg?.spaces??[]).flatMap((sp:any)=>sp.decor??[]).filter((sh:any)=>sh.labModel?.asset===id).length;
  const close=()=>{s.open=false;host.requestUpdate();};
  const upload=async(e:Event)=>{const file=(e.target as HTMLInputElement).files?.[0];if(!file)return;s.busy=true;s.error='';host.requestUpdate();try{
    const bytes=await file.arrayBuffer();const sum=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');
    const a=await parse(sum,file.name,bytes);ensureModelPreviews();await persist(a);choose(a);
  }catch(e){s.error=e instanceof Error?e.message:String(e);}finally{s.busy=false;host.requestUpdate();}};
  const total=assets.reduce((n,a)=>n+a.bytes.byteLength,0);
  const dialog=s.dialog,factor=host._cellCm/GRID_PITCH;
  const save=()=>{const before=runtime._geometrySnapshot();host._curSpaceCfg.decor=host._decorList.map((sh:any)=>sh.id===dialog.id?dialog:sh);s.dialog=undefined;runtime._recordGeometry('Изменение 3D-модели',before);runtime._saveConfig();host.requestUpdate();};
  return html`${dialogPresence(s.open?html`<hp-dialog form-shell settings-layout class="ui-dialog" wide .hass=${host._presentation} .title=${'3D-модели'} icon="mdi:cube-outline" @hp-close=${close}>
    <div class="body hpf-form" style="display:grid;gap:16px;padding:20px">
      <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap"><label class="btn imageupload"><ha-icon icon="mdi:upload"></ha-icon>${s.busy?'Загрузка…':'Загрузить GLB'}<input type="file" accept=".glb,model/gltf-binary" ?disabled=${s.busy} @change=${upload}/></label><span style="font-size:12px;color:var(--secondary-text-color)">${assets.length} файлов · ${(total/1048576).toFixed(2)} / 256 МБ</span></div>
      <p style="margin:0;font-size:13px;color:var(--secondary-text-color);line-height:1.5">Модели из SketchUp и других редакторов предварительно экспортируйте в GLB. Текстуры должны быть внутри файла. До 10 МБ на модель.</p>
      ${s.error?html`<div role="alert" class="habindingbanner">${s.error}</div>`:nothing}
      <div style="display:grid;gap:8px">${assets.map(a=>html`<div style="display:flex;gap:8px;align-items:stretch"><button class="btn" style=${`flex:1;justify-content:flex-start;text-align:left;min-height:96px;gap:14px;${s.selected===a.id?'border-color:var(--primary-color);box-shadow:inset 0 0 0 1px var(--primary-color)':''}`} aria-pressed=${s.selected===a.id} @click=${()=>choose(a)}><img src=${a.preview??thumbnail} alt="" width="96" height="80" style="display:block;flex:0 0 96px;object-fit:contain;background:var(--secondary-background-color,#f5f5f5);border-radius:4px"/><span style="display:grid;gap:4px"><strong>${a.name}</strong><small>${[a.size[0],a.size[2],a.size[1]].map(v=>(v*100).toFixed(0)).join(' × ')} см · ${Math.round(a.triangles)} треугольников${used(a.id)?` · На плане: ${used(a.id)}`:''}</small></span></button><button class="btn ghost" aria-label="Удалить файл" data-hp-tooltip=${used(a.id)?'Модель размещена на плане. Сначала удалите её экземпляры.':'Удалить файл'} ?disabled=${!!used(a.id)||a.builtin} @click=${async()=>{labModels.delete(a.id);revision++;const d=await db();d.transaction('files','readwrite').objectStore('files').delete(a.id);d.close();s.selected='';host.requestUpdate();}}><ha-icon icon="mdi:delete-outline"></ha-icon></button></div>`)}</div>
      ${s.selected?html`<div class="hpf-section-title">Размеры при размещении</div><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px">${input('Длина',s.w,v=>s.w=v)}${input('Ширина',s.d,v=>s.d=v)}${input('Высота',s.h,v=>s.h=v)}</div>${[s.w,s.d,s.h].some(v=>v<1||v>1000)?html`<p class="habindingbanner">Проверьте единицы экспорта: один из размеров меньше 1 см или больше 10 м.</p>`:nothing}`:nothing}
    </div><div class="row" slot="footer"><button class="btn ghost" @click=${close}>Закрыть</button><span class="spacer"></span><button class="btn on" ?disabled=${!s.selected||s.busy} @click=${()=>{const a=labModels.get(s.selected);if(!a)return;const asset={asset_id:a.id,name:a.name,width:s.w,height:s.d,url:a.topView??thumbnail,__labModel:{asset:a.id,name:a.name,height_cm:s.h,elevation_cm:0},__size:{w:s.w,h:s.d}};host._decorAssets.set(a.id,asset);host._decorImagePalette=asset;host._decorTool='image';close();}}><ha-icon icon="mdi:cursor-default-click-outline"></ha-icon>Разместить</button></div>
  </hp-dialog>`:nothing)}
  ${dialogPresence(dialog?html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" .hass=${host._presentation} .title=${dialog.labModel.name} icon="mdi:cube-outline" @hp-close=${()=>{s.dialog=undefined;host.requestUpdate();}}><div class="body hpf-form" style="padding:20px;display:grid;gap:16px"><div class="hpf-section-title">Размеры на плане</div>${input('Длина',dialog.w*NORM_W*factor,v=>dialog.w=v/factor/NORM_W)}${input('Ширина',dialog.h*host._decorH*factor,v=>dialog.h=v/factor/host._decorH)}<div class="hpf-field"><label>Поворот</label><div class="colorrow"><input class="hpf-input" type="number" .value=${String(dialog.angle??0)} @input=${(e:Event)=>dialog.angle=Number((e.target as HTMLInputElement).value)}/><span>°</span></div></div><div class="hpf-section-title">3D</div>${input('Высота',dialog.labModel.height_cm,v=>dialog.labModel.height_cm=v,.1,'Физическая высота модели. Изменение не поднимает нижнюю грань.')}${input('Высота над полом',dialog.labModel.elevation_cm,v=>dialog.labModel.elevation_cm=v,0,'Расстояние от пола до нижней грани модели. 0 — модель стоит на полу.')}<p class="rhint">В 2D и редакторе показан вид модели сверху. Объём виден в 3D.</p></div><div class="row" slot="footer"><button class="btn ghost" @click=${()=>{s.dialog=undefined;host.requestUpdate();}}>Отмена</button><span class="spacer"></span><button class="btn on" @click=${save}>Сохранить</button></div></hp-dialog>`:nothing)}`;
}

export class LabModelWorld{
  readonly group=new Group();private key='';private waiting=false;
  shadows:LabModelFloorShadow[]=[];
  get shadowKey(){return this.key;}
  constructor(private changed?:()=>void, private litMaterial?:(params:any)=>MeshBasicMaterial){}
  present(shapes:any[],width:number,depth:number,cellCm:number){
    if(!this.waiting){this.waiting=true;void ensureLabModels().then(()=>this.changed?.());}
    const key=JSON.stringify([revision,shapes,width,depth,cellCm]);if(key===this.key)return;this.key=key;this.group.traverse(o=>{if(o instanceof Mesh){o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();}});this.group.clear();
    const unit=GRID_PITCH/cellCm;this.shadows=[];
    for(const sh of shapes){const a=labModels.get(sh.labModel.asset);if(!a)continue;const root=a.scene.clone(true),wrapper=new Group(),s=a.size,min=a.min;
      const sx=sh.w*width/s[0],sy=sh.labModel.height_cm*unit/s[1],sz=sh.h*depth/s[2];
      if(a.shadowMask&&a.contactMask)this.shadows.push({x:(sh.x+sh.w/2)*width,y:(sh.y+sh.h/2)*depth,w:sh.w*width,h:sh.h*depth,
        angle:(sh.angle??0)*Math.PI/180,elevation:Math.max(0,sh.labModel.elevation_cm),unit,mask:a.shadowMask,contact:a.contactMask});
      root.scale.set(sx,sy,sz);root.position.set(-(min[0]+s[0]/2)*sx,-min[1]*sy,-(min[2]+s[2]/2)*sz);
      root.traverse(o=>{if(o instanceof Mesh){
        o.geometry=o.geometry.clone(); if(!o.geometry.getAttribute('normal'))o.geometry.computeVertexNormals();
        const normals=o.geometry.getAttribute('normal'),previous=o.geometry.getAttribute('color'),colors=new Float32Array(normals.count*3);
        for(let i=0;i<normals.count;i++){const shade=.76+.20*Math.max(0,normals.getY(i))+.08*normals.getX(i)-.08*normals.getZ(i);
          colors[i*3]=(previous?.getX(i)??1)*shade;colors[i*3+1]=(previous?.getY(i)??1)*shade;colors[i*3+2]=(previous?.getZ(i)??1)*shade;}
        o.geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
        const material=(m:any)=>(this.litMaterial ?? ((params:any)=>new MeshBasicMaterial(params)))({color:m.color??new Color('white'),map:m.map??null,vertexColors:true,side:m.side,transparent:m.transparent,opacity:m.opacity,alphaTest:m.alphaTest,depthWrite:!m.transparent});o.material=Array.isArray(o.material)?o.material.map(material):material(o.material);}});
      wrapper.add(root);wrapper.rotation.y=-(sh.angle??0)*Math.PI/180;wrapper.position.set((sh.x+sh.w/2)*width,sh.labModel.elevation_cm*unit,(sh.y+sh.h/2)*depth);this.group.add(wrapper);
    }
  }
}
