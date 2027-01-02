globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__="ffce7ca272cb62926d63cf18fb461aaffcc941e5814378d69c001b6539647bfe";import{p as t}from"./logic-Mg4Lvd4e.js";import{w as e,b as o}from"./lit-element-Clgpyywq.js";import"./canvas-constants-C997uSs3.js";function r(r){const a=r.view_box,l=.026*Math.max(a[2],a[3]),n=new Map(r.wall_segments?.map(t=>[t.id,t.cm])),i="var(--card-background-color, white)";return o`<svg role="img" aria-label=${r.title} data-hp="agent-floor-preview"
    viewBox=${a.join(" ")} style="display:block;width:100%;max-height:45vh;color:var(--primary-text-color);background:${i}">
    <title>${r.title}</title>
    ${r.rooms?.map(({poly:t})=>e`<polygon points=${t.map(t=>t.join(",")).join(" ")}
      fill="currentColor" fill-opacity=".08"/>`)}
    <g stroke="currentColor">${r.wall_segments?.map(({a:o,b:r,cm:a})=>e`<line x1=${o[0]} y1=${o[1]} x2=${r[0]} y2=${r[1]} stroke-width=${t(Math.max(.5,a))} />`)}</g>
    ${r.openings?.map(({x:o,y:r,angle:a,length:l,type:s,host:c})=>{const $="passage"===s?"1 3":"window"===s?"3 2":"none";return e`<g transform=${`translate(${o} ${r}) rotate(${a})`}>
        <line x1=${-l/2} x2=${l/2} stroke=${i} stroke-width=${t(c&&n.get(c.id)||15)+.012} />
        <line x1=${-l/2} x2=${l/2} stroke="var(--primary-color, steelblue)"
          stroke-dasharray=${$} stroke-width="2" vector-effect="non-scaling-stroke" />
      </g>`})}
    ${r.rooms?.map(({name:t,poly:o})=>{const r=o.reduce((t,e)=>t+e[0],0)/o.length,a=o.reduce((t,e)=>t+e[1],0)/o.length;return e`<text x=${r} y=${a} text-anchor="middle" fill="currentColor" font-size=${l}>${t}</text>`})}
  </svg>`}export{r as renderDraftGeometry};
