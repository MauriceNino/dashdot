(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,42640,a=>{"use strict";let b,c;var d=a.i(74080),e=a.i(51607),f=a.i(43845),g=a.i(84959);let h=0,i=!1,j=!1,k=!1,l=-1/0,m=!1,n="";function o(){0!==h||j||void 0!==b||i&&(i=!1,k=!1,c=void 0,m=!1,clearTimeout(b),b=void 0,document.documentElement.style.overscrollBehaviorX=n,document.removeEventListener("touchstart",p,{capture:!0}),document.removeEventListener("touchmove",q,{capture:!0}),document.removeEventListener("touchend",r,{capture:!0}),document.removeEventListener("touchcancel",r,{capture:!0}),document.removeEventListener("wheel",t,{capture:!0}))}function p(){j=!0}function q(a){a.cancelable&&a.preventDefault()}function r(a){a.touches.length>0||(j=!1,o())}function s(a){k!==a&&(k=a,document.removeEventListener("wheel",t,{capture:!0}),document.addEventListener("wheel",t,{capture:!0,passive:a}))}function t(a){clearTimeout(b),b=setTimeout(u,1e3);let d=a.timeStamp-l;if(l=a.timeStamp,void 0!==c&&(a.timeStamp-c<50&&(m=!0),c=void 0),!k){if(0===h&&a.target!==document.documentElement&&(!m||d>=50))return void s(!0);a.cancelable&&a.preventDefault(),a.stopPropagation()}}function u(){b=void 0,o()}function v(a){if("u"<typeof document)return()=>{};h+=1,function(){if(i)return;i=!0,j=!1;let a=document.documentElement;n=a.style.overscrollBehaviorX,a.style.overscrollBehaviorX="none",document.addEventListener("touchstart",p,{capture:!0,passive:!0}),document.addEventListener("touchmove",q,{capture:!0,passive:!1}),document.addEventListener("touchend",r,{capture:!0,passive:!0}),document.addEventListener("touchcancel",r,{capture:!0,passive:!0}),document.addEventListener("wheel",t,{capture:!0,passive:!1})}(),"close"===a&&(c=performance.now()),s(!1);let b=!1;return()=>{b||(b=!0,h-=1,o())}}var w=a.i(62951),x=a.i(74082);let y=a=>Number(a.toFixed(4));function z(a){let[b=0,c=b,d=b,e=c]=a.trim().split(/\s+/).map(a=>Number.parseFloat(a)).filter(a=>Number.isFinite(a)&&a>=0);return[b,c,d,e]}var A=a.i(33736),B=a.i(43868),C=a.i(72058),D=a.i(31433);let E="data-ramka-vt-composited",F="data-ramka-vt-composited-css",G="ramka-vt-cm-group",H="ramka-vt-cm-radius",I="ramka-vt-cm-old",J="ramka-vt-cm-new";function K(a,b){return`${a}-${b}`}let L=null,M=0,N=null,O=null;function P(){if(M=0,L)for(;L.cssRules.length>0;)L.deleteRule(L.cssRules.length-1)}function Q(){if("u">typeof document&&(0,C.g)()){if(null!=N&&(clearTimeout(N),N=null),!L){L=new CSSStyleSheet,document.adoptedStyleSheets=[...document.adoptedStyleSheets,L],M=0;return}M>=16&&P()}}let R="inset: 0 auto auto 0 !important;",S=`::view-transition-group(${w.M})`,T=`::view-transition-old(${w.M})`,U=`::view-transition-new(${w.M})`;function V(){return"u">typeof window&&"GestureEvent"in window}function W(a,b,c,d){let e="borderRadius"===c?"border-radius":"transform";return`@keyframes ${a} {
${b.map((a,f)=>{let g=d&&(0===f||f===b.length-1)?` ${d}`:"";return`${(100*a.offset).toFixed(3)}% { ${e}: ${String(a[c])};${g} }`}).join("\n")}
}`}function X(a){if("string"!=typeof a)return null;let b=a.trim(),c=/^matrix\(([^)]+)\)$/.exec(b);if(c){let a=c[1].split(",").map(a=>Number.parseFloat(a));if(6!==a.length||a.some(a=>!Number.isFinite(a)))return null;let[b,d,e,f,g,h]=a;return Math.abs(d)>.001||Math.abs(e)>.001||b<=0||f<=0?null:{sx:b,sy:f,tx:g,ty:h}}if(c=/^matrix3d\(([^)]+)\)$/.exec(b)){let a=c[1].split(",").map(a=>Number.parseFloat(a));return 16!==a.length||a.some(a=>!Number.isFinite(a))||[a[1],a[2],a[3],a[4],a[6],a[7],a[8],a[9],a[11],a[14]].some(a=>Math.abs(a)>.001)||Math.abs(a[10]-1)>.001||Math.abs(a[15]-1)>.001||a[0]<=0||a[5]<=0?null:{sx:a[0],sy:a[5],tx:a[12],ty:a[13]}}return null}function Y(a){if("string"!=typeof a)return null;let b=Number.parseFloat(a);return Number.isFinite(b)&&b>0?b:null}function Z(a,b,c,d){let e;if(!d.isConnected||Math.abs(a.sx-1)>.001||Math.abs(a.sy-1)>.001)return null;try{e=d.getBoundingClientRect()}catch{return null}return!(e.width>0&&e.height>0)||Math.abs(e.width-b)>1.5||Math.abs(e.height-c)>1.5||1.5>=Math.abs(e.left-a.tx)&&1.5>=Math.abs(e.top-a.ty)?null:{sx:1,sy:1,tx:e.left,ty:e.top}}let $=a=>Number(a.toFixed(4));function _(a,b,c){!("u">typeof window&&!1!==window.__RAMKA_VT_COMPOSITED__)||a.ready&&a.ready.then(()=>(function(a,b,c){let d=document.documentElement,e=d.hasAttribute(x.D.crossfade);if("function"!=typeof document.getAnimations)return;let g=document.getAnimations().filter(a=>a.effect?.pseudoElement===S).find(a=>(a.animationName??"").startsWith("-ua-view-transition-group-anim"));if(!g||!g.effect)return;let h=g.effect,i=[];try{i=h.getKeyframes()}catch{i=[]}let j=i.find(a=>(a.computedOffset??a.offset??0)===0);if(!j)return;let k=X(j.transform),l=Y(j.width),m=Y(j.height);if(!k||null==l||null==m)return;let n=h.getComputedTiming(),o="number"==typeof n.duration?n.duration:0/0;if(!Number.isFinite(o)||o<=0)return;let{duration:p,ease:q}=(0,A.E)(),r=g.currentTime,s="number"==typeof r&&Number.isFinite(r)?Math.max(0,Math.min(r,o)):0,t=i.find(a=>(a.computedOffset??a.offset)===1),u=t?X(t.transform):null,v=t?Y(t.width):null,w=t?Y(t.height):null;if(!u||null==v||null==w){g.pause(),g.currentTime=o;let a=getComputedStyle(d,S);if(u=X(a.transform),v=Y(a.width),w=Y(a.height),!u||null==v||null==w){g.currentTime=0,g.play();return}}if(c&&V()){let a=d.getAttribute(x.D.viewTransition);"opening"===a?k=Z(k,l,m,c)??k:"closing"===a&&(u=Z(u,v,w,c)??u)}let _=getComputedStyle(d,S),aa=_.transformOrigin.split(" ").map(a=>Number.parseFloat(a)),ab=Number.parseFloat(_.width),ac=Number.parseFloat(_.height),ad=Number.isFinite(aa[0])&&Number.isFinite(ab)&&ab>0?aa[0]/ab:.5,ae=Number.isFinite(aa[1])&&Number.isFinite(ac)&&ac>0?aa[1]/ac:.5;g.cancel();let af=V();af||((0,D.f)("data-ramka-vt-composited-style",()=>`
:root[${E}]${S} {
  animation: none !important;
  transform-origin: 0 0 !important;
}
:root[${E}]:not([${x.D.crossfade}])${T},
:root[${E}]:not([${x.D.crossfade}])${U} {
  width: auto !important;
  height: auto !important;
  ${R}
  transform-origin: 0 0 !important;
  animation: none !important;
}
`),d.setAttribute(E,""));let ag=z(b?.from??""),ah=z(b?.to??""),ai=[...ag,...ah].some(a=>a>0),aj=Math.min(120,Math.max(24,Math.round(p/8))),ak=[],al=[],am=[],an=[],ao=(a,b,c)=>a+(b-a)*c,ap=k,aq=u,ar=a=>{let b=ao(l,v,a),c=ao(m,w,a),d=ao(ap.sx,aq.sx,a),e=ao(ap.sy,aq.sy,a),f=ao(ap.tx,aq.tx,a),g=ao(ap.ty,aq.ty,a),h=b*d,i=c*e,j=null;ai&&(j=function(a,b,c,d){let{w0:e,h0:f,w:g,h,w1:i,h1:j}=d,k=Math.min(e,f),l=Math.min(i,j),m=Math.min(g,h),n=g>0?g:1,o=h>0?h:1,p=a.map((a,d)=>{var e;let f;return f=k>0?a/k:0,e=b[d],(f+((l>0?e/l:0)-f)*c)*m}),q=p.map(a=>y(a*i/n)),r=p.map(a=>y(a*j/o));return`${q.map(a=>`${a}px`).join(" ")} / ${r.map(a=>`${a}px`).join(" ")}`}(ag,ah,a,{w0:l,h0:m,w:b,h:c,w1:v,h1:w}));let k=(a,d)=>{let e=Math.max(b/a,c/d),f=(b-e*a)/2*v/b,g=(c-e*d)/2*w/c;return`translate(${$(f)}px, ${$(g)}px) scale(${$(e*v/b)}, ${$(e*w/c)})`};return{group:`translate(${$(f+ad*b*(1-d))}px, ${$(g+ae*c*(1-e))}px) scale(${$(h/v)}, ${$(i/w)})`,radius:j,old:k(l,m),new:k(v,w)}};for(let a=0;a<=aj;a++){let b=a/aj,c=ar(q(b));ak.push({offset:b,transform:c.group}),ai&&al.push({offset:b,borderRadius:c.radius}),e||(am.push({offset:b,transform:c.old}),an.push({offset:b,transform:c.new}))}let as=a=>({duration:p,easing:"linear",fill:"both",pseudoElement:a}),at=[];if(af){let a;a=`
  animation-duration: var(${B.B.vtDuration}, ${A.W.default.duration}ms) !important;
  animation-timing-function: linear !important;
  animation-delay: 0s !important;
  animation-fill-mode: both !important;`,(0,D.f)("data-ramka-vt-composited-css-static",()=>`
:root[${F}]${S} {
  transform-origin: 0 0 !important;${a}
}
:root[${F}]:not([${x.D.crossfade}])${T},
:root[${F}]:not([${x.D.crossfade}])${U} {
  ${R}
  transform-origin: 0 0 !important;${a}
}
${Array.from({length:16},(a,b)=>{let c,d;return c=`:root[${F}="${b}"]`,d=`${c}:not([${x.D.crossfade}])`,`
${c}${S} {
  animation-name: ${K(G,b)}, ${K(H,b)} !important;
}
${d}${T} {
  animation-name: ${K(I,b)} !important;
}
${d}${U} {
  animation-name: ${K(J,b)} !important;
}`}).join("\n")}
`);let b=(M>=16&&P(),M++),c=[W(K(G,b),ak,"transform"),W(K(H,b),ai?al:[],"borderRadius")];e||c.push(W(K(I,b),am,"transform",`width: ${$(l)}px; height: ${$(m)}px;`),W(K(J,b),an,"transform",`width: ${$(v)}px; height: ${$(w)}px;`)),function(a){if((0,C.g)()){for(let b of(L||Q(),a))L.insertRule(b,L.cssRules.length);return}O?.release(),O=(0,C.q)(a.join("\n"),"data-ramka-vt-composited-css")}(c),d.setAttribute(F,String(b))}else{try{at.push(d.animate(ak,as(S))),ai&&at.push(d.animate(al,as(S))),e||(at.push(d.animate(am,as(T))),at.push(d.animate(an,as(U))))}catch{for(let a of at)a.cancel();d.removeAttribute(E),g.currentTime=0,g.play();return}let a=document.timeline?.currentTime,b=(0,f.f)()&&"number"==typeof a;for(let c of at)b?c.startTime=a-s:s>0&&(c.currentTime=s)}a.finished.finally(()=>{for(let a of at)a.cancel();d.removeAttribute(E),d.removeAttribute(F),L&&0!==L.cssRules.length&&(null!=N&&clearTimeout(N),N=setTimeout(()=>{N=null,document.documentElement.hasAttribute(F)||document.documentElement.hasAttribute(x.D.viewTransition)||P()},1500))})})(a,b,c??null)).catch(()=>{})}function aa(a){for(let b of a)if(function a(b){let c;try{c=b.cssRules}catch{return!1}for(let b of Array.from(c))if(function b(c){let d,e=c.style;if(e&&""!==(d=e.getPropertyValue("view-transition-name").trim())&&"none"!==d.toLowerCase())return!0;let f=c.styleSheet;if(f&&a(f))return!0;let g=c.cssRules;if(g){for(let a of Array.from(g))if(b(a))return!0}return!1}(b))return!0;return!1}(b))return!0;return!1}let ab=null;var ac=a.i(39238),ad=a.i(42020);function ae(a){return document.startViewTransition(a)}function af(){let a="u">typeof window?window.visualViewport:null;return{innerW:window.innerWidth,innerH:window.innerHeight,vvH:a?.height??null,scrollX:Math.round(window.scrollX),scrollY:Math.round(window.scrollY)}}function ag(a){return`${a.innerW}x${a.innerH}|vv:${a.vvH??"n"}|s:${a.scrollX},${a.scrollY}`}function ah(a,b){return"both"===a||("opening"===b?"open"===a:"close"===a)}function ai(a){let b=getComputedStyle(a).borderRadius.trim();if(!b)return"0px";let{width:c,height:d}=a.getBoundingClientRect();if(!(c>0&&d>0))return"0px";let e=function(a){let b=[],c="",d=0;for(let e of a){if("("===e?d+=1:")"===e&&(d=Math.max(0,d-1)),/\s/.test(e)&&0===d){c&&b.push(c),c="";continue}c+=e}return c&&b.push(c),b}(b.split("/")[0].trim());if(0===e.length)return"0px";let[f,g=f,h=f,i=g]=e,[j,k,l,m]=[f,g,h,i].map(b=>(function(a,b,c){let d=a.trim().toLowerCase();if(!d)return 0;if(/infinity/i.test(d))return 1e9;if(d.endsWith("%")){let a=Number.parseFloat(d);return Number.isFinite(a)?Math.max(0,c*a/100):1e9}let e=Number.parseFloat(d);return Number.isFinite(e)?d.endsWith("rem")?Math.max(0,e*(Number.parseFloat(getComputedStyle(document.documentElement).fontSize)||16)):d.endsWith("em")?Math.max(0,e*(Number.parseFloat(getComputedStyle(b).fontSize)||16)):Math.max(0,e):1e9})(b,a,c)),n=Math.min(1,c/(j+k),c/(m+l),d/(k+l),d/(j+m)),[o,p,q,r]=[j,k,l,m].map(a=>Math.round(a*n*100)/100);return(r===p?q===o?p===o?[o]:[o,p]:[o,p,q]:[o,p,q,r]).map(a=>`${a}px`).join(" ")}function aj(a){var b;let c,d;if(!(0,f.f)())return null;let e=(c=(b=a).offsetWidth,d=b.offsetHeight,c>0&&d>0?{horizontal:c>=document.documentElement.clientWidth-.5,vertical:d>=document.documentElement.clientHeight-.5}:{horizontal:!1,vertical:!1});if(!e.horizontal&&!e.vertical)return null;let g=a.closest(`[${x.e.slide}]`)??a,h=g.style.paddingLeft,i=g.style.paddingRight,j=g.style.paddingTop,k=g.style.paddingBottom,l=getComputedStyle(g);return e.horizontal&&(g.style.paddingLeft=`${(parseFloat(l.paddingLeft)||0)+1}px`,g.style.paddingRight=`${(parseFloat(l.paddingRight)||0)+1}px`),e.vertical&&(g.style.paddingTop=`${(parseFloat(l.paddingTop)||0)+1}px`,g.style.paddingBottom=`${(parseFloat(l.paddingBottom)||0)+1}px`),a.offsetWidth,()=>{g.style.paddingLeft=h,g.style.paddingRight=i,g.style.paddingTop=j,g.style.paddingBottom=k}}let ak=0;function al(a,b,c){var d;let e=function(a=document){if(a.querySelector('[style*="view-transition-name"]'))return!0;let b=`${a.styleSheets.length}/${a.adoptedStyleSheets?.length??0}`;if(ab&&ab.key===b)return ab.result;let c=aa(Array.from(a.styleSheets))||aa(a.adoptedStyleSheets??[]);return ab={key:b,result:c},c}();return a.setAttribute(x.D.viewTransition,b),d=c.preset,a.setAttribute(x.D.viewTransitionPreset,(0,A.O)(d)?d:"default"),c.useCrossfade&&a.setAttribute(x.D.crossfade,""),e&&a.setAttribute(x.D.viewTransitionIsolate,""),Q(),++ak}function am(a){a.style.setProperty("view-transition-name",w.M,"important")}function an(a){a.style.removeProperty("view-transition-name")}function ao(a,b){b===ak&&(a.removeAttribute(x.D.viewTransition),a.removeAttribute(x.D.crossfade),a.removeAttribute(x.D.viewTransitionPreset),a.removeAttribute(x.D.viewTransitionIsolate))}function ap(){let a=x.D.viewTransition,b=x.D.viewTransitionIsolate,c=x.D.crossfade,d=B.B,e=A.W.default,f=`::view-transition-group(${w.M})`,g=`::view-transition-old(${w.M})`,h=`::view-transition-new(${w.M})`,i=`var(${d.vtDuration}, ${e.duration}ms)`,j=`var(${d.vtEasing}, ${e.cssEasing})`,k=`var(${d.vtCrossfadeCloseEasing}, ${e.cssCrossfadeCloseEasing})`,l=`var(${d.vtRootEasing}, ${e.cssRootEasing})`,m=`calc(${i} * 0.48)`;return`
/* Isolate the lightbox morph from the rest of the page. startViewTransition
   captures the WHOLE document, so any consumer element carrying its own
   view-transition-name would be lifted into a separate group and painted on
   the VT layer over the backdrop. Neutralize every name while the morph runs;
   the morph target re-declares its name inline with !important, which
   outranks this author-!important rule on specificity.

   Armed via its own attribute — NOT ${a} — and only when the page actually
   declares foreign names (see vt-name-isolation.ts). Flipping a root
   attribute that a universal descendant rule keys on invalidates style for
   the entire document — at 20k elements that's a ~120ms restyle at capture
   and another ~60ms at teardown, in every engine. Pages with no names to
   neutralize (the overwhelmingly common case) skip that bill entirely. */
:root[${b}] * {
  view-transition-name: none !important;
}

${Object.entries(A.W).map(([a,b])=>`
:root[${x.D.viewTransitionPreset}="${a}"]::view-transition {
  ${d.vtDuration}: ${b.duration}ms;
  ${d.vtEasing}: ${b.cssEasing};
  ${d.vtCrossfadeCloseEasing}: ${b.cssCrossfadeCloseEasing};
  ${d.vtRootEasing}: ${b.cssRootEasing};
}`).join("\n")}

/* Hard-cut snapshot opacities, by phase (see the hard-cut rules below and
   applyMorphState for the rationale). Published on the ::view-transition
   pseudo instead of inline on <html> — see the preset-timing comment above.
   Under crossfade the opacity vars are inert anyway (the crossfade rules
   override the consuming 'opacity' declarations with 'revert !important'),
   so they can be keyed on the phase attribute alone. */
:root[${a}]::view-transition {
  ${d.morphOldOpacity}: 1;
}

:root[${a}="opening"]::view-transition {
  ${d.morphNewOpacity}: 1;
}

:root[${a}="closing"]::view-transition {
  ${d.morphNewOpacity}: 0;
}

/* The morph-target hide rule (opacity zero plus its during-VT transition
   kill) is NOT in this sheet: it must exist before any morph runs — a page
   that server-renders an open lightbox has a morph target but no transition
   yet — so Lightbox.Trigger delivers it eagerly. See morph-target-hide.ts. */

@media (prefers-reduced-motion: no-preference) {
  /* Root snapshot cross-fade — the page-behind transition. Kept as a SINGLE
     root group: WebKit rasterizes each named group on the CPU. Lightbox
     chrome (thumbnails, zoom controls) fades with this snapshot — never as
     its own fullscreen named group. */
  :root[${a}]::view-transition-old(root),
  :root[${a}]::view-transition-new(root) {
    animation-duration: ${i};
    animation-timing-function: ${l};
  }

  /* The group owns clipping for the whole transition. Its border-radius is
     animated only by the composited morph (passed in as values, never via
     vars on <html> — those restyle the whole document in WebKit); the stock
     fallback morph keeps square corners. */
  ${f} {
    overflow: hidden;
    animation-duration: ${i};
    animation-timing-function: ${j};
    animation-fill-mode: both;
    z-index: 2;
  }

  /* Hard-cut default (Trigger omits crossfade). Cover keeps same-image crops
     coherent; kill the UA dissolve and drive opacity from library vars. */
  ${g},
  ${h} {
    object-fit: cover;
    width: 100%;
    height: 100%;
    animation: none !important;
    mix-blend-mode: normal;
  }

  ${g} {
    opacity: var(${d.morphOldOpacity}, 1);
  }

  ${h} {
    opacity: var(${d.morphNewOpacity}, 0);
  }

  /* Dissolve path (Trigger crossfade): restore the UA fade, plus-lighter
     blend, fill so circular triggers don't balloon under cover. Re-timed to
     the preset vars so the dissolve runs on the morph's clock (the UA
     default would end at 250ms, mid-morph). Open uses the morph ease-out so
     the destination appears promptly while the group grows; close uses a
     modest ease-out (not the morph curve — that flashes a stretched trigger
     in the first frames, and a strong ease-in holds the item too long).
     Both phases share one complementary 1→0 / 0→1 pair on a shorter window
     so the outgoing snapshot is gone before the size settle (a face or +N
     overlay must not ghost until t=1). Do not delay one snapshot relative
     to the other — that leaves a window where opacities no longer sum to 1.

     Fill-mode both: the UA fades run with fill none, so a finished fade
     snaps the old snapshot back to its base opacity of 1 — and the
     composited group replacement can outlive the fades by a frame (its
     animations attach one style flush later), which painted a fully-opaque
     trigger snapshot blended over the item for that frame. Holding the end
     state closes the gap. */
  :root[${c}]${g},
  :root[${c}]${h} {
    object-fit: fill;
    mix-blend-mode: plus-lighter;
    animation: revert !important;
    animation-duration: ${m} !important;
    animation-timing-function: ${j} !important;
    animation-fill-mode: both !important;
    opacity: revert;
  }

  :root[${a}="closing"][${c}]${g},
  :root[${a}="closing"][${c}]${h} {
    animation-timing-function: ${k} !important;
  }
}
`}a.s(["createViewTransitionMorph",0,function(a){let b=(b,c)=>{let{scrollTriggerIntoView:e,triggerAt:g,resolveCloseTriggerIndex:h,triggerMorphElementsRef:i,activeItemElementRef:j,itemMorphElementsRef:k,destinationMorphElementRef:l,commitClose:m}=a(),n=document.documentElement,o=j.current,p=(0,ac.F)(o,k.current,l.current),q=g(h()),r=q?.element,s=r?(0,ac.p)(r,i.current):null,t=!!s&&!!p,u=!t||q?.standIn||ah(r?.dataset.crossfade,"closing"),v=t?ai(p):null,w=t?ai(s):null,x=al(n,"closing",{useCrossfade:u,preset:a().transitionPreset});if((0,f.f)()){let b=a().activeZoomRef.current;b&&b.getZoom()>1&&b.reset(!0)}let y=null;t&&(y=aj(p),am(p));let z=ae(()=>{y?.(),y=null,t&&an(p),(0,d.flushSync)(m);let a=(0,ad.g)(e,"onClose");a&&(0,ad.N)(r,a),t&&am(s)});t&&_(z,{from:v,to:w},s),z.finished.finally(()=>{c(),y?.(),y=null,t&&an(s),ao(n,x),a().closeGenRef.current===b&&a().onCloseComplete(r)})};return{open:async()=>{let{decodeMaxWait:b,onBeforeOpenRef:c,beforeOpenAbortRef:f,triggerAt:h,triggerMorphElementsRef:i,activeItemElementRef:j,itemMorphElementsRef:k,openingTriggerIndexRef:l,openingTriggerElementRef:m,closeGenRef:n,commitPrepare:o,commitReveal:p,commitAbortPrepare:q}=a(),r=document.documentElement,s=n.current,t=v("open"),u=new AbortController;f.current=u;let w=l.current,x=m.current??h(w)?.element,y=x?(0,ac.p)(x,i.current):null,z=ah(x?.dataset.crossfade,"opening"),A=y?ai(y):null;(0,d.flushSync)(o);let B=!1;if(b>0){let c=j.current,d=c?(0,ac.B)(c,k.current):null;if(function(a){if(!a)return null;let b="IMG"===a.tagName?a:a.querySelector("img");return b&&"decode"in b&&(!b.complete||!(b.naturalWidth>0))?b:null}(d)&&(await function(a,b=200){if(!a)return Promise.resolve();let c="IMG"===a.tagName?a:a.querySelector("img");return c&&"decode"in c&&(!c.complete||!(c.naturalWidth>0))?new Promise(a=>{let d=!1,e=()=>{d||(d=!0,a())};c.decode().then(e,e),setTimeout(e,b)}):Promise.resolve()}(d,b),B=!0,a().closeGenRef.current!==s)){f.current===u&&(f.current=null),t();return}}let C=c.current;if(C){let b=j.current,c=(0,ac.F)(b,k.current,a().destinationMorphElementRef.current);try{await C({destination:c,signal:u.signal}),B=!0}catch{f.current===u&&(f.current=null),a().closeGenRef.current===s&&(0,d.flushSync)(q),t();return}if(f.current===u&&(f.current=null),a().closeGenRef.current!==s)return void t();if(u.signal.aborted){(0,d.flushSync)(q),t();return}}else f.current===u&&(f.current=null);if(!("u">typeof navigator&&/jsdom/i.test(navigator.userAgent))&&(0,e.f)()&&(await ("u">typeof navigator&&/jsdom/i.test(navigator.userAgent)?Promise.resolve():new Promise(a=>{let b=performance.now(),c=ag(af()),d=0,e=()=>{let f=af(),g=ag(f),h=null==f.vvH||1>=Math.abs(f.innerH-f.vvH),i=performance.now()-b;(g===c&&h?d+=1:(c=g,d=0),d>=8||i>=1e3&&h||i>=1500)?a():requestAnimationFrame(e)};requestAnimationFrame(e)})),B=!0,a().closeGenRef.current!==s)||(0,g.h)()&&(await (0,g.c)(B?1:2),a().closeGenRef.current!==s))return void t();let D=j.current,E=(0,ac.F)(D,k.current,a().destinationMorphElementRef.current),F=!!y&&function(a){if(!a)return!1;let b=a.getBoundingClientRect();return b.width>0&&b.height>0}(E),G=F?ai(E):null,H=al(r,"opening",{useCrossfade:!F||z,preset:a().transitionPreset});F&&am(y);let I=null,J=ae(()=>{F&&an(y),(0,d.flushSync)(p);let b=j.current;if(F){let c=(0,ac.F)(b,k.current,a().destinationMorphElementRef.current);c&&(am(c),I=aj(c))}b&&b.setAttribute("data-skip-fade","")});F&&_(J,{from:A,to:G},y),J.finished.finally(()=>{if(t(),I?.(),I=null,a().closeGenRef.current!==s)return;let b=a(),c=b.activeItemElementRef.current,d=(0,ac.F)(c,b.itemMorphElementsRef.current,b.destinationMorphElementRef.current);d&&an(d),ao(r,H),b.scrollTriggerOnOpenComplete(),b.onOpenComplete()})},close:()=>{let c=a().closeGenRef.current,d=v("close");(0,g.h)()?requestAnimationFrame(()=>{a().closeGenRef.current!==c?d():b(c,d)}):b(c,d)}}},"ensureVtStructuralStyles",0,function(){(0,D.f)("data-ramka-lightbox-vt-styles",ap,!0)},"waitForStableTrigger",0,function(a,b,c){let d=0,e=0,f=null,g=()=>{if(b.aborted)return;d+=1;let h=a()?.getBoundingClientRect();(h&&(e=f&&h.top===f.top&&h.left===f.left&&h.width===f.width&&h.height===f.height?e+1:0,f=h),e>=2||d>=8)?c():requestAnimationFrame(g)};requestAnimationFrame(g)}],42640)}]);