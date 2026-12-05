globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__="c931d1a8d50df7562372c0030a832186a4601e13c852d18752b5ae1badf8ec04";import{A as e,b as a}from"./lit-element-CkMHvSuW.js";function l({name:l,value:t,options:s,onChange:d,ariaLabel:i,disabled:n=!1}){return a`<hp-settings-select><select data-hp="field" data-field=${l} class="hpf-select" id=${l} name=${l} .value=${t} aria-label=${i??e}
    ?disabled=${n} @change=${e=>d(e.target.value)}>
    ${s.map(e=>a`<option value=${e.value} ?selected=${e.value===t} ?disabled=${e.disabled}>${e.label}</option>`)}
  </select></hp-settings-select>`}export{l as s};
