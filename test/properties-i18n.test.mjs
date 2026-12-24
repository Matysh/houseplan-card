import test from 'node:test';
import { UI_LANGUAGES } from '../scripts/i18n-languages.mjs';
import assert from 'node:assert/strict';
import {propertiesT,PROPERTIES_KEYS} from '../test-build/editors/properties/strings.js';
import {PROPERTIES_LANGUAGE_RUNTIME} from '../test-build/i18n/properties.js';
import {modelUploadFailure,modelUploadMessage} from '../test-build/model-upload-errors.js';
import {LAZY_NAMESPACES} from '../scripts/i18n-languages.mjs';
import {ensureLanguage} from '../test-build/i18n/registry.js';
import {t} from '../test-build/i18n.js';

// Before any load a lazy language reads synchronous English, never a raw key.
test('#1989 lazy properties copy falls back to English until its chunk settles',()=>{
  assert.ok(LAZY_NAMESPACES.properties.length>=3);
  for(const lang of LAZY_NAMESPACES.properties)assert.equal(propertiesT(lang,'wall'),propertiesT('en','wall'));
});
test('#1989 every lazy properties dictionary is complete, translated and keeps placeholders',async()=>{
  const holes=value=>(value.match(/\{\w+\}/g)??[]).sort();
  // Reviewed by eye: units, symbols and genuine homographs.
  const same=new Set(['cm','inch','none','model_3d','diameter','horizontal','vertical','finish_frame','finish_cable','finish_inner','finish_posts']);
  const dictionaries=[];
  for(const lang of LAZY_NAMESPACES.properties){
    await ensureLanguage(lang);await PROPERTIES_LANGUAGE_RUNTIME.ensure(lang);
    assert.equal(PROPERTIES_LANGUAGE_RUNTIME.state(lang),'ready',lang);
    const dictionary=PROPERTIES_LANGUAGE_RUNTIME.dictionary(lang);dictionaries.push(dictionary);
    for(const [key,value] of Object.entries(dictionary))assert.ok(value.trim(),`${lang}:${key}`);
    for(const key of PROPERTIES_KEYS){
      const value=propertiesT(lang,key),en=propertiesT('en',key);
      assert.deepEqual(holes(value),holes(en),`${lang}:${key}`);
      if(key in dictionary&&!same.has(key))assert.notEqual(value,en,`${lang}:${key} is not translated`);
    }
    for(const [key,value] of Object.entries(dictionary).filter(([key])=>key.startsWith('upload.')))
      if(!['upload.maximum','upload.mib'].includes(key))assert.equal(value.includes('{limit}'),
        modelUploadMessage('en',{kind:key.slice(7),limit:5}).includes('(maximum'),`${lang}:${key}`);
    assert.ok(modelUploadMessage(lang,modelUploadFailure(413,{error:'too_large',reason:'file_bytes',limit:1048576}))
      .includes(` (${dictionary['upload.maximum']} 1 MiB)`),lang);
  }
  for(const dictionary of dictionaries)assert.deepEqual(Object.keys(dictionary).sort(),Object.keys(dictionaries[0]).sort());
});

test('#931 all panel copy has RU/EN coverage with matching substitution contracts and English fallback',()=>{
  for(const key of PROPERTIES_KEYS){
    const en=propertiesT('en',key),ru=propertiesT('ru',key);
    assert.ok(typeof en==='string'&&en.trim(),key);assert.ok(typeof ru==='string'&&ru.trim(),key);
    assert.deepEqual(en.match(/\{\w+\}/g)?.sort()??[],ru.match(/\{\w+\}/g)?.sort()??[],key);
    assert.equal(propertiesT('unknown',key),en,key);
  }
  for(const [key,canonical] of [['title','btn.properties'],['copy','btn.copy'],['delete','btn.delete'],['cancel','btn.cancel'],['fill','decor.fill'],['line','decor.line'],['rect','decor.rect'],['ellipse','decor.ellipse'],['furniture','decor.furniture']])
    for(const lang of ['ru','en'])assert.equal(propertiesT(lang,key),t(lang,canonical));
  for(const lang of ['ru','en'])assert.ok(!/Length|Длина/i.test(t(lang,'opening.length_label')));
});

test('#963 changed endpoint/direction/menu copy is translated in every supported locale',async()=>{
  for(const lang of UI_LANGUAGES){
    await PROPERTIES_LANGUAGE_RUNTIME.ensure(lang);
    for(const key of ['contour_context','into_room','outside']){
      const value=propertiesT(lang,key,{name:'Custom room'});
      assert.ok(value.trim());assert.ok(!/\{\w+\}/.test(value));
      if(lang!=='en')assert.notEqual(value,propertiesT('en',key,{name:'Custom room'}));
    }
    for(const key of ['markup.rooms','decor.shapes','markup.resize'])assert.ok(t(lang,key)!==key);
    assert.ok(propertiesT(lang,'into_room',{name:'Custom room'}).includes('Custom room'));
  }
});
