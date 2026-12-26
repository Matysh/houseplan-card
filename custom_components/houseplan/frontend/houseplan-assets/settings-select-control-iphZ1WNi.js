globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__="8404eb7c3d1128f0a5247cde4e74dcc04b3d40ee42d7f663ae90bc400c1111b2";import{A as e,b as a}from"./lit-element-B6U-A9UI.js";function l({name:l,value:t,options:s,onChange:d,ariaLabel:i,disabled:c=!1}){return a`<hp-settings-select><select data-hp="field" data-field=${l} class="hpf-select" id=${l} name=${l} .value=${t} aria-label=${i??e}
    ?disabled=${c} @change=${e=>d(e.target.value)}>
    ${s.map(e=>a`<option value=${e.value} ?selected=${e.value===t} ?disabled=${e.disabled}>${e.label}</option>`)}
  </select></hp-settings-select>`}export{l as s};
