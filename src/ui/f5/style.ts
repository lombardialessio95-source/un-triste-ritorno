/* Palette and core layout ported from F5-PRE-A-C ui.css at 419dcc2f. */
export const styles = `
.utr-f5{color-scheme:dark;--bg:#000;--panel:#10191d;--inset:#0b1115;--text:#f3efe4;--muted:#b5c7c9;--cold:#94dfd2;--hot:#ffc369;--danger:#ffadad;--edge:#465762;--gold:#ffda8b;font-family:system-ui,sans-serif;font-size:16px;background:var(--bg);color:var(--text);line-height:1.55;width:100%;max-width:92rem;min-width:0;padding:clamp(.65rem,2vw,1.5rem);margin-inline:auto}
.utr-f5 p{margin:.45rem 0 .85rem}
.utr-f5 h2,.utr-f5 h3{line-height:1.2;margin:.1rem 0 .45rem}
.utr-f5 h2{font-size:1.25rem}
.utr-f5 .f5-panel{background:var(--panel);border:1px solid var(--edge);border-radius:11px;padding:clamp(.7rem,2vw,1.15rem);min-width:0;overflow-wrap:anywhere}
.utr-f5 .f5-panel+.f5-panel,.utr-f5 .f5-grid+.f5-panel,.utr-f5 .f5-panel+.f5-grid{margin-top:.7rem}
.utr-f5 .f5-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:.7rem}
.utr-f5 .f5-grid .f5-panel{margin:0}
.utr-f5 .f5-row{display:flex;gap:.48rem;flex-wrap:wrap;align-items:center;margin:.45rem 0}
.utr-f5 .f5-badge{display:inline-flex;align-items:center;gap:.3rem;color:var(--cold);background:#13262c;border:1px solid var(--edge);padding:.2rem .52rem;border-radius:999px;font-size:.81rem}
.utr-f5 .f5-warning{color:var(--hot)}
.utr-f5 .f5-data{font-size:1.25rem;font-weight:700}
.utr-f5 .f5-sector{display:grid;grid-template-columns:repeat(9,minmax(44px,1fr));gap:.25rem;padding:3px;min-width:428px}
.utr-f5 .f5-sector button{font-size:.82rem;min-width:44px;padding:0 .2rem;line-height:1.1;flex-direction:column}
.utr-f5 .f5-scroll{overflow:auto;max-width:100%;padding:3px;scrollbar-color:#748f9a #111;scrollbar-width:auto}
.utr-f5 .f5-sector button[data-kind=visited]{color:#a7b3b8}
.utr-f5 .f5-sector button[data-kind=current]{border-color:var(--hot)}
.utr-f5 .f5-sector button[data-kind=excluded]{color:var(--danger)}
.utr-f5 .f5-crew{display:flex;gap:.75rem;align-items:center}
.utr-f5 .f5-portrait{width:4rem;height:4.7rem;border:1px solid var(--edge);border-radius:8px;display:grid;place-items:center;flex:none;background:#263d43;color:#ffe8b1;font-size:1.3rem}
.utr-f5 .f5-illustration{aspect-ratio:3/1;background:repeating-linear-gradient(130deg,#102c37 0 12px,#11232b 12px 25px);border:1px solid var(--edge);border-radius:8px;display:grid;place-items:center;font-size:clamp(1rem,4vw,2rem);color:#e1f4f4;padding:.5rem;text-align:center}
.utr-f5 .f5-stack{display:grid;gap:.5rem}
.utr-f5 .f5-list{padding-left:1.25rem}
.utr-f5 .f5-muted{color:var(--muted)}
.utr-f5,.utr-f5 *{box-sizing:border-box}
.utr-f5 .f5-brand{font-size:clamp(1.2rem,4vw,2rem);line-height:1.16;overflow-wrap:anywhere;margin:0 0 1rem;padding-bottom:.65rem;border-bottom:1px solid var(--edge)}
.utr-f5 .f5-button,.utr-f5 input{font:inherit;max-width:100%;min-height:44px;color:var(--text);border:1px solid var(--edge);border-radius:8px;overflow-wrap:anywhere}
.utr-f5 .f5-button{min-width:44px;background:#192730;padding:.55rem .85rem;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;text-align:center}
.utr-f5 .f5-button:hover:not(:disabled){border-color:var(--cold)}
.utr-f5 .f5-button:disabled{background:var(--inset);color:var(--muted);cursor:not-allowed}
.utr-f5 .f5-button[aria-pressed=true]{outline:2px solid var(--cold);outline-offset:-2px;background:#1b3337}
.utr-f5 .f5-button:focus-visible,.utr-f5 input:focus-visible,.utr-f5 .f5-scroll:focus-visible{outline:2px solid var(--gold);outline-offset:-2px}
.utr-f5 .f5-resources{margin:0;grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr))}
.utr-f5 .f5-resources dd{margin:0;font-variant-numeric:tabular-nums}
.utr-f5 .f5-form{max-width:30rem}
.utr-f5 .f5-form label{display:block}
.utr-f5 input{display:block;background:var(--inset);padding:.45rem .7rem;width:100%;margin-top:.15rem}
.utr-f5 .f5-roster{list-style:none;padding:0;display:grid;gap:.45rem}
.utr-f5 .f5-roster li{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.4rem}
.utr-f5 .f5-message+.f5-message{border-top:1px solid var(--edge);padding-top:.55rem}
.utr-f5 .f5-choice{display:flex;flex-direction:column;min-width:0;max-width:100%;gap:.15rem}
.utr-f5 .f5-sectors{align-items:stretch}
.utr-f5 .f5-sector{min-width:434px}
.utr-f5 .f5-sector .f5-button{padding:.2rem}
/* The original public dungeon uses boxed known rooms and dashed unknown cells. */
.utr-f5 .f5-dungeon{display:grid;grid-auto-columns:minmax(94px,1fr);gap:.65rem;min-width:330px;padding:.55rem;border:1px solid var(--edge);border-radius:8px;background:var(--inset)}
.utr-f5 .f5-room{border:1px solid var(--cold);background:#12232a;border-radius:8px;padding:.65rem;min-height:88px}
.utr-f5 .f5-room.f5-unknown{border-style:dashed;color:var(--muted)}
.utr-f5 .f5-enemy{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:5px;border:1px solid #ce8f8b;background:#382326;color:#ffd9d6;margin:.1rem;font-size:.86rem}
.utr-f5 .f5-stock-icon{width:24px;height:24px;vertical-align:middle;margin-inline-end:.3rem}
.utr-f5 .f5-portrait img{max-width:100%;width:100%;height:100%;object-fit:cover;border-radius:inherit}
@media(max-width:470px){.utr-f5 .f5-row{gap:.35rem}.utr-f5 .f5-panel{padding:.7rem}.utr-f5 .f5-portrait{width:3rem;height:3.6rem}}

.utr-f5 .f5-brand{font-size:.77rem;letter-spacing:.13em;text-transform:uppercase;color:var(--muted);margin:0 0 .55rem;padding-bottom:.4rem}
.utr-f5 .f5-button{min-height:48px}
.utr-f5 .f5-brief{display:flex;align-items:center;gap:.45rem .8rem;flex-wrap:wrap}
.utr-f5 .f5-brief h2,.utr-f5 .f5-brief p{margin:0}
.utr-f5 .f5-brief[data-state]:not([data-state=active]){border-color:var(--danger)}
.utr-f5 .f5-board-columns{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:.65rem;align-items:start}
.utr-f5 .f5-board-columns>.f5-panel{margin:0}
.utr-f5 .f5-decision .f5-button:not(:disabled):first-child{border-color:var(--cold);background:var(--cold);color:#071514}
.utr-f5 .f5-portrait{width:clamp(3.2rem,15vw,5rem);aspect-ratio:4/5;height:auto;overflow:hidden}
.utr-f5 .f5-sectors .f5-button{font-size:.86rem;padding-inline:.6rem}
.utr-f5 .f5-resources .f5-panel{padding:.52rem .64rem}
.utr-f5 details > summary{min-height:48px;padding:.6rem .1rem;cursor:pointer;color:var(--cold)}
@media(max-width:750px){.utr-f5 .f5-board-columns{grid-template-columns:minmax(0,1fr)}.utr-f5 .f5-decision{grid-row:1}.utr-f5 .f5-resources{grid-template-columns:repeat(2,minmax(0,1fr))}}

.utr-f5 .f5-iso-panel{padding:0;border:0;background:#05090c}
.utr-f5 .f5-iso-title{position:absolute;inset:.65rem auto auto .85rem;margin:0;font:700 clamp(1.05rem,3vw,1.55rem)/1.1 Georgia,serif;color:#fff4db;text-shadow:0 2px 6px #000;pointer-events:none}
.utr-f5 .f5-iso-hud{position:absolute;inset:auto .45rem .45rem .45rem;display:flex;align-items:flex-end;justify-content:flex-end;gap:.45rem;pointer-events:none}
.utr-f5 .f5-iso-hud details{position:relative;overflow:visible!important;pointer-events:auto}
.utr-f5 .f5-iso-hud summary{height:44px;min-height:44px;font-size:.81rem;padding:.65rem;list-style:none;background:#071317f2;border:1px solid #587b80;border-radius:.5rem;white-space:nowrap;box-shadow:0 2px 10px #000a}
.utr-f5 .f5-iso-hud details>div,.utr-f5 .f5-iso-hud details>ul{position:absolute;z-index:2;inset:auto 0 46px auto;margin:0;width:min(78vw,23rem);max-height:36dvh;overflow:auto;background:#091519fa;padding:.55rem;border:1px solid #587b80;border-radius:.55rem;box-shadow:0 5px 16px #000b}
.utr-f5 .f5-iso-hud details>ul{padding-left:1.75rem}
.utr-f5 .f5-iso-key{margin-right:auto;order:-1;background:#071317e8;color:#f0ebdc;border-radius:.35rem;padding:.26rem .46rem;font-size:.72rem}
@media(max-width:620px){.utr-f5 .f5-iso-key{display:none}.utr-f5 .f5-iso-title{inset:.45rem auto auto .6rem}}
.f5-iso-scene [data-reachable=true]{fill:#8debd148;stroke:#a8ffeb;cursor:pointer}
.f5-iso-scene [data-reachable=true]:hover,.f5-iso-scene [data-reachable=true]:focus-visible{fill:#8debd171;stroke:#fff4ce;outline:none}
.f5-iso-scene [data-unit][role=button]{cursor:pointer}
.f5-iso-scene [data-unit][role=button]:focus-visible{outline:none}
.f5-iso-scene [data-unit][aria-pressed=true] ellipse,.f5-iso-scene [data-unit][role=button]:focus-visible ellipse{fill:#8debd160;stroke:#dcfff8;stroke-width:3}
.utr-f5 .f5-dungeon-controls{padding:.35rem .5rem;background:#111b20;border-top:1px solid #536e72}
.utr-f5 .f5-dungeon-controls p{margin:.25rem 0;font-size:.88rem}
.utr-f5 .f5-dungeon-controls .f5-row{margin:.18rem 0}
.utr-f5 .f5-dungeon-controls .f5-button{min-height:44px;padding:.3rem .55rem;font-size:.85rem}
.utr-f5 .f5-dungeon-controls .f5-row:empty{display:none}

.utr-f5 .f5-chart{container-type:inline-size;background:linear-gradient(130deg,#142837,#09131e 66%);border-color:#37556b;padding:.75rem}
.utr-f5 .f5-chart .f5-muted{font-size:.92rem;line-height:1.55;color:#cee0ec}
.utr-f5 .f5-sector{gap:3px;background:radial-gradient(ellipse at 70% 40%,#23648245,transparent 65%)}
.utr-f5 .f5-sector .f5-button{border:1px solid #335169;border-radius:5px;font:600 .92rem/1.1 system-ui;font-variant-numeric:tabular-nums;background:#09203799;gap:.1rem}
.utr-f5 .f5-sector [data-kind=candidate] span{color:#7de9ff;text-shadow:0 0 7px #64caff}
.utr-f5 .f5-sector .f5-button[data-kind=current]{background:#423019;color:#ffda8b;border-color:#ffc369;opacity:1}
.utr-f5 .f5-sector .f5-button[aria-pressed=true],.utr-f5 .f5-sectors .f5-button[aria-pressed=true]{background:#ffcf80;color:#142332;outline-color:#fff1bf}
.utr-f5 .f5-sector [aria-pressed=true] span{color:inherit;text-shadow:none}
.utr-f5 .f5-sector .f5-button:enabled:hover{border-color:white}
.utr-f5 .f5-chart:has(.f5-scroll){display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto auto 1fr}
@container(max-width:739.99px){
 .utr-f5 .f5-chart>*{grid-column:1/-1;min-width:0}
 .utr-f5 .f5-chart>.f5-sectors{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
}
@container(min-width:740px){
 .utr-f5 .f5-chart>.f5-scroll{grid-column:2;grid-row:1/5;min-width:0;width:calc(100cqw - 19rem);box-sizing:border-box;max-width:48rem;justify-self:center}
 .utr-f5 .f5-chart>.f5-sectors{display:grid;grid-template-columns:repeat(3,1fr);width:18rem;align-self:start}
 .utr-f5 .f5-chart>.f5-muted{width:17rem;align-self:start}
}
.utr-f5 .f5-phone-actions{border-color:#346579;background:linear-gradient(125deg,#132935,#0e181f)}
.utr-f5 .f5-phone-actions h2{color:#a6e9e3}
.utr-f5 .f5-event-guide{padding:.75rem .9rem;border-left:3px solid #ffcb78;background:#080f17;margin:.65rem 0;line-height:1.45}
.utr-f5 .f5-event-guide strong{color:#ffcf80}
.utr-f5 .f5-event-guide p{margin-bottom:0}
.utr-f5 .f5-phone-actions .f5-button{min-height:48px;text-align:left;white-space:normal}
.utr-f5 .f5-resources dd{white-space:nowrap;flex-shrink:0;color:#b0f3ea;font-size:1.25rem;font-weight:700}
`;
