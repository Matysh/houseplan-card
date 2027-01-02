globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__="ffce7ca272cb62926d63cf18fb461aaffcc941e5814378d69c001b6539647bfe";globalThis.__HOUSEPLAN_ENTRY_URL__??=import.meta.url;await (async function waitForHaBootstrap(timeoutMs = 30000) {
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
})();try{await import("./houseplan-assets/canvas-constants-C997uSs3.js");await import("./houseplan-assets/logic-Mg4Lvd4e.js");await import("./houseplan-assets/open-spans-ZSxhGB3K.js");await import("./houseplan-assets/render-exact-BONIAr8u.js");await import("./houseplan-assets/device-contact-geometry-BLzsKiYO.js");await import("./houseplan-assets/lit-element-Clgpyywq.js");await import("./houseplan-assets/ref-om8ngb90.js");await import("./houseplan-assets/summary-shared-CZYQK0NK.js");await import("./houseplan-assets/houseplan-ha-card-entry-C7WWGrMQ.js")}catch(e){if(!customElements.get("houseplan-card")){const l=String(navigator.language||"en").toLowerCase();const m={"en":"House Plan was updated — please reload the page (Ctrl+F5).","ru":"House Plan обновился — перезагрузите страницу (Ctrl+F5).","de":"House Plan wurde aktualisiert — bitte laden Sie die Seite neu (Strg+F5).","fr":"House Plan a été mis à jour — veuillez recharger la page (Ctrl+F5).","nl":"House Plan is bijgewerkt — laad de pagina opnieuw (Ctrl+F5).","es":"House Plan se ha actualizado: recarga la página (Ctrl+F5).","tr":"House Plan güncellendi — lütfen sayfayı yenileyin (Ctrl+F5)."};const x=m[l.split(/[-_]/)[0]]||m.en;customElements.define("houseplan-card",class extends HTMLElement{setConfig(){}getCardSize(){return 1}connectedCallback(){this.style.cssText="display:block;box-sizing:border-box;padding:16px;border:1px solid var(--divider-color,#e0e0e0);border-radius:var(--ha-card-border-radius,12px);background:var(--card-background-color,#fff);color:var(--primary-text-color,#212121);font:14px/1.4 var(--paper-font-body1_-_font-family,sans-serif)";this.textContent=x}})}console.error("[houseplan] stale houseplan-card.js: the implementation chunk is unavailable",e)}
