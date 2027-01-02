globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__="ffce7ca272cb62926d63cf18fb461aaffcc941e5814378d69c001b6539647bfe";import{A as e,b as a}from"./lit-element-Clgpyywq.js";function l({name:l,value:t,options:s,onChange:i,ariaLabel:c,disabled:d=!1}){return a`<hp-settings-select><select data-hp="field" data-field=${l} class="hpf-select" id=${l} name=${l} .value=${t} aria-label=${c??e}
    ?disabled=${d} @change=${e=>i(e.target.value)}>
    ${s.map(e=>a`<option value=${e.value} ?selected=${e.value===t} ?disabled=${e.disabled}>${e.label}</option>`)}
  </select></hp-settings-select>`}export{l as s};
