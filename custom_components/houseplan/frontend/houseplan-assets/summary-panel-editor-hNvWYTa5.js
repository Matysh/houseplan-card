globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__="ffce7ca272cb62926d63cf18fb461aaffcc941e5814378d69c001b6539647bfe";import{b as e,A as a}from"./lit-element-Clgpyywq.js";import"./hp-settings-select-BtXhiAZI.js";import{hc as t,ha as s,hb as l,hF as i,hG as r}from"./houseplan-ha-card-entry-C7WWGrMQ.js";import{b as o,s as c,k as n,j as u}from"./summary-shared-CZYQK0NK.js";import{l as m}from"./device-contact-geometry-BLzsKiYO.js";import"./logic-Mg4Lvd4e.js";import"./canvas-constants-C997uSs3.js";import"./ref-om8ngb90.js";import"./floating-surface-controller-CettzmJo.js";import"./floating-surface-e-EcUMon.js";import"./open-spans-ZSxhGB3K.js";import"./render-exact-BONIAr8u.js";const d=d=>{const{host:p,dialog:b,problems:y,t:$}=d,h=o(p.hass?.states),g=b.draft.weather,v=e=>u(m(p.hass,p._config?.language),e),f=y.find(e=>"error"===e.kind),k=b.localShow!==b.baseLocalShow||!b.localOnly&&!t(s(b.draft),b.base),_=k&&!b.busy&&!f,w=e=>y.find(a=>a.path===e),S=e=>e?$(`summary.problem.${e.code}`):"",x=()=>d.close(),j=e`<label class="summary-switch hpf-toggle hpf-noicon" for="summary-local-show">
    <span class="hpf-toggle-title">${$("summary.show_local")}</span><span class="hpf-toggle-caption" id="summary-local-show-hint">${$("summary.show_local_hint")}</span>
    <input id="summary-local-show" data-summary-local-show type="checkbox"
      .checked=${b.localShow}
      ?disabled=${b.busy} aria-label=${$("summary.show_local")}
      aria-describedby="summary-local-show-hint"
      @change=${e=>d.setDialog({...b,localShow:e.target.checked})} /></label>`;return e`<hp-dialog .hass=${p.hass} data-kind="summary" class="ui-dialog" form-shell settings-layout compact style="--hp-dialog-wide-width:920px"
      .title=${$("summary.settings")} wide flex-content
      dismiss-on-scrim aria-busy=${String(b.busy)}
      @hp-close=${x}>
    <div class="body summary-editor hpf-form" @click=${()=>d.closeSource()}>
      ${b.localOnly?e`<p class="summary-local-hint hpf-hint">${$(b.localOnlyHint)}</p>`:a}
      <section class="summary-general hpf-card hpf-card-padded" aria-labelledby="summary-general-title">
        <h3 class="hpf-heading" id="summary-general-title">${$("summary.general_settings")}</h3>
        <div class="summary-general-grid">
        ${b.localOnly?a:e`<div class="summary-field hpf-field">
        <label class="hpf-label" for="summary-panel-title">${$("summary.panel_title")}</label>
        <input class="hpf-input" id="summary-panel-title" type="text" .value=${b.draft.title}
          ?disabled=${b.busy}
          data-summary-error=${String(b.attempted&&"title"===f?.path)}
          aria-invalid=${"error"===w("title")?.kind?"true":"false"}
          @input=${e=>d.mutate(a=>{a.title=e.target.value})} />
        ${w("title")?e`<div class="summary-problem hpf-error error">${S(w("title"))}</div>`:a}
        </div>`}
        ${j}
        ${b.localOnly?a:e`<label class="summary-switch hpf-toggle hpf-noicon" for="summary-mobile-show">
          <span class="hpf-toggle-title">${$("summary.show_mobile")}</span><span class="hpf-toggle-caption" id="summary-mobile-show-hint">${$("summary.show_mobile_hint")}</span>
          <input id="summary-mobile-show" data-summary-mobile-show type="checkbox"
          .checked=${b.draft.show_on_mobile} ?disabled=${!b.localShow||b.busy}
          aria-label=${$("summary.show_mobile")} aria-describedby="summary-mobile-show-hint"
          @change=${e=>d.mutate(a=>{a.show_on_mobile=e.target.checked})} /></label>`}
        </div>
        ${b.localOnly?a:e`<div class="summary-weather-settings hpf-divider-before">
          <div class="summary-weather-setting-row">
            <label class="hpf-check"><input type="checkbox" data-hp="field" data-field="summary-weather-enabled"
              aria-label=${v("show")} .checked=${!0===g?.enabled} ?disabled=${b.busy}
              @change=${e=>d.mutate(a=>{const t=e.target.checked;a.weather={...a.weather,enabled:t,...!a.weather?.entity_id&&t&&1===h.length?{entity_id:h[0].id}:{}}})}><span>${v("show")}</span></label>
            ${h.length>1||g?.entity_id&&!h.some(e=>e.id===g.entity_id)?e`<hp-settings-select><select class="hpf-select" data-hp="field" data-field="summary-weather-entity"
                  aria-label=${v("source")} aria-describedby=${h.length?"summary-weather-lighting-hint":a}
                  .value=${g?.entity_id||""} ?disabled=${b.busy}
                  @change=${e=>d.mutate(a=>{const t=e.target.value;a.weather={enabled:!0===a.weather?.enabled,...t?{entity_id:t}:{}}})}>
                  <option value="" ?selected=${!g?.entity_id}>${v("choose")}</option>
                  ${g?.entity_id&&!h.some(e=>e.id===g.entity_id)?e`<option value=${g.entity_id} selected>${v("removed")} · ${g.entity_id}</option>`:a}
                  ${h.map(a=>e`<option value=${a.id} ?selected=${a.id===g?.entity_id}>${a.name} · ${a.id}</option>`)}
                </select></hp-settings-select>`:a}
          </div>
          ${h.length?e`<p id="summary-weather-lighting-hint" class="hpf-hint">${v("lighting_hint")}</p>`:a}
          ${g?.enabled&&!h.length?e`<p class="hpf-hint">${v("no_source")}</p>`:a}
          ${w("weather.entity_id")?e`<p class="hpf-hint">${S(w("weather.entity_id"))}</p>`:a}
        </div>`}
        ${d.storageUnavailable?e`<div class="summary-problem hpf-note-warning warning">${$("summary.storage_unavailable")}</div>`:a}
      </section>
      ${b.localOnly?a:e`
        <section class="summary-blocks-card hpf-card hpf-card-padded" aria-labelledby="summary-blocks-title">
        <header class="summary-blocks-heading">
          <div><h3 class="hpf-heading" id="summary-blocks-title">${$("summary.blocks")}</h3>
            <p>${$("summary.blocks_hint")}</p></div>
          <span class="summary-block-count hpf-chip">${$("summary.block_count").replace("{count}",String(b.draft.blocks.length)).replace("{limit}","10")}</span>
        </header>
        <div class="summary-editor-blocks">
          ${b.draft.blocks.map((t,s)=>{const r=`blocks.${s}`,o=w(`${r}.scope`);return e`<article class="summary-editor-block hpf-reading-block"
                @dragover=${e=>e.preventDefault()}
                @drop=${e=>d.drop(e,`block:${s}`)}>
              <div class="summary-block-head hpf-chrome-group">
                <span class="summary-drag" draggable=${String(!b.busy)} title=${$("summary.drag")}
                  @dragstart=${e=>d.dragStart(e,`block:${s}`)}>${c("grip")}</span>
                <div class="summary-order">
                <button class="btn hpf-action-icon summary-icon-button" type="button" title=${$("summary.up")}
                  aria-label=${$("summary.up")} ?disabled=${0===s||b.busy}
                  @click=${()=>d.mutate(e=>{e.blocks=l(e.blocks,s,s-1)})}>${c("up")}</button>
                <button class="btn hpf-action-icon summary-icon-button" type="button" title=${$("summary.down")}
                  aria-label=${$("summary.down")}
                  ?disabled=${s===b.draft.blocks.length-1||b.busy}
                  @click=${()=>d.mutate(e=>{e.blocks=l(e.blocks,s,s+1)})}>${c("down")}</button>
                </div>
                <input class="hpf-input summary-block-title" type="text" .value=${t.title}
                  placeholder=${$("summary.block_title")} aria-label=${$("summary.block_title")}
                  ?disabled=${b.busy}
                  data-summary-error=${String(b.attempted&&f?.path===`${r}.title`)}
                  aria-invalid=${"error"===w(`${r}.title`)?.kind?"true":"false"}
                  @input=${e=>d.mutate(a=>{a.blocks[s].title=e.target.value})} />
                <button class="btn hpf-action-icon summary-icon-button summary-visibility hpf-action-toggle" type="button"
                  ?disabled=${b.busy} aria-pressed=${String(t.visible)}
                  title=${$(t.visible?"summary.hide_block":"summary.show_block")}
                  aria-label=${$(t.visible?"summary.hide_block":"summary.show_block")}
                  @click=${()=>d.mutate(e=>{e.blocks[s].visible=!e.blocks[s].visible})}>${c(t.visible?"eye":"eyeOff")}</button>
              ${w(`${r}.title`)?e`<div class="summary-problem hpf-error error summary-block-title-error">${S(w(`${r}.title`))}</div>`:a}
              <div class="summary-scope">
                <hp-settings-select><select class="hpf-select" .value=${t.scope.type} ?disabled=${b.busy}
                  aria-label=${$("summary.scope")}
                  @change=${e=>d.mutate(a=>{a.blocks[s].scope="space"===e.target.value?{type:"space",space_id:p._space}:{type:"all"}})}>
                  <option value="all" ?selected=${"all"===t.scope.type}>${$("summary.scope_all")}</option>
                  <option value="space" ?selected=${"space"===t.scope.type}>${$("summary.scope_space")}</option>
                </select></hp-settings-select>
                ${"space"===t.scope.type?e`<hp-settings-select><select class="hpf-select" .value=${t.scope.space_id}
                  ?disabled=${b.busy} aria-label=${$("summary.scope_space")}
                  data-summary-error=${String(b.attempted&&f?.path===`${r}.scope`)}
                  aria-invalid=${"error"===o?.kind?"true":"false"}
                  @change=${e=>d.mutate(a=>{const t=a.blocks[s].scope;"space"===t.type&&(t.space_id=e.target.value)})}>
                ${p._model.some(e=>e.id===t.scope.space_id)?a:e`<option value=${t.scope.space_id} selected>${t.scope.space_id}</option>`}
                ${p._model.map(a=>e`<option value=${a.id}
                    ?selected=${a.id===t.scope.space_id}>${a.title}</option>`)}
                </select></hp-settings-select>`:a}
              </div>
              ${o?e`<div class="summary-problem summary-scope-problem ${"error"===o.kind?"hpf-error":"hpf-note-warning"} ${o.kind}">${S(o)}</div>`:a}
              </div>
              <div class="summary-block-body">
              <div class="summary-editor-values">
                ${t.values.map((i,o)=>{const u=`${r}.values.${o}`,m=w(`${u}.source`),p=d.sourceToken(i.source),y=b.activeSource?.blockId===t.id&&b.activeSource.valueId===i.id,h="system"===i.source.type?$(`summary.system.${i.source.key}`):i.source.entity_id?d.entityIndex.labels.get(i.source.entity_id)||i.source.entity_id:$("summary.select_source"),g="system"===i.source.type?$("summary.system_source"):i.source.entity_id,v=y?n(d.entityIndex,b.entityFilter):null,k="entity"===i.source.type&&!!i.source.entity_id&&!d.entityIndex.labels.has(i.source.entity_id),_=`${t.id}\n${i.id}`;return e`<div class="summary-editor-value hpf-reading-block"
                      @dragover=${e=>{e.preventDefault(),e.stopPropagation()}}
                      @drop=${e=>d.drop(e,`value:${s}:${o}`)}>
                      <span class="summary-drag" draggable=${String(!b.busy)} title=${$("summary.drag")}
                        @dragstart=${e=>d.dragStart(e,`value:${s}:${o}`)}>${c("grip")}</span>
                      <div class="summary-order">
                      <button class="btn hpf-action-icon summary-icon-button" type="button" title=${$("summary.up")}
                        aria-label=${$("summary.up")} ?disabled=${0===o||b.busy}
                        @click=${()=>d.mutate(e=>{e.blocks[s].values=l(e.blocks[s].values,o,o-1)})}>${c("up")}</button>
                      <button class="btn hpf-action-icon summary-icon-button" type="button" title=${$("summary.down")}
                        aria-label=${$("summary.down")}
                        ?disabled=${o===t.values.length-1||b.busy}
                        @click=${()=>d.mutate(e=>{e.blocks[s].values=l(e.blocks[s].values,o,o+1)})}>${c("down")}</button>
                      </div>
                      <div class="summary-value-label">
                        <input class="hpf-input" type="text" .value=${i.label} ?disabled=${b.busy}
                          placeholder=${$("summary.value_name")} aria-label=${$("summary.value_name")}
                          data-summary-error=${String(b.attempted&&f?.path===`${u}.label`)}
                          aria-invalid=${"error"===w(`${u}.label`)?.kind?"true":"false"}
                          @input=${e=>d.mutate(a=>{a.blocks[s].values[o].label=e.target.value})} />
                        ${w(`${u}.label`)?e`<div class="summary-problem hpf-error error">${S(w(`${u}.label`))}</div>`:a}
                      </div>
                    <div class="summary-source-field">
                    <button class="btn hpf-action-picker summary-source" type="button"
                      ?disabled=${b.busy}
                      data-summary-source-owner=${_}
                      data-summary-error=${String(b.attempted&&f?.path===`${u}.source`)}
                      aria-invalid=${"error"===m?.kind?"true":"false"}
                      aria-haspopup="listbox" aria-expanded=${y?"true":"false"}
                      @click=${e=>{e.stopPropagation(),y?d.closeSource():d.openSource(t.id,i.id)}}>
                      <span class="summary-source-caption hpf-action-caption"><strong>${h}</strong>
                        ${g?e`<small>${g}</small>`:a}</span>
                      ${c("chevron")}
                    </button>
                    ${y&&v?e`<div class="summary-source-picker hpf-panel"
                        @click=${e=>e.stopPropagation()}
                        @keydown=${e=>{"Escape"===e.key&&(e.preventDefault(),e.stopPropagation(),d.closeSource(!0))}}>
                      <label class="hpf-label">${$("summary.search_entities")}</label>
                      <input class="hpf-input" type="search" data-summary-picker-search
                        ?disabled=${b.busy}
                        aria-label=${$("summary.search_entities")} .value=${b.entityFilter}
                        @input=${e=>d.setDialog({...b,entityFilter:e.target.value})} />
                      <div class="summary-source-results" role="listbox"
                          aria-label=${$("summary.select_source")}>
                        <div class="summary-source-group hpf-labelrow">${$("summary.system_group")}</div>
                        ${["device_count","total_area","datetime"].map(a=>e`
                          <button class="btn hpf-action-option" type="button" role="option"
                            ?disabled=${b.busy}
                            aria-selected=${p===`system:${a}`?"true":"false"}
                            @click=${()=>d.setSource(t.id,i.id,`system:${a}`)}>
                            ${$(`summary.system.${a}`)}
                          </button>`)}
                        ${k?e`<div class="summary-source-group hpf-labelrow">${$("summary.current_source")}</div>
                          <button type="button" role="option" class="btn hpf-action-option hpf-action-warning broken" aria-selected="true"
                            ?disabled=${b.busy}
                            @click=${()=>d.setSource(t.id,i.id,p)}>
                            ${h}
                          </button>`:a}
                        <div class="summary-source-group hpf-labelrow">${$("summary.entities_group")}</div>
                        ${v.entries.map(a=>e`<button class="btn hpf-action-option" type="button" role="option"
                            ?disabled=${b.busy}
                            aria-selected=${p===`entity:${a.id}`?"true":"false"}
                            @click=${()=>d.setSource(t.id,i.id,`entity:${a.id}`)}>
                          <span>${a.label}</span><small>${a.id}</small>
                        </button>`)}
                        ${v.total?a:e`<div class="summary-empty hpf-hint">${$("summary.no_search_results")}</div>`}
                        ${v.truncated?e`<div class="summary-refine hpf-hint">${$("summary.refine_search")}</div>`:a}
                      </div>
                    </div>`:a}
                    ${m?e`<div class="summary-problem ${"error"===m.kind?"hpf-error":"hpf-note-warning"} ${m.kind}">${S(m)}</div>`:a}
                    </div>
                    <button class="btn danger hpf-action-icon summary-icon-button summary-value-remove" type="button"
                      title=${$("btn.delete")} aria-label=${$("btn.delete")} ?disabled=${b.busy}
                      @click=${()=>d.mutate(e=>{e.blocks[s].values.splice(o,1)})}>${c("close")}</button>
                  </div>`})}
                <button class="btn hpf-action-fill summary-add summary-add-value" type="button"
                  ?disabled=${t.values.length>=20||b.busy}
                  title=${t.values.length>=20?$("summary.limit_values"):""}
                  @click=${()=>d.mutate(e=>{e.blocks[s].values.push(i())})}>
                  ${c("plus")}${$("summary.add_value")}
                </button>
              </div>
              <footer class="summary-block-footer hpf-divider-before">
                <button class="btn danger summary-delete-block" type="button" ?disabled=${b.busy}
                  @click=${()=>d.deleteBlock(s)}>${$("summary.delete_block")}</button>
              </footer>
              </div>
            </article>`})}
        </div>
        <button class="btn summary-add summary-add-block" type="button"
          ?disabled=${b.draft.blocks.length>=10||b.busy}
          title=${b.draft.blocks.length>=10?$("summary.limit_blocks"):""}
          @click=${()=>d.mutate(e=>{e.blocks.push(r($))})}>
          ${c("plus")}${$("summary.add_block")}
        </button>
        </section>
        ${b.error?e`<div class="summary-problem hpf-error error" role="alert">${b.error}</div>`:a}
        ${b.conflict?e`<button class="btn ghost summary-reload" type="button"
          ?disabled=${b.busy} @click=${()=>d.reload()}>
          <ha-icon icon="mdi:reload"></ha-icon>${$("summary.reload_current")}
        </button>`:a}
      `}
    </div>
    <div class="row summary-editor-footer" slot="footer">
      <button class="btn ghost" data-hp="dialog-cancel"
        ?disabled=${b.busy} @click=${x}>${$("btn.cancel")}</button>
      <button class="btn on" data-hp="dialog-confirm"
        ?disabled=${b.localOnly?!k||b.busy:!_}
        @click=${()=>d.save()}>${$("btn.save")}</button>
    </div>
  </hp-dialog>`};export{d as renderSummaryPanelEditor};
