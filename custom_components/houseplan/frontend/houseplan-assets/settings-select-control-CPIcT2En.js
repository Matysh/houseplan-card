globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__="69378a81e4c3d74ddf26e0ec98b0b842abd5fc8200216f8f763a56ecaf2a88cd";import{A as e,b as a}from"./lit-element-qiWp9e3H.js";function l({name:l,value:t,options:s,onChange:d,ariaLabel:i,disabled:c=!1}){return a`<hp-settings-select><select data-hp="field" data-field=${l} class="hpf-select" id=${l} name=${l} .value=${t} aria-label=${i??e}
    ?disabled=${c} @change=${e=>d(e.target.value)}>
    ${s.map(e=>a`<option value=${e.value} ?selected=${e.value===t} ?disabled=${e.disabled}>${e.label}</option>`)}
  </select></hp-settings-select>`}export{l as s};
