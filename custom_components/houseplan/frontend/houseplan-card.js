globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__="8404eb7c3d1128f0a5247cde4e74dcc04b3d40ee42d7f663ae90bc400c1111b2";globalThis.__HOUSEPLAN_ENTRY_URL__??=import.meta.url;await (async function waitForHaBootstrap(timeoutMs = 30000) {
  if (!globalThis.document?.querySelector('home-assistant')) return;
  const registry = globalThis.customElements;
  if (registry?.get('home-assistant')) return;
  if (typeof registry?.whenDefined !== 'function') {
    throw new Error('House Plan: Home Assistant custom element registry is unavailable');
  }
  let timer;
  try {
    await Promise.race([
      registry.whenDefined('home-assistant'),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(
          `House Plan: Home Assistant bootstrap did not complete within ${timeoutMs} ms`,
        )), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  // Native whenDefined can return the shim's proxy, not its actual constructor.
  // The current global registry must nevertheless own the public HA root now.
  if (!globalThis.customElements?.get('home-assistant')) {
    throw new Error('House Plan: Home Assistant bootstrap has no current root definition');
  }
})();try{await import("./houseplan-assets/logic-D5mf2BPP.js");await import("./houseplan-assets/index-DBhPFAv5.js");await import("./houseplan-assets/lit-element-B6U-A9UI.js");await import("./houseplan-assets/ref-C0UlGXFx.js");await import("./houseplan-assets/device-contact-geometry-DmapfAee.js");await import("./houseplan-assets/open-spans-BMYkXXTr.js");await import("./houseplan-assets/render-exact-BMPvLFDb.js");await import("./houseplan-assets/houseplan-ha-card-entry-CYmxbXbr.js")}catch(e){if(!customElements.get("houseplan-card")){const l=String(navigator.language||"en").toLowerCase();const m={"en":"House Plan was updated — please reload the page (Ctrl+F5).","ru":"House Plan обновился — перезагрузите страницу (Ctrl+F5).","de":"House Plan wurde aktualisiert — bitte laden Sie die Seite neu (Strg+F5).","fr":"House Plan a été mis à jour — veuillez recharger la page (Ctrl+F5).","nl":"House Plan is bijgewerkt — laad de pagina opnieuw (Ctrl+F5).","es":"House Plan se ha actualizado: recarga la página (Ctrl+F5).","tr":"House Plan güncellendi — lütfen sayfayı yenileyin (Ctrl+F5)."};const x=m[l.split(/[-_]/)[0]]||m.en;customElements.define("houseplan-card",class extends HTMLElement{setConfig(){}getCardSize(){return 1}connectedCallback(){this.style.cssText="display:block;box-sizing:border-box;padding:16px;border:1px solid var(--divider-color,#e0e0e0);border-radius:var(--ha-card-border-radius,12px);background:var(--card-background-color,#fff);color:var(--primary-text-color,#212121);font:14px/1.4 var(--paper-font-body1_-_font-family,sans-serif)";this.textContent=x}})}console.error("[houseplan] stale houseplan-card.js: the implementation chunk is unavailable",e)}
