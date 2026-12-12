globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__="808de9324aadbe3e290dd03bb89e81041489cdb982074ccc3c851b2e58ad14af";import{w as e,b as t}from"./lit-element-p4jfBB1x.js";function o(o){const r=o.view_box,a=240*(o.cell_cm||1),l=.026*Math.max(r[2],r[3]),n=new Map(o.wall_segments?.map(e=>[e.id,e.cm])),i="var(--card-background-color, white)";return t`<svg role="img" aria-label=${o.title} data-hp="agent-floor-preview"
    viewBox=${r.join(" ")} style="display:block;width:100%;max-height:45vh;color:var(--primary-text-color);background:${i}">
    <title>${o.title}</title>
    ${o.rooms?.map(({poly:t})=>e`<polygon points=${t.map(e=>e.join(",")).join(" ")}
      fill="currentColor" fill-opacity=".08"/>`)}
    <g stroke="currentColor">${o.wall_segments?.map(({a:t,b:o,cm:r})=>e`<line x1=${t[0]} y1=${t[1]} x2=${o[0]} y2=${o[1]} stroke-width=${Math.max(.5,r)/a} />`)}</g>
    ${o.openings?.map(({x:t,y:o,angle:r,length:l,type:s,host:c})=>{const $="passage"===s?"1 3":"window"===s?"3 2":"none";return e`<g transform=${`translate(${t} ${o}) rotate(${r})`}>
        <line x1=${-l/2} x2=${l/2} stroke=${i} stroke-width=${(c&&n.get(c.id)||15)/a+.012} />
        <line x1=${-l/2} x2=${l/2} stroke="var(--primary-color, steelblue)"
          stroke-dasharray=${$} stroke-width="2" vector-effect="non-scaling-stroke" />
      </g>`})}
    ${o.rooms?.map(({name:t,poly:o})=>{const r=o.reduce((e,t)=>e+t[0],0)/o.length,a=o.reduce((e,t)=>e+t[1],0)/o.length;return e`<text x=${r} y=${a} text-anchor="middle" fill="currentColor" font-size=${l}>${t}</text>`})}
  </svg>`}export{o as renderDraftGeometry};
