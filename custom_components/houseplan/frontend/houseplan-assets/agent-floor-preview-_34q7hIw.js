globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__="8404eb7c3d1128f0a5247cde4e74dcc04b3d40ee42d7f663ae90bc400c1111b2";import{p as e}from"./logic-D5mf2BPP.js";import{w as t,b as o}from"./lit-element-B6U-A9UI.js";import"./index-DBhPFAv5.js";function r(r){const a=r.view_box,l=.026*Math.max(a[2],a[3]),i=new Map(r.wall_segments?.map(e=>[e.id,e.cm])),n="var(--card-background-color, white)";return o`<svg role="img" aria-label=${r.title} data-hp="agent-floor-preview"
    viewBox=${a.join(" ")} style="display:block;width:100%;max-height:45vh;color:var(--primary-text-color);background:${n}">
    <title>${r.title}</title>
    ${r.rooms?.map(({poly:e})=>t`<polygon points=${e.map(e=>e.join(",")).join(" ")}
      fill="currentColor" fill-opacity=".08"/>`)}
    <g stroke="currentColor">${r.wall_segments?.map(({a:o,b:r,cm:a})=>t`<line x1=${o[0]} y1=${o[1]} x2=${r[0]} y2=${r[1]} stroke-width=${e(Math.max(.5,a))} />`)}</g>
    ${r.openings?.map(({x:o,y:r,angle:a,length:l,type:s,host:c})=>{const $="passage"===s?"1 3":"window"===s?"3 2":"none";return t`<g transform=${`translate(${o} ${r}) rotate(${a})`}>
        <line x1=${-l/2} x2=${l/2} stroke=${n} stroke-width=${e(c&&i.get(c.id)||15)+.012} />
        <line x1=${-l/2} x2=${l/2} stroke="var(--primary-color, steelblue)"
          stroke-dasharray=${$} stroke-width="2" vector-effect="non-scaling-stroke" />
      </g>`})}
    ${r.rooms?.map(({name:e,poly:o})=>{const r=o.reduce((e,t)=>e+t[0],0)/o.length,a=o.reduce((e,t)=>e+t[1],0)/o.length;return t`<text x=${r} y=${a} text-anchor="middle" fill="currentColor" font-size=${l}>${e}</text>`})}
  </svg>`}export{r as renderDraftGeometry};
