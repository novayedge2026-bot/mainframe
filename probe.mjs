import { spawn } from 'node:child_process';
import http from 'node:http';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
function getJSON(p){return new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:9225,path:p},(r)=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)));}).on('error',rej);});}
const chrome=spawn('google-chrome',['--headless=new','--remote-debugging-port=9225','--user-data-dir=/tmp/chrome-probe','--no-first-run','--no-sandbox','--hide-scrollbars','--window-size=1440,900','about:blank'],{stdio:['ignore','ignore','pipe']});
for(let i=0;i<60;i++){try{await getJSON('/json/version');break;}catch{await sleep(250);}}
const list=await getJSON('/json/list'); const t=list.find(x=>x.type==='page');
const ws=new WebSocket(t.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const pend=new Map();
ws.onmessage=(e)=>{const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.rej(new Error(JSON.stringify(m.error))):p.res(m.result);}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;pend.set(i,{res,rej});ws.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pend.has(i)){pend.delete(i);rej(new Error('timeout'));}},20000);});
await send('Page.enable'); await send('Runtime.enable');
await send('Page.navigate',{url:'http://127.0.0.1:4174/'});
await sleep(4000);
const ev=async(e)=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});return r.exceptionDetails?{err:r.exceptionDetails.text, det: r.exceptionDetails}:r.result.value;};
console.log(JSON.stringify(await ev(`(async()=>{
  const v=document.querySelector('video');
  const out={};
  window.__mm=0; window.addEventListener('mousemove',()=>window.__mm++);
  window.dispatchEvent(new MouseEvent('mousemove',{clientX:100,clientY:500}));
  out.mmCount=window.__mm;
  out.buffered = v.buffered.length ? [[v.buffered.start(0), v.buffered.end(0)]] : [];
  out.seekable = v.seekable.length ? [[v.seekable.start(0), v.seekable.end(0)]] : [];
  v.currentTime = 2;
  await new Promise(r=>setTimeout(r,600));
  out.afterDirectSeek = v.currentTime;
  return out;
})()`),null,2));
chrome.kill('SIGKILL'); process.exit(0);
