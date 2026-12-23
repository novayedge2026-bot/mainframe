import { spawn } from 'node:child_process';
import http from 'node:http';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function getJSON(path){return new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:9222,path},(r)=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)));}).on('error',rej);});}
const chrome = spawn('google-chrome',['--headless=new','--remote-debugging-port=9222','--user-data-dir=/tmp/chrome-diag','--no-first-run','--no-sandbox','--hide-scrollbars','about:blank'],{stdio:['ignore','ignore','pipe']});
let wsUrl;
for(let i=0;i<60;i++){try{const v=await getJSON('/json/version');wsUrl=v.webSocketDebuggerUrl;break;}catch{await sleep(250);} }
const list = await getJSON('/json/list');
const t = list.find(x=>x.type==='page');
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise(r=>ws.onopen=r);
let id=0; const pend=new Map();
ws.onmessage=(ev)=>{const m=JSON.parse(ev.data); if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.rej(new Error(JSON.stringify(m.error))):p.res(m.result);}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;pend.set(i,{res,rej});ws.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pend.has(i)){pend.delete(i);rej(new Error('timeout '+method));}},20000);});
await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
const ev = async (e)=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});return r.exceptionDetails? {err:r.exceptionDetails.text}: r.result.value;};
await send('Page.navigate',{url:'http://127.0.0.1:4173/'});
await sleep(4000);
console.log(JSON.stringify(await ev(`(async () => {
  const v = document.querySelector('video');
  const out = { canPlayH264: v.canPlayType('video/mp4; codecs="avc1.42E01E"'), canPlayAny: v.canPlayType('video/mp4'), networkState: v.networkState, readyState: v.readyState, error: v.error ? {code:v.error.code, message:v.error.message} : null, src: v.currentSrc, preload: v.preload, muted: v.muted };
  try {
    const r = await fetch(v.src, { headers: { Range: 'bytes=0-1023' } });
    out.fetchStatus = r.status;
    out.fetchLen = (await r.arrayBuffer()).byteLength;
  } catch (e) { out.fetchError = String(e); }
  return out;
})()`), null, 2));
chrome.kill('SIGKILL'); process.exit(0);
