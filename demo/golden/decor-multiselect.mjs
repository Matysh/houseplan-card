export function addDecorMultiselectFixture(fixture,scenario) {
  const shape=(id,x,color,opacity)=>({id,kind:'rect',x,y:.35,w:.2,h:.15,angle:id==='group-a'?17:-12,
    color,opacity,width_cm:2,fill:true,fill_color:'#9fbbbb',fill_opacity:.4});
  const decor=scenario.decorGroupStyle ? [
    {id:'group-a',kind:'furniture',x:.18,y:.35,w:.24,h:.18,symbol:'sofa',color:'#ff0000',opacity:.3},
    {id:'group-b',kind:'furniture',x:.6,y:.35,w:.2,h:.2,symbol:'armchair',color:'#0000ff',opacity:.8},
  ] : [shape('group-a',.18,'#ff0000',.3),shape('group-b',.6,'#0000ff',.8)];
  fixture.config.spaces.push({id:scenario.space,title:'Общий декор',cell_cm:5,view_box:[0,0,1,1],rooms:[],decor,
  });
}

export async function prepareDecorMultiselect(page,scenario) {
  const root=page.locator('houseplan-card');
  for(const [index,id] of ['group-a','group-b'].entries()){
    const target=root.locator(`.decorlayer ${scenario?.decorGroupStyle?'.dfurniturehit':''}[data-hp="decor"][data-id="${id}"]`).first();
    if(index)await page.keyboard.down('Control');
    if(scenario?.decorGroupStyle){
      const point=await target.evaluate(el=>{
        const root=el.getRootNode(),stage=root.querySelector('.stage').getBoundingClientRect();
        // The Properties panel can cover a path's historical quarter point.
        // Choose a genuinely exposed SVG hit; never click through the panel.
        for(let index=0;index<64;index++){
          const p=el.getPointAtLength(el.getTotalLength()*(index+.5)/64).matrixTransform(el.getScreenCTM());
          if(p.x<stage.left||p.x>=stage.right||p.y<stage.top||p.y>=stage.bottom)continue;
          const hit=root.elementsFromPoint(p.x,p.y)[0];
          if(hit===el||hit?.closest('[data-hp="decor"]')?.getAttribute('data-id')===el.getAttribute('data-id'))return {x:p.x,y:p.y};
        }
        throw Error('No exposed furniture hit target for '+el.getAttribute('data-id'));
      });
      await page.mouse.click(point.x,point.y);
    }else await target.click();
    if(index)await page.keyboard.up('Control');
  }
  await page.waitForFunction(()=>window.__goldenCard.renderRoot.querySelectorAll('.hp-prop-group-contour').length===2);
  if(scenario?.decorGroupStyle){
    const picker=root.locator('[data-hp="properties-panel"] [data-property="stroke"] hp-color-opacity');
    await picker.locator('.trigger').click();
    await picker.locator('[data-field="colour-hex"]').fill('#CA24EF');
    await picker.locator('.palette-close').click();
    await root.locator('[data-hp="properties-panel"] [data-action="properties-save"]').click();
    // waitForFunction must not be handed an async predicate: a Promise is
    // truthy before the server reply. Poll explicitly and wait for both the
    // saved document and the final rendered state before taking the frame.
    await page.evaluate(async expected=>{
      const deadline=performance.now()+5000;
      const readback=async()=>{
        const c=window.__goldenCard,config=(await c.hass.callWS({type:'houseplan/config/get'})).config;
        const decor=config.spaces.find(s=>s.id===c._space)?.decor?.map(({id,color,opacity})=>({id,color,opacity}));
        const paths=[...c.renderRoot.querySelectorAll('.decorlayer path.dshape[data-kind="furniture"][stroke]')]
          .map(p=>({id:p.getAttribute('data-id'),color:p.getAttribute('stroke'),opacity:Number(p.getAttribute('stroke-opacity'))}));
        return {decor,paths,selected:c.renderRoot.querySelectorAll('.hp-prop-group-contour').length,
          writesPending:!!c._writesPending,draft:!!c._editorRuntime.properties.fields.draft};
      };
      const matches=rows=>rows?.length===expected.length&&expected.every(item=>rows.some(row=>
        row.id===item.id&&row.color===item.color&&row.opacity===item.opacity));
      let state;
      for(;;){
        let timer;
        try {
          state=await Promise.race([readback(),new Promise((_,reject)=>{
            timer=setTimeout(()=>reject(Error('decor group style readback: config/get did not settle')),
              Math.max(0,deadline-performance.now()));
          })]);
        } finally { clearTimeout(timer); }
        if(matches(state.decor)&&matches(state.paths)&&state.selected===expected.length
           &&!state.writesPending&&!state.draft)return;
        if(performance.now()>=deadline)throw Error('decor group style readback: '+JSON.stringify({expected,actual:state}));
        await new Promise(resolve=>setTimeout(resolve,30));
      }
    },[{id:'group-a',color:'#ca24ef',opacity:.3},{id:'group-b',color:'#ca24ef',opacity:.8}]);
  }
  await page.mouse.move(4,4);
  return {selected:await root.locator('.hp-prop-group-contour').count()};
}
