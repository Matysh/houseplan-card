globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__="808de9324aadbe3e290dd03bb89e81041489cdb982074ccc3c851b2e58ad14af";import{A as e,b as a}from"./lit-element-p4jfBB1x.js";function l({name:l,value:t,options:s,onChange:d,ariaLabel:i,disabled:b=!1}){return a`<hp-settings-select><select data-hp="field" data-field=${l} class="hpf-select" id=${l} name=${l} .value=${t} aria-label=${i??e}
    ?disabled=${b} @change=${e=>d(e.target.value)}>
    ${s.map(e=>a`<option value=${e.value} ?selected=${e.value===t} ?disabled=${e.disabled}>${e.label}</option>`)}
  </select></hp-settings-select>`}export{l as s};
