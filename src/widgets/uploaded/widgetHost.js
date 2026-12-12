/*
 * widgetHost — how the book runs an uploaded widget (OPENBRAIN-105).
 *
 * Stuart and Arjun build widgets in Claude as one self-contained .html file
 * (the Open Brain widget skill, public/widget-kit/). The book runs each one
 * in a sandboxed iframe (`sandbox="allow-scripts"`, no same-origin: it
 * cannot touch the reader's session or the page) from a srcdoc built here:
 *
 *   - a Content-Security-Policy that allows only the kit's outside
 *     resources (cdnjs and jsDelivr scripts, Google Fonts) and no network
 *     calls, so a widget cannot phone home;
 *   - the book's tokens as --ob-* variables, in the chapter's colour;
 *   - the bridge: window.OB for the widget, and messages back to the host
 *     with its size, horizontal overflow, errors and blocked requests,
 *     which the Studio's checks and the frame's auto-height read.
 *
 * A widget normally sets its own height and the frame follows it. In the
 * figure pane the box is fixed (OPENBRAIN-148): the host then sends a `fit`
 * message with the height it has, the frame never grows past it, and the
 * bridge gives the widget OB.maxHeight, `--ob-max-height` and
 * `html[data-ob-fit]` so it can size its picture to what is left.
 *
 * Opened full screen (the band's expand button, OPENBRAIN-178) a widget is a
 * fresh copy in a dialog. The bridge says so (`OB.fullScreen`,
 * `html[data-ob-fullscreen]`) so the widget can drop its heading and caption
 * and give the room to its picture, and `--ob-close-clear` is the corner the
 * dialog's Close button covers. The widget decides what to do with that; the
 * host does not restyle it. Escape pressed inside that frame comes back as an
 * `escape` message (a sandboxed frame keeps its key presses), which the frame
 * hands to the page so the dialog closes.
 *
 * In a live slide, OB.onStep((index, name, count) => ...) opts into
 * presenter navigation. Render the absolute, zero-based stage on every
 * call, including first paint and reverse entry. Without slide stages
 * the callback stays silent, so keep the usual scrolling behaviour.
 *
 * Links (OPENBRAIN-79). The sandbox has no `allow-popups`, so a link in a
 * widget did nothing at all (Stuart, 2 Dec: RetINaBox's "Open in new tab"
 * and "View on GitHub"). The bridge now hands a pressed `<a href="https://…">`
 * (or `OB.open(url)`) to the host as an `open` message, and the host opens
 * it in a new tab itself (WidgetFrame): https only, only on the reader's own
 * press, `noopener` and `noreferrer`. The sandbox and the policy above stay
 * as they were; a widget still cannot frame a page or a PDF.
 *
 * Canvases in a shrunk frame (OPENBRAIN-79). A frame that must fit its box
 * is drawn with a CSS scale (WidgetFrame, fitScale). A canvas is a bitmap,
 * so one drawn at the screen's own pixel ratio was resampled by that scale
 * and its text came out soft on an ordinary monitor (RetINaBox's Signal
 * Monitor at 0.95). The host tells the frame its scale (`scale` message);
 * while it is under 1 the frame's `devicePixelRatio` reads at least 2, and a
 * `resize` event lets a widget that sizes its canvas by it draw again.
 *
 * Imports only plain ESM helpers (no @/ alias, extensions spelled out):
 * scripts/timeline/capture-widget-thumbs.mjs loads this file straight into
 * Node to build the same srcdoc the reader does.
 */
import { RAMP_HEX } from "../../helper/chapterTheme.js";

/** Outside origins a widget may load from (SKILL.md says the same). */
export const ALLOWED_SCRIPT_ORIGINS = [
  "https://cdnjs.cloudflare.com",
  "https://cdn.jsdelivr.net",
];
export const ALLOWED_STYLE_ORIGINS = ["https://fonts.googleapis.com"];
export const ALLOWED_FONT_ORIGINS = ["https://fonts.gstatic.com"];
// 4 MB since OPENBRAIN-141 (RetINaBox v3 carries 61 narration clips);
// widget_uploads.html has the same check (20261020230000_widget_uploads_4mb).
export const MAX_WIDGET_BYTES = 4 * 1024 * 1024;

export const CSP = [
  "default-src 'none'",
  `script-src 'unsafe-inline' 'unsafe-eval' blob: ${ALLOWED_SCRIPT_ORIGINS.join(" ")}`,
  `style-src 'unsafe-inline' ${ALLOWED_STYLE_ORIGINS.join(" ")}`,
  `font-src data: ${ALLOWED_FONT_ORIGINS.join(" ")}`,
  "img-src data: blob:",
  "media-src data: blob:",
  "worker-src blob:",
  "connect-src 'none'",
  "frame-src 'none'",
  "form-action 'none'",
].join("; ");

/** The --ob-* tokens for a subject ramp (design.md). The subject colours
 *  (design.md §2) and the `on` ink for each are RAMP_HEX in
 *  helper/chapterTheme.js, the one ramp table (OPENBRAIN-157); the plates
 *  are brand.css's --color-dark-surface and --color-dark-surface-2, pinned
 *  by src/helper/__tests__/chapterRamps.test.js. */
export function widgetTokens(ramp) {
  const r = RAMP_HEX[ramp] || RAMP_HEX.fund;
  return {
    "--ob-accent": r.main,
    "--ob-accent-deep": r.deep,
    "--ob-accent-soft": r.soft,
    "--ob-accent-pale": r.pale,
    "--ob-on-accent": r.on,
    "--ob-series-2": "#FBEB00",
    "--ob-series-3": "#F200FF",
    "--ob-plate": "#1c1c1c",
    "--ob-plate-2": "#2a2a2a",
    "--ob-on-plate": "#ffffff",
    "--ob-on-plate-mute": "rgba(255,255,255,.62)",
    "--ob-line-plate": "rgba(255,255,255,.18)",
    "--ob-paper": "#ffffff",
    "--ob-bg": "#f7f5f0",
    "--ob-ink": "#0a0a0a",
    "--ob-mute": "#6b6b66",
    "--ob-line": "#e5e5e0",
    "--ob-font-sans": '"IBM Plex Sans", system-ui, sans-serif',
    "--ob-font-mono": '"IBM Plex Mono", ui-monospace, monospace',
    "--ob-radius": "0",
  };
}

// Runs inside the frame before the widget's own scripts. Kept small and
// dependency-free; it only talks to its parent.
const BRIDGE = `(function(){
  var post=function(m){try{m.__ob=1;parent.postMessage(m,"*")}catch(e){}};
  var dev=function(){return window.__obMotion==="on"?false:!!(window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches)};
  var rm=document.documentElement.hasAttribute("data-ob-reduce-motion")||dev();
  var subs=[],fits=[],steps=[],stage=null;
  // A frame the host draws smaller resamples every canvas in it: while it
  // does, report a pixel ratio of at least 2 so a canvas is drawn with
  // pixels to spare (the host sends its scale; see the "scale" message).
  var hostScale=1,dprOf=(Object.getOwnPropertyDescriptor(window,"devicePixelRatio")||Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window),"devicePixelRatio")||{}).get;
  if(dprOf)try{Object.defineProperty(window,"devicePixelRatio",{configurable:true,get:function(){var r=dprOf.call(window)||1;return hostScale<1?Math.max(r,2):r}})}catch(e){}
  window.OB={reducedMotion:rm,maxHeight:window.__obFit||null,fullScreen:!!window.__obFull,scale:1,
    open:function(url){post({type:"open",url:String(url)})},
    onTheme:function(fn){subs.push(fn);try{fn(window.OB.theme||{reduceMotion:rm})}catch(e){}},
    onStep:function(fn){
      if(typeof fn!=="function")return;
      steps.push(fn);
      if(stage)fn(stage.index,stage.name,stage.count);
      else if(steps.length===1)post({type:"steps-ready"});
    },
    onFit:function(fn){fits.push(fn);try{fn(window.OB.maxHeight)}catch(e){}},
    resize:function(){report()},theme:null};
  function fit(h){var d=document.documentElement;h=h>0?Math.round(h):null;window.OB.maxHeight=h;
    if(h){d.style.setProperty("--ob-max-height",h+"px");d.setAttribute("data-ob-fit","")}
    else{d.style.removeProperty("--ob-max-height");d.removeAttribute("data-ob-fit")}
    fits.forEach(function(fn){try{fn(h)}catch(err){post({type:"error",message:String(err.message||err)})}});}
  // Only authored handoffs request artwork coordinates. No iframe DOM access
  // is granted to the parent; the existing source-checked bridge reports it.
  function artwork(){
    if(!window.__obWaitForArtwork)return null;
    var svg=document.querySelector('.tob-canvas .tob-anim svg');
    if(!svg)return null;
    var r=svg.getBoundingClientRect();
    return {x:r.x,y:r.y,width:r.width,height:r.height,viewBox:svg.getAttribute("viewBox")};
  }
  var last="";
  function report(){var d=document.documentElement,b=document.body;
    var h=Math.ceil(Math.max(d.scrollHeight,b?b.scrollHeight:0));
    // A rail must fit controls inside nested scrollers too (for example
    // a step list beside the artwork), not just the document's height.
    var contentHeight=h;
    if(window.__obFitContent)document.querySelectorAll("*").forEach(function(el){
      if(el===d||el===b||!el.clientHeight||el.scrollHeight<=el.clientHeight+1)return;
      if(!/auto|scroll/.test(getComputedStyle(el).overflowY))return;
      var bottom=el.getBoundingClientRect().bottom+window.scrollY;
      contentHeight=Math.max(contentHeight,Math.ceil(bottom+el.scrollHeight-el.clientHeight));
    });
    var w=Math.ceil(d.scrollWidth),v=d.clientWidth;
    var art=artwork();var k=h+"x"+contentHeight+"x"+w+"x"+v+JSON.stringify(art);if(k===last)return;last=k;
    post({type:"size",height:h,contentHeight:contentHeight,scrollWidth:w,viewport:v,artwork:art});}
  window.addEventListener("error",function(e){post({type:"error",message:String(e.message||e)})});
  window.addEventListener("unhandledrejection",function(e){post({type:"error",message:String(e.reason&&e.reason.message||e.reason)})});
  var ce=console.error;console.error=function(){post({type:"error",message:[].slice.call(arguments).join(" ").slice(0,300)});return ce.apply(console,arguments)};
  document.addEventListener("securitypolicyviolation",function(e){post({type:"blocked",url:e.blockedURI,directive:e.violatedDirective})});
  // A link out of the widget: the sandbox opens nothing, so the host does.
  // Only a full https address the author wrote; "#part" links stay in the frame.
  document.addEventListener("click",function(e){
    var a=e.target&&e.target.closest&&e.target.closest("a[href]");
    if(!a||e.defaultPrevented||e.button||(a.getAttribute("href")||"").slice(0,8).toLowerCase()!=="https://")return;
    e.preventDefault();post({type:"open",url:a.href});});
  // Full screen: Escape pressed inside the frame never reaches the page, so
  // the dialog would not close. Pass it on, unless the widget used it itself
  // (preventDefault) to close something of its own.
  if(window.__obFull||window.__obEscape)window.addEventListener("keydown",function(e){if(e.key==="Escape"&&!e.defaultPrevented)post({type:"escape"})});
  // A focused frame owns its keyboard. Leave controls and widget shortcuts alone.
  window.addEventListener("keydown",function(e){
    if(!stage||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.target.closest&&e.target.closest("input,select,textarea,button,a,video,[contenteditable],[role=slider]"))return;
    var delta=["ArrowRight","ArrowDown","PageDown"," "].includes(e.key)?1:
      ["ArrowLeft","ArrowUp","PageUp"].includes(e.key)?-1:0;
    if(delta){e.preventDefault();post({type:"navigate",delta:delta})}
  });
  window.addEventListener("message",function(e){var m=e.data;if(!m||!m.__ob)return;
    if(m.type==="step"&&e.source===parent&&steps.length){
      stage=m;
      steps.forEach(function(fn){try{fn(m.index,m.name,m.count)}catch(err){post({type:"error",message:String(err.message||err)})}});
      report();return;
    }
    if(m.type==="fit"){fit(m.maxHeight);report();return}
    if(m.type==="scale"){var sc=Number(m.scale);sc=sc>0&&sc<1?sc:1;var was=hostScale<1;hostScale=sc;window.OB.scale=sc;
      if(was!==(sc<1))window.dispatchEvent(new Event("resize"));return}
    if(m.type!=="theme")return;
    var s=document.documentElement.style;for(var k in m.tokens)s.setProperty(k,m.tokens[k]);
    if(m.reduceMotion)document.documentElement.setAttribute("data-ob-reduce-motion","");
    else document.documentElement.removeAttribute("data-ob-reduce-motion");
    window.OB.reducedMotion=!!m.reduceMotion||dev();window.OB.theme={accent:m.tokens["--ob-accent"],reduceMotion:window.OB.reducedMotion,ramp:m.ramp};
    subs.forEach(function(fn){try{fn(window.OB.theme)}catch(err){post({type:"error",message:String(err.message||err)})}});report();});
  window.addEventListener("load",function(){
    // Apply the host's first-view preference through the widget's own
    // controller, once. Later fit/theme reports never reopen dismissed info.
    if(window.__obInitialExplanation&&window.tobWidget&&typeof window.tobWidget.setInfo==="function")window.tobWidget.setInfo(true);
    // The part the figure starts on (OPENBRAIN-78): pressed through the
    // widget's own picker, once, and only while the reader has chosen none.
    (function(){var w=window.tobWidget,want=window.__obSelect,p=w&&w.config&&w.config.picker;
      if(!want||!p||p.mode!=="single"||typeof w.pick!=="function"||w.picked!==-1)return;
      var slug=function(s){return String(s).toLowerCase().replace(/<[^>]+>/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")};
      for(var i=0;i<p.items.length;i++)if(slug(p.items[i].label)===want){w.pick(i);return}})();
    report();
    function ready(){
      if(window.__obWaitForArtwork){
        var a=window.tobWidget&&window.tobWidget.anim;
        if(!a||!a.isLoaded||!document.querySelector('.tob-canvas svg path')){requestAnimationFrame(ready);return;}
        requestAnimationFrame(function(){requestAnimationFrame(function(){post({type:"ready",artwork:artwork()})})});
      }else post({type:"ready"});
    }
    ready();
    if(window.ResizeObserver){new ResizeObserver(report).observe(document.documentElement)}});
  setInterval(report,1000);
})();`;

// Generic kit controls; widget-specific layout belongs to each uploaded file.
const HOST_STYLE = `
button, [role="button"], input[type="button"], input[type="submit"],
input[type="reset"], select { border-radius: 0 !important; }
`;

/**
 * The square, in px, the full-screen dialog's Close button covers in the top
 * right corner: 44 px of button, 8 px from each edge, 8 px of air. A widget
 * reads it as `--ob-close-clear` (DemoModal's .demo-close has the button).
 */
export const FULLSCREEN_CLOSE_CLEAR = 60;

const escapeAttr = (s) => String(s).replace(/"/g, "&quot;");

/**
 * The reader's own motion choice, from the book's `<html data-reduce-motion>`
 * (usePreferences): "on" when they asked for animations, "off" when they
 * asked for less, null when the book follows the device.
 */
export function motionChoiceOf(root = globalThis.document?.documentElement) {
  const pref = root?.getAttribute?.("data-reduce-motion");
  if (pref === "0") return "on";
  if (pref === "1") return "off";
  return null;
}

const NEVER = "(max-width: 0px) and (min-width: 1px)";
const ALWAYS = "(min-width: 0px)";
const REDUCE_QUERY = /\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/gi;
const NO_PREFERENCE_QUERY =
  /\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)/gi;

/**
 * A sandboxed frame only knows the device's setting, so a widget that asks
 * `@media (prefers-reduced-motion: reduce)` or `matchMedia(...)` would
 * ignore the reader's choice made in the book (OPENBRAIN-192: Stuart's
 * office PC had Windows' animation effects off, and "Turn animations on"
 * did not reach the widgets). When the reader has chosen, the query is
 * answered for them: it is rewritten in the author's HTML (styles and
 * scripts alike) to one that always or never matches. Nothing changes while
 * the book follows the device.
 */
export function answerMotionQueries(html, choice) {
  const doc = String(html || "");
  if (choice === "on")
    return doc
      .replace(REDUCE_QUERY, NEVER)
      .replace(NO_PREFERENCE_QUERY, ALWAYS);
  if (choice === "off")
    return doc
      .replace(REDUCE_QUERY, ALWAYS)
      .replace(NO_PREFERENCE_QUERY, NEVER);
  return doc;
}

/**
 * The document an uploaded widget runs in: the author's HTML with the
 * policy, tokens and bridge first in <head>.
 */
export function buildWidgetDoc(
  html,
  {
    ramp = "fund",
    reduceMotion = false,
    maxHeight = null,
    initialExplanation = false,
    select = "",
    fitContent = false,
    part = "",
    waitForArtwork = false,
    fullScreen = false,
    escapeToHost = false,
    motionChoice = null,
    paneGround = null,
  } = {}
) {
  const tokens = widgetTokens(ramp);
  const ground = safePaneGround(paneGround);
  if (ground) tokens["--ob-pane-ground"] = ground;
  const fit = Number(maxHeight) > 0 ? Math.round(maxHeight) : 0;
  if (fit) tokens["--ob-max-height"] = `${fit}px`;
  if (fullScreen) tokens["--ob-close-clear"] = `${FULLSCREEN_CLOSE_CLEAR}px`;
  const vars = Object.entries(tokens)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
  const head =
    `<meta http-equiv="Content-Security-Policy" content="${escapeAttr(CSP)}">` +
    `<style>:root{${vars}}html,body{overflow-x:hidden}${HOST_STYLE}</style>` +
    `<script>${motionChoice === "on" || motionChoice === "off" ? `window.__obMotion="${motionChoice}";` : ""}${fit ? `window.__obFit=${fit};` : ""}${fullScreen ? "window.__obFull=true;" : ""}${escapeToHost ? "window.__obEscape=true;" : ""}${initialExplanation ? "window.__obInitialExplanation=true;" : ""}${SELECT_SLUG.test(select) ? `window.__obSelect="${select}";` : ""}${waitForArtwork ? "window.__obWaitForArtwork=true;" : ""}${fitContent ? "window.__obFitContent=true;" : ""}${BRIDGE}</scr` +
    `ipt>`;
  let doc = answerMotionQueries(html, motionChoice);
  const attrs =
    (ground ? " data-ob-pane-ground" : "") +
    (/^[a-z0-9-]{1,40}$/.test(part) ? ` data-ob-part="${part}"` : "") +
    (reduceMotion ? " data-ob-reduce-motion" : "") +
    (fit ? " data-ob-fit" : "") +
    (fullScreen ? " data-ob-fullscreen" : "");
  if (/<head[^>]*>/i.test(doc)) {
    doc = doc.replace(/<head([^>]*)>/i, (m, a) => `<head${a}>${head}`);
  } else if (/<html[^>]*>/i.test(doc)) {
    doc = doc.replace(
      /<html([^>]*)>/i,
      (m, a) => `<html${a}><head>${head}</head>`
    );
  } else {
    doc = `<!doctype html><html><head>${head}</head><body>${doc}</body></html>`;
  }
  if (attrs)
    doc = doc.replace(/<html([^>]*)>/i, (m, a) => `<html${a}${attrs}>`);
  return doc;
}

/** The message the host sends the frame with the theme. */
export function themeMessage(ramp, reduceMotion) {
  return {
    __ob: 1,
    type: "theme",
    tokens: widgetTokens(ramp),
    ramp,
    reduceMotion: !!reduceMotion,
  };
}

// Only a computed solid RGB colour may enter the sandbox's stylesheet.
export function safePaneGround(value) {
  return typeof value === "string" &&
    /^rgb\(\s*\d{1,3}[ ,]+\d{1,3}[ ,]+\d{1,3}\s*\)$/.test(value)
    ? value
    : null;
}

export const WIDGET_PANE_GROUND = Symbol("widget-pane-ground");

/**
 * The message the host sends the frame with the height it must fit, or
 * null when it may grow again (an inline band, a breakout).
 */
export function fitMessage(maxHeight) {
  const h = Number(maxHeight);
  return { __ob: 1, type: "fit", maxHeight: h > 0 ? Math.round(h) : null };
}

/** The message the host sends the frame with the scale it is drawn at. */
export function scaleMessage(scale) {
  const s = Number(scale);
  return { __ob: 1, type: "scale", scale: s > 0 && s < 1 ? s : 1 };
}

/**
 * The address the host may open for a widget's link, or null: a full https
 * address with no credentials in it. Everything else is refused (other
 * schemes, a relative address, which would be one of the book's own pages).
 */
export function widgetLinkTarget(url) {
  if (typeof url !== "string" || !url || url.length > 2048) return null;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password)
    return null;
  return parsed.href;
}

/** The frame's floor and ceiling, whatever a widget reports. */
export const FRAME_MIN_HEIGHT = 80;
export const FRAME_MAX_HEIGHT = 6000;

/**
 * The height the frame takes for the height a widget reports: never under
 * 80 px or over 6000 px. A measured host supplies its exact height, so
 * old uploads cannot leave a short fixed-height frame inside a viewport.
 * Before the first report a free frame is `minHeight` tall,
 * or, in a pane, the pane's height, so the box doesn't jump when the widget
 * fills it.
 */
export function fitHeight(
  reported,
  { minHeight = 240, maxHeight = null } = {}
) {
  const fixed = Number(maxHeight) > 0;
  const cap = fixed
    ? Math.min(FRAME_MAX_HEIGHT, Math.round(maxHeight))
    : FRAME_MAX_HEIGHT;
  const want = fixed ? cap : Number(reported) > 0 ? reported : minHeight;
  return Math.max(FRAME_MIN_HEIGHT, Math.min(Math.round(want), cap));
}

/**
 * How much to shrink a frame that must fit `maxHeight` but whose widget
 * still reports taller (a file uploaded before the kit had `fit`, or one
 * that ignores it): 1 when it fits, else the ratio, never under 0.5 (a
 * widget twice as tall as the pane is better scrolled than unreadable).
 */
export function fitScale(reported, maxHeight) {
  const max = Number(maxHeight);
  const h = Number(reported);
  if (!(max > 0) || !(h > max)) return 1;
  return Math.max(0.5, Math.round((max / h) * 1000) / 1000);
}

/**
 * The width, as a percentage of its box, a frame shrunk to `scale` is laid
 * out at so that the picture still spans the box (OPENBRAIN-83). A frame
 * shrunk to fit a height is shrunk in both directions: laid out at its
 * box's width it is drawn narrower than the box, with empty ground either
 * side (RetINaBox on a laptop was 1060px of a 1470px track). Laid out wider
 * by the same factor, it is drawn exactly as wide as the box.
 */
export function fitWidthPercent(scale) {
  const s = Number(scale);
  return s > 0 && s < 1 ? Math.round(100000 / s) / 1000 : 100;
}

/**
 * Whether a frame laid out wider (fitWidthPercent) may stay so, judged from
 * a size report. A wider layout can be a taller one (artwork that grows
 * with its column), which would undo the fit the shrink was for:
 *
 *   "wait"    the report is from before the frame was widened
 *   "keep"    the widget still fits the frame's height at the new width, or
 *             never did (`whole` false: the shrink stopped at its floor and
 *             the widget scrolls either way)
 *   "refuse"  it grew past the frame: go back to the box's width
 *
 * @param {{ viewport: number, before: number, scale: number,
 *   content: number, frameHeight: number, whole: boolean }} trial
 *   `before` is the widget's viewport width when the shrink was decided.
 */
export function widenedFit({
  viewport,
  before,
  scale,
  content,
  frameHeight,
  whole,
} = {}) {
  const s = Number(scale);
  const was = Number(before) || 0;
  if (!(s > 0 && s < 1)) return "keep";
  // Past half-way from the old width to the new: a report made after it.
  if (!(Number(viewport) > was * (1 + (1 / s - 1) / 2))) return "wait";
  if (!whole) return "keep";
  // The shrink is rounded to three places, so a frame can be a hair short
  // of the height it was decided from: that is not growth.
  const slack = Math.max(2, (Number(frameHeight) || 0) * 0.005);
  return Number(content) > (Number(frameHeight) || 0) + slack
    ? "refuse"
    : "keep";
}

/** The provide/inject key for the height a widget must fit (IllustrationWidget → UploadedWidgetEmbed). */
export const WIDGET_FIT = Symbol("widgetFit");
/** Viewport stages keep full width and allow tall tools to scroll naturally. */
export const WIDGET_SCROLLABLE = Symbol("widgetScrollable");
/** True inside the full-screen dialog (DemoModal → UploadedWidgetEmbed). */
export const WIDGET_FULLSCREEN = Symbol("widgetFullScreen");
export const WIDGET_PART = Symbol("widgetPart");
/** The part of its drawing a widget starts on (figure → UploadedWidgetEmbed). */
export const WIDGET_SELECT = Symbol("widgetSelect");

/** What may be written into the widget's document as its starting part. */
const SELECT_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+){0,7}$/;

/**
 * The part a figure starts on, as an uploaded widget's picker names it
 * (OPENBRAIN-78). A 2023 figure record says which of its states it opens in
 * with `set`, an index into `states`: the Retina's "Retinal cell types"
 * beside the Bipolar and Horizontal sections are `set: 2` and `set: 1`.
 * Those records now draw the uploaded cell-types widget, which had no way
 * to hear it, so its buttons all started unpressed (Stuart, 2 Dec: "the
 * bipolar cells button should be 'clicked' when we enter this section").
 * The state's name, as a slug, is what the bridge matches against the
 * picker's labels; "" when the record names none.
 */
export function initialSelectOf(record) {
  const state = Number.isInteger(record?.set)
    ? record.states?.[record.set]
    : null;
  if (typeof state !== "string") return "";
  const slug = state
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return SELECT_SLUG.test(slug) ? slug : "";
}
/** Fit nested controls as well as the document in a horizontal rail. */
export const WIDGET_FIT_CONTENT = Symbol("widgetFitContent");
// Placement opt-in: keep a phone's actual width and native scroll behaviour.
export const WIDGET_PHONE_FIT = Symbol("widgetPhoneFit");

/**
 * Checks we can make from the file alone (the Studio adds the ones that
 * need it running: errors, fit at 390 px, blocked requests).
 * @returns {Array<{id, label, ok, detail}>}
 */
export function staticChecks(html, bytes = new Blob([html || ""]).size) {
  const src = String(html || "");
  const outside = [
    ...src.matchAll(
      /<(?:script|link|img|iframe|source|video|audio)\b[^>]*?(?:src|href)\s*=\s*["'](https?:)?\/\/([^"'/]+)[^"']*["']/gi
    ),
  ]
    .map((m) => m[2].toLowerCase())
    .filter((h) => h);
  const allowedHosts = [
    ...ALLOWED_SCRIPT_ORIGINS,
    ...ALLOWED_STYLE_ORIGINS,
    ...ALLOWED_FONT_ORIGINS,
  ].map((o) => new URL(o).host);
  const bad = [...new Set(outside.filter((h) => !allowedHosts.includes(h)))];
  const title = /<title>\s*([^<]+?)\s*<\/title>/i.exec(src)?.[1] || "";
  return [
    {
      id: "size",
      label: "Under 4 MB",
      ok: bytes <= MAX_WIDGET_BYTES,
      detail: `${(bytes / 1024).toFixed(0)} KB`,
    },
    {
      id: "outside",
      label: "Only the kit's outside resources",
      ok: bad.length === 0,
      detail: bad.length
        ? `Loads from ${bad.join(", ")}`
        : "cdnjs, jsDelivr, Google Fonts only",
    },
    {
      id: "network",
      label: "No network calls",
      ok: !/\b(fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(/.test(
        src.replace(/new\s+XMLHttpRequest/g, "XMLHttpRequest(")
      ),
      detail: "fetch, XHR and sockets are blocked in the book",
    },
    {
      id: "tokens",
      label: "Uses the book's tokens",
      ok: /var\(\s*--ob-/.test(src),
      detail: "var(--ob-accent) and friends (design.md)",
    },
    {
      id: "motion",
      label: "Handles reduced motion",
      ok: /prefers-reduced-motion|data-ob-reduce-motion|OB\.reducedMotion/.test(
        src
      ),
      detail: "prefers-reduced-motion or data-ob-reduce-motion",
    },
    {
      id: "title",
      label: "Has a title",
      ok: !!title,
      detail: title || "Add a <title>",
    },
  ];
}

/** A slug for a widget title: "ON-centre field" → "on-centre-field". */
export function widgetSlug(title) {
  return (
    String(title || "widget")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "widget"
  );
}
