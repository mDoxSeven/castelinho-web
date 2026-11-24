import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir,readFile,writeFile,appendFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {createServer} from 'node:net';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
process.chdir(root);
const output=join(root,'outputs');
await mkdir(output,{recursive:true});
if(!existsSync(join(root,'.next','BUILD_ID')))throw Error('Execute npm install e npm run build antes da apresentação.');
const cloudflared=process.env.CLOUDFLARED_PATH||(process.platform==='win32'?'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe':'cloudflared');
const port=3035;
await new Promise((resolve,reject)=>{const probe=createServer();probe.once('error',()=>reject(Error('A porta 3035 já está em uso. Encerre a apresentação anterior antes de abrir outra.')));probe.listen(port,'127.0.0.1',()=>probe.close(resolve));});
const privateFile=join(output,'presentation-environment.json');
const saved=await readFile(privateFile,'utf8').then(JSON.parse).catch(()=>({}));
const secret=saved.BETTER_AUTH_SECRET?.length>=32?saved.BETTER_AUTH_SECRET:randomBytes(32).toString('hex');
let tunnel,server,stopping=false;
let finishStop;
const stopRequested=new Promise(resolve=>{finishStop=resolve;});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{stopping=true;finishStop();});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function stop(child){
  if(!child?.pid||child.exitCode!==null||child.signalCode!==null)return;
  if(process.platform==='win32')await new Promise(resolve=>{const p=spawn('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});p.once('exit',resolve);p.once('error',resolve);});
  else child.kill('SIGTERM');
}
function ended(child){return new Promise(resolve=>{child.once('error',error=>resolve(error.message));child.once('exit',code=>resolve('processo encerrado ('+code+')'));});}
function record(stream,path,onText){let queue=Promise.resolve();stream.on('data',buffer=>{const text=buffer.toString();queue=queue.then(()=>appendFile(path,text)).catch(()=>{});onText?.(text);});}
async function waitForHttp(url,attempts,required=true){
  for(let i=0;i<attempts&&!stopping;i++){
    try{const response=await fetch(url,{signal:AbortSignal.timeout(4000)});await response.body?.cancel();if(response.ok)return true;}catch{}
    await delay(500);
  }
  if(required)throw Error('O endereço ainda não respondeu: '+url);
  return false;
}
async function session(){
  let publicVerified=false;
  let resolveUrl,rejectUrl,buffer='';
  const urlReady=new Promise((resolve,reject)=>{resolveUrl=resolve;rejectUrl=reject;});
  tunnel=spawn(cloudflared,['tunnel','--url','http://127.0.0.1:'+port,'--protocol','http2','--no-autoupdate'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']});
  const tunnelEnded=ended(tunnel);
  tunnelEnded.then(reason=>rejectUrl(Error('Túnel: '+reason)));
  const receive=text=>{buffer=(buffer+text).slice(-16000);const found=buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);if(found)resolveUrl(found[0]);};
  const log=join(output,'presentation-supervisor-tunnel.log');
  record(tunnel.stdout,log,receive);record(tunnel.stderr,log,receive);
  let timeout;
  const url=await Promise.race([urlReady,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('O túnel não forneceu um endereço em 45 segundos.')),45000);})]).finally(()=>clearTimeout(timeout));
  const settings={APP_URL:url,HOST:'127.0.0.1',PORT:String(port),BETTER_AUTH_SECRET:secret,DATABASE_PATH:join(output,'presentation-data','castelinho.sqlite'),NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',TRUST_PROXY:'1',GOOGLE_CLIENT_ID:'',GOOGLE_CLIENT_SECRET:'',RESEND_API_KEY:'',CUSTOMER_EMAIL_FROM:'',MP_ACCESS_TOKEN:'',MP_WEBHOOK_SECRET:''};
  const environment={...process.env,...settings};
  await writeFile(privateFile,JSON.stringify(settings));
  server=spawn(process.execPath,['scripts/start.mjs','start'],{cwd:root,env:environment,windowsHide:true,stdio:['ignore','pipe','pipe']});
  const serverEnded=ended(server);
  const serverLog=join(output,'presentation-supervisor-server.log');
  record(server.stdout,serverLog);record(server.stderr,serverLog);
  await Promise.race([
    (async()=>{await waitForHttp('http://127.0.0.1:'+port+'/api/store',20);publicVerified=await waitForHttp(url+'/api/store',60,false);})(),
    tunnelEnded.then(reason=>{throw Error(reason);}),
    serverEnded.then(reason=>{throw Error(reason);})
  ]);
  await writeFile(join(output,'presentation-current.json'),JSON.stringify({url,port,supervisorPid:process.pid,serverPid:server.pid,tunnelPid:tunnel.pid,startedAt:new Date().toISOString()}));
  await writeFile(join(output,'ABRIR-SITE.url'),'[InternetShortcut]\r\nURL='+url+'\r\n');
  await writeFile(join(output,'ABRIR-ADMIN.url'),'[InternetShortcut]\r\nURL='+url+'/admin\r\n');
  console.log('\n'+(publicVerified?'APRESENTAÇÃO PRONTA':'SITE LOCAL PRONTO; AGUARDANDO RESOLUÇÃO DO LINK PÚBLICO')+'\nSite:  '+url+'\nAdmin: '+url+'/admin\n');
  console.log('Mantenha esta janela e o computador ligados. Ctrl+C encerra a apresentação.');
  console.log('Base separada: os clientes e pedidos da instalação normal não são alterados.');
  console.log('O administrador precisa estar cadastrado nessa base; nenhum acesso é criado automaticamente.');
  const result=await Promise.race([tunnelEnded,serverEnded,stopRequested]);
  if(!stopping)throw Error(String(result));
}
console.log('Preparando site e túnel da Castelinho…');
let failures=0;
while(!stopping){
  try{await session();}catch(error){console.error(error.message);failures++;}
  finally{await stop(server);await stop(tunnel);server=null;tunnel=null;}
  if(stopping)break;
  if(failures>=5){console.error('Não foi possível manter a apresentação. Confira os logs na pasta outputs e tente novamente.');process.exitCode=1;break;}
  console.log('Reiniciando os processos em 5 segundos. O endereço público pode mudar.');
  await Promise.race([delay(5000),stopRequested]);
}
