import { spawn } from 'node:child_process';
import http from 'node:http';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
function getJSON(p){return new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:9227,path:p},(r)=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)));}).on('error',rej);});}
const chrome=spawn('google-chrome',['--headless=new','--remote-debugging-port=9227','--user-data-dir=/tmp/chrome-p2','--no-first-run','--no-sandbox','about:blank'],{stdio:['ignore','ignore','pipe']});
for(let i=0;i<60;i++){try{await getJSON('/json/version');break;}catch{await sleep(250);}}
const list=await getJSON('/json/list'); const t=list.find(x=>x.type==='page');
const ws=new WebSocket(t.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const pend=new Map(); const logs=[];
ws.onmessage=(e)=>{const m=JSON.parse(e.data);
  if(m.method==='Log.entryAdded') logs.push('LOG '+m.params.entry.level+': '+m.params.entry.text+' '+(m.params.entry.url||''));
  if(m.method==='Runtime.exceptionThrown') logs.push('EXC '+JSON.stringify(m.params.exceptionDetails.exception&&m.params.exceptionDetails.exception.description||m.params.exceptionDetails.text));
  if(m.method==='Network.loadingFailed') logs.push('FAIL '+m.params.errorText+' '+(m.params.blockedReason||''));
  if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.rej(new Error(JSON.stringify(m.error))):p.res(m.result);}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;pend.set(i,{res,rej});ws.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pend.has(i)){pend.delete(i);rej(new Error('timeout '+method));}},25000);});
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable');
await send('Page.navigate',{url:'http://127.0.0.1:4180/mainframe/'});
await sleep(4000);
const ev=async(e)=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});return r.exceptionDetails?{err:r.exceptionDetails.text, det:r.exceptionDetails}:r.result.value;};
console.log(JSON.stringify({body: await ev(`document.body.innerHTML.slice(0,400)`), url: await ev(`location.href`), logs}, null, 2));
chrome.kill('SIGKILL'); process.exit(0);
