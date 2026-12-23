import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import http from 'node:http';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
function getJSON(p){return new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:9226,path:p},(r)=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)));}).on('error',rej);});}
const chrome=spawn('google-chrome',['--headless=new','--remote-debugging-port=9226','--user-data-dir=/tmp/chrome-v3','--no-first-run','--no-sandbox','--hide-scrollbars','--window-size=1440,900','about:blank'],{stdio:['ignore','ignore','pipe']});
for(let i=0;i<60;i++){try{await getJSON('/json/version');break;}catch{await sleep(250);}}
const list=await getJSON('/json/list'); const t=list.find(x=>x.type==='page');
const ws=new WebSocket(t.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const pend=new Map();
ws.onmessage=(e)=>{const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.rej(new Error(JSON.stringify(m.error))):p.res(m.result);}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;pend.set(i,{res,rej});ws.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pend.has(i)){pend.delete(i);rej(new Error('timeout '+method));}},25000);});
await send('Page.enable'); await send('Runtime.enable');
try{ await send('Browser.grantPermissions',{origin:'http://127.0.0.1:4180',permissions:['clipboardReadWrite','clipboardSanitizedWrite']}); }catch(e){}
const ev=async(e)=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true,userGesture:true});return r.exceptionDetails?{err:r.exceptionDetails.text}:r.result.value;};
const shot=async(name)=>{const {data}=await send('Page.captureScreenshot',{format:'png'});writeFileSync('/downloads/'+name+'.png',Buffer.from(data,'base64'));return '/downloads/'+name+'.png';};
const URL='http://127.0.0.1:4180/mainframe/';
const out={};

// desktop
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
await send('Page.navigate',{url:URL}); await sleep(4500);
out.desktop = await ev(`(()=>{const v=document.querySelector('video');const s=[...v.querySelectorAll('source')].map(x=>({src:x.getAttribute('src'),type:x.type}));
 return {currentSrc:v.currentSrc, sources:s, readyState:v.readyState, duration:v.duration, videoWidth:v.videoWidth, paused:v.paused, bodyFont:getComputedStyle(document.body).fontFamily, logoFont:getComputedStyle(document.querySelector('header span')).fontFamily, fontBody:document.fonts.check('16px HelveticaNowDisplayW01-Rg'), fontHead:document.fonts.check('16px HelveticaNowDisplay-Medium'), fonts:[...document.fonts].map(f=>f.family+':'+f.status), nav:[...document.querySelectorAll('header nav a')].map(a=>a.textContent), cta:document.querySelector('header > a').textContent, pills:[...document.querySelectorAll('section button')].map(b=>b.textContent.trim()), h1:document.querySelectorAll('section p')[1].textContent, labelBlur:getComputedStyle(document.querySelector('section p')).filter, vh:innerHeight};})()`);
out.desktopShot = await shot('gh-1440-done');
// scrub forward
await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:200,y:500,button:'none'});
for(let x=200;x<=1200;x+=50){await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y:500,button:'none'});await sleep(35);}
await sleep(1200);
out.afterForward = await ev(`document.querySelector('video').currentTime`);
out.scrubShot = await shot('gh-1440-scrubbed');
for(let x=1200;x>=400;x-=50){await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y:500,button:'none'});await sleep(35);}
await sleep(1200);
out.afterBack = await ev(`document.querySelector('video').currentTime`);
// copy button
out.copy = await ev(`(async()=>{const b=[...document.querySelectorAll('section button')].pop(); b.click(); await new Promise(r=>setTimeout(r,250)); try{return await navigator.clipboard.readText();}catch(e){return 'read blocked '+String(e);}})()`);
// mobile
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
await send('Page.navigate',{url:URL}); await sleep(1200);
out.mobileTyping = await shot('gh-390-typing');
await sleep(4000);
out.mobileDone = await shot('gh-390-done');
await ev(`document.querySelector('button[aria-label="Toggle menu"]').click()`); await sleep(600);
out.mobileMenu = await shot('gh-390-menu-open');
out.mobileState = await ev(`(()=>{const v=document.querySelector('video');return {readyState:v.readyState,duration:v.duration,currentSrc:v.currentSrc};})()`);
console.log(JSON.stringify(out,null,2));
chrome.kill('SIGKILL'); process.exit(0);
