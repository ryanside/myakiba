import { EXTENSION_MIN_BROWSER_VERSION } from "@myakiba/contracts/shared/extension-browsers";
import { SITE_ORIGINS } from "../../src/lib/page-tags";

export const FIRST_SCRIPT = `(function(){try{document.documentElement.toggleAttribute("data-reduce-motion",localStorage.getItem("appearance:reduceMotion")==="true")}catch(e){}var a=navigator.userAgent,v=/(Chrome|Firefox)\\/(\\d+)/.exec(a);document.documentElement.dataset.firstView=${JSON.stringify(SITE_ORIGINS)}.includes(location.origin)&&v&&v[2]>=${EXTENSION_MIN_BROWSER_VERSION}&&!/Mobile|iPhone|iPod|iPad|Tablet|Android/.test(a)?v[1]:"other";["Inter First","Orbitron First"].forEach(function(f){document.fonts.load("500 16px '"+f+"'")})})()`;

type Themed = { readonly dark: string; readonly light: string };

export const inOrder = (first: readonly string[], shelf: Themed, strip: Themed) =>
  `(function(){var d=document,w=innerWidth,dark=d.documentElement.classList.contains("dark"),first=${JSON.stringify(first)};
if(w<1024)first.push(w<768?(dark?"${shelf.dark}":"${shelf.light}"):(dark?"${strip.dark}":"${strip.light}"));
function add(id){var part=d.getElementById(id).content,links=[].slice.call(part.children);var all=links.map(ended);d.head.append(part);return Promise.all(all)}
function ended(e){return new Promise(function(done){e.onload=e.onerror=done})}
function painted(){return new Promise(function(done){new PerformanceObserver(function(){requestAnimationFrame(function(){requestAnimationFrame(done)})}).observe({type:"paint",buffered:true})})}
window.homePictures=Promise.race([Promise.all(first.map(function(src){var i=new Image,end=ended(i);i.fetchPriority="high";i.src=src;return end})).then(painted).catch(function(){}),new Promise(function(done){setTimeout(done,2000)})]);
window.homePictures.then(function(){return add("home-code")}).then(function(){add("home-extras")})})()`.replaceAll(
    "\n",
    "",
  );

/** Stands after the stylesheets, which hold it up, so the page is styled when React takes it over. */
export const START = `window.homePictures.then(function(){document.head.append(document.getElementById("home-start").content)})`;
