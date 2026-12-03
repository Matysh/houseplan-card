import assert from 'node:assert/strict';
import {markerHeightLimitCm,markerHeightGeometry,markerHeightDraftValid,markerHeightFields,MARKER_BODY_HEIGHT_CM,LED_BODY_HEIGHT_CM} from './marker-height.js';
import {isoDisplayWallHeight} from './iso-projection.js';
import {gridVisualUnits} from './grid-scale.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
for(const wallCm of [20,140,280,350.5,600]) for(const strip of [false,true]) {
 const space={settings:{wall_section_height_cm:wallCm}};
 const limit=markerHeightLimitCm(strip,space);
 near(limit,wallCm-(strip?LED_BODY_HEIGHT_CM:MARKER_BODY_HEIGHT_CM));
 for(const cell of [2.54,5,20]) {
  const wall=gridVisualUnits(isoDisplayWallHeight(space),cell);
  const geometry=markerHeightGeometry(limit,cell,wall,50,strip);
  assert.notEqual(geometry.level,'auto');near(geometry.top,wall);
  assert.equal(markerHeightGeometry(limit+.001,cell,wall,50,strip).level,'auto');
 }
 for(const imperial of [false,true]) {
  const draft={heightTouched:true,heightText:String(limit/(imperial?2.54:1))};
  assert.ok(markerHeightDraftValid(draft,imperial,limit));
  near(markerHeightFields(draft,imperial,limit).height_cm,limit);
  assert.equal(markerHeightDraftValid({...draft,heightText:String((limit+.01)/(imperial?2.54:1))},imperial,limit),false);
 }
}
near(markerHeightLimitCm(false,{settings:{wall_section_height_cm:280}}),273.52);
near(markerHeightLimitCm(true,{settings:{wall_section_height_cm:280}}),277.975);
console.log('PASS dynamic wall limits: icons, LED strips, metric/imperial fields and 3D geometry');
