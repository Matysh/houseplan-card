const fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync('demo/ui-lab/app.mjs','utf8');
const adapt=new Function(src.slice(src.indexOf('function adaptCameraResolution'),src.indexOf('const notice ='))+';return adaptCameraResolution')();
let cb;globalThis.window={__lab:{}};globalThis.location={search:''};
globalThis.document={timeline:{currentTime:0},hidden:false};
globalThis.requestAnimationFrame=f=>{cb=f;return 1};globalThis.cancelAnimationFrame=()=>cb=null;
const viewport={frame:{motion:true},pixelSize:(s=1)=>s};
adapt({viewport});
function draw(ms){let scale=viewport.pixelSize(1);document.timeline.currentTime+=ms;let f=cb;cb=null;f?.(document.timeline.currentTime);return scale}
function run(fps,n){let s;for(let i=0;i<n;i++)s=draw(1000/fps);return s}

function reset(){viewport.frame.motion=false;assert.equal(draw(16),1);viewport.frame.motion=true}
function down(){run(35,6);assert.equal(run(60,2),.70)}
assert.equal(run(60,120),1);draw(88);assert.equal(run(60,18),1);reset();
down();assert.equal(run(60,60),.70);assert.equal(draw(1000/60),.75);
assert.equal(run(60,325),1);console.log('PASS 60 Hz ramps back to 100% during movement');
reset();down();run(60,60);assert.equal(run(45,8),.75);assert.equal(run(60,2),.70);
assert.equal(run(60,176),.70);assert.equal(run(60,10),.75);
console.log('PASS roll back 75% to 70%, 3s pause and retry');
reset();down();assert.equal(run(57,126),.70);assert.equal(run(58,61),.75);reset();
assert.equal(run(20,35),.5);reset();
for(let i=0;i<30;i++){document.timeline.currentTime+=65;assert.equal(draw(16),1)}
window.__lab.fullMotionPixels=true;assert.equal(run(20,50),1);
console.log('PASS 57/58 FPS boundaries, 50% minimum, full stills, idle input and bypass');
