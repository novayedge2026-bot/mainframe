import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import http from 'node:http';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function getJSON(path){return new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:9223,path},(r)=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)));}).on('error',rej);});}
const chrome = spawn('google-chrome',['--headless=new','--remote-debugging-port=9223','--user-data-dir=/tmp/chrome-scrub','--no-first-run','--no-sandbox','--hide-scrollbars','--window-size=1440,900','about:blank'],{stdio:['ignore','ignore','pipe']});
let wsUrl;
for(let i=0;i<60;i++){try{const v=await getJSON('/json/version');wsUrl=v.webSocketDebuggerUrl;break;}catch{await sleep(250);} }
const list = await getJSON('/json/list'); const t = list.find(x=>x.type==='page');
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const pend=new Map();
ws.onmessage=(ev)=>{const m=JSON.parse(ev.data); if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.rej(new Error(JSON.stringify(m.error))):p.res(m.result);}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;pend.set(i,{res,rej});ws.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pend.has(i)){pend.delete(i);rej(new Error('timeout '+method));}},20000);});
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
await send('Page.navigate',{url:'http://127.0.0.1:4174/'});
await sleep(3500);
const ev = async (e)=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});return r.exceptionDetails?{err:r.exceptionDetails.text}:r.result.value;};
const out = {};
out.before = await ev(`(()=>{const v=document.querySelector('video');return {t:v.currentTime, d:v.duration, rs:v.readyState};})()`);
await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:200,y:500,button:'none'});
for(let x=200;x<=1200;x+=50){ await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y:500,button:'none'}); await sleep(40); }
await sleep(1200);
out.afterForward = await ev(`document.querySelector('video').currentTime`);
const {data} = await send('Page.captureScreenshot',{format:'png'});
writeFileSync('/downloads/mainframe-1440-scrub-forward.png', Buffer.from(data,'base64'));
for(let x=1200;x>=400;x-=50){ await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y:500,button:'none'}); await sleep(40); }
await sleep(1200);
out.afterBack = await ev(`document.querySelector('video').currentTime`);
// copy button test
out.clipboard = await ev(`(async()=>{ try { await navigator.clipboard.writeText('hello@mainframe.co'); const r = await navigator.clipboard.readText(); return {ok:true, read:r}; } catch(e){ return {ok:false, err:String(e)}; } })()`);
console.log(JSON.stringify(out,null,2));
chrome.kill('SIGKILL'); process.exit(0);
