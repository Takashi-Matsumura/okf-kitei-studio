import {spawn,execFileSync as x} from 'node:child_process';import fs from 'node:fs';import {once} from 'node:events';import path from 'node:path';
import script from './script.mjs';
const VV='http://127.0.0.1:50021',SPEAKER=2; // 四国めたん（ノーマル）
async function tts(text){
 const q=await fetch(`${VV}/audio_query?speaker=${SPEAKER}&text=${encodeURIComponent(text)}`,{method:'POST'});if(!q.ok)throw Error('audio_query '+q.status);
 const query={...await q.json(),speedScale:1.05,prePhonemeLength:0,postPhonemeLength:.1,outputSamplingRate:24000};
 const w=await fetch(`${VV}/synthesis?speaker=${SPEAKER}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(query)});if(!w.ok)throw Error('synthesis '+w.status);
 return Buffer.from(await w.arrayBuffer())}
const FPS=30,TR=18,stills=process.argv[2]==='stills',dir=import.meta.dirname;
for(const d of ['audio','stills','chrome'])fs.mkdirSync(path.join(dir,d),{recursive:true});
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port=0','--hide-scrollbars','--no-first-run','--user-data-dir='+dir+'/chrome','--window-size=1920,1080','file://'+dir+'/stage.html'],{stdio:['ignore','ignore','pipe']});
try{
 const port=await new Promise((ok,no)=>{let b='';chrome.stderr.on('data',d=>{b+=d;const m=b.match(/127\.0\.0\.1:(\d+)/);if(m)ok(m[1])});setTimeout(()=>no(Error('chrome timeout '+b)),20000).unref()});
 let page;for(let i=0;i<40&&!page;i++){page=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t=>t.url.endsWith('stage.html'));if(!page)await new Promise(r=>setTimeout(r,250))}
 const ws=new WebSocket(page.webSocketDebuggerUrl);await once(ws,'open');let n=0;const wait=new Map();
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){wait.get(m.id)(m);wait.delete(m.id)}};
 const send=(method,params={})=>new Promise((ok,no)=>{const id=++n;wait.set(id,m=>m.error?no(Error(JSON.stringify(m.error))):ok(m.result));ws.send(JSON.stringify({id,method,params}))});
 const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value};
 const shot=async()=>Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64');
 await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});await new Promise(r=>setTimeout(r,600));
 if(stills){for(const [id,steps] of script){await ev(`show('${id}',${steps.length},1,${JSON.stringify(steps.at(-1)[0])})`);for(const w of await ev(`check('${id}')`))console.log(w);fs.writeFileSync(`${dir}/stills/${id}.png`,await shot())}}
 else{
  const wavs=[];let total=0;const plan=[];
  for(const [id,steps] of script)for(const [i,[cap,say]] of steps.entries()){
   const k=`${dir}/audio/${id}-${i+1}`;fs.writeFileSync(k+'.src.wav',await tts(say??cap));
   const len=+x('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',k+'.src.wav']);
   if(!(len>.5))throw Error('音声が空: '+k);
   const frames=Math.ceil((len+.35+(i===steps.length-1?1:.45))*FPS);
   x('ffmpeg',['-y','-v','error','-i',k+'.src.wav','-af','adelay=350:all=1,apad','-ar','48000','-ac','1','-t',String(frames/FPS),k+'.wav']);
   wavs.push(k+'.wav');plan.push({id,step:i+1,cap,frames});total+=frames}
  fs.writeFileSync(dir+'/audio/list.txt',wavs.map(w=>`file '${w}'`).join('\n'));
  x('ffmpeg',['-y','-v','error','-f','concat','-safe','0','-i',dir+'/audio/list.txt','-c','copy',dir+'/voice.wav']);
  console.log('秒数',(total/FPS).toFixed(1));
  const ff=spawn('ffmpeg',['-y','-v','error','-f','image2pipe','-framerate',String(FPS),'-c:v','png','-i','-','-i',dir+'/voice.wav','-c:v','libx264','-preset','medium','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-af','loudnorm=I=-16:TP=-1.5','-ar','48000','-movflags','+faststart',dir+'/okf-kitei.mp4'],{stdio:['pipe','inherit','inherit']});
  const put=async b=>{if(!ff.stdin.write(b))await once(ff.stdin,'drain')};
  for(const s of plan){let b;for(let f=0;f<s.frames;f++){if(f<=TR){await ev(`show('${s.id}',${s.step},${f/TR},${JSON.stringify(s.cap)})`);b=await shot()}await put(b)}}
  ff.stdin.end();const [code]=await once(ff,'close');if(code)throw Error('ffmpeg '+code)}
 ws.close();
}finally{chrome.kill()}
