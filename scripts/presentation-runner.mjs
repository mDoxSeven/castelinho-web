import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir,readFile,writeFile,appendFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {createServer} from 'node:net';
import {createRequire} from 'node:module';
import {launchQuickTunnel} from './quick-tunnel.mjs';
import {runMigrations} from './sqlite.mjs';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const require=createRequire(import.meta.url);
process.chdir(root);
const output=join(root,'outputs');await mkdir(output,{recursive:true});
if(!existsSync(join(root,process.env.CASTELINHO_DIST_DIR||'.next','BUILD_ID')))throw Error('Execute npm install e npm run build antes da apresentação.');
const cloudflared=process.env.CLOUDFLARED_PATH||(process.platform==='win32'?'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe':'cloudflared');
const localOnly=process.argv.includes('--local');
let port;
for(let candidate=3035;candidate<=3045;candidate++){
  const available=await new Promise((resolve,reject)=>{const probe=createServer();probe.once('error',error=>error.code==='EADDRINUSE'?resolve(false):reject(error));probe.listen(candidate,'127.0.0.1',()=>probe.close(()=>resolve(true)));});
  if(available){port=candidate;break;}
}
if(!port)throw Error('As portas 3035 a 3045 estão ocupadas. Encerre uma apresentação anterior antes de abrir outra.');
const localUrl='http://127.0.0.1:'+port;
if(port!==3035)console.log('A porta 3035 está ocupada. Esta apresentação usará a porta '+port+'.');
const privateFile=join(output,'presentation-environment.json');
const saved=await readFile(privateFile,'utf8').then(JSON.parse).catch(()=>({}));
const secret=saved.BETTER_AUTH_SECRET?.length>=32?saved.BETTER_AUTH_SECRET:randomBytes(32).toString('hex');
let tunnel,server,stopping=false,finishStop;
const stopRequested=new Promise(resolve=>{finishStop=resolve;});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{stopping=true;finishStop();});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function stop(child){
  if(!child?.pid||child.exitCode!==null||child.signalCode!==null)return;
  if(process.platform==='win32')await new Promise(resolve=>{const kill=spawn('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});kill.once('exit',code=>{if(code!==0)child.kill();resolve();});kill.once('error',()=>{child.kill();resolve();});});
  else child.kill('SIGTERM');
}
function ended(child){return new Promise(resolve=>{child.once('error',error=>resolve(error.message));child.once('exit',code=>resolve('Servidor encerrado ('+code+').'));});}
function record(stream,path,onText){let queue=Promise.resolve();stream?.on('data',buffer=>{const text=buffer.toString();queue=queue.then(()=>appendFile(path,text)).catch(()=>{});onText?.(text);});}
async function verifyHttp(url,attempts){
  for(let i=0;i<attempts&&!stopping;i++){
    try{const response=await fetch(url,{signal:AbortSignal.timeout(3000)});await response.body?.cancel();if(response.ok)return true;}
    catch(error){if(['EACCES','EPERM','ENOTFOUND'].includes(error.cause?.code))return false;}
    await delay(500);
  }
  return false;
}
async function session(){
  let url=localUrl,publicUrl=null,tunnelRun=null;
  if(!localOnly){
    console.log('Solicitando link temporário ao Cloudflare…');let queue=Promise.resolve();
    tunnelRun=launchQuickTunnel({executable:cloudflared,origin:localUrl,cwd:root,onOutput:text=>{queue=queue.then(()=>appendFile(join(output,'presentation-supervisor-tunnel.log'),text)).catch(()=>{});}});
    tunnel=tunnelRun.child;
    try{publicUrl=await Promise.race([tunnelRun.url,stopRequested.then(()=>null)]);if(stopping)return;url=publicUrl;}
    catch(error){console.error('Túnel indisponível: '+error.message);console.log('O site será iniciado em modo local. Nenhum link público foi criado.');await stop(tunnel);tunnel=null;tunnelRun=null;}
  }
  if(stopping)return;
  const settings={CASTELINHO_PREVIEW:'1',APP_URL:url,HOST:'127.0.0.1',PORT:String(port),BETTER_AUTH_SECRET:secret,DATABASE_PATH:join(output,'presentation-data','castelinho.sqlite'),NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',TRUST_PROXY:publicUrl?'1':'0',GOOGLE_CLIENT_ID:'',GOOGLE_CLIENT_SECRET:'',RESEND_API_KEY:'',CUSTOMER_EMAIL_FROM:'',MP_ACCESS_TOKEN:'',MP_WEBHOOK_SECRET:''};
  await writeFile(privateFile,JSON.stringify(settings));
  Object.assign(process.env,settings);runMigrations();
  server=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'start','--hostname','127.0.0.1','--port',String(port)],{cwd:root,env:{...process.env,...settings},windowsHide:true,stdio:['ignore','pipe','pipe']});
  const serverEnded=ended(server);let resolveReady,serverText='';
  const processReady=new Promise(resolve=>{resolveReady=resolve;});
  record(server.stdout,join(output,'presentation-supervisor-server.log'),text=>{serverText=(serverText+text).slice(-4000);if(/Ready in/i.test(serverText))resolveReady('process');});
  record(server.stderr,join(output,'presentation-supervisor-server.log'));
  let timer;
  const ready=await Promise.race([
    processReady,verifyHttp(localUrl+'/api/store',20).then(ok=>ok?'http':processReady),
    serverEnded.then(reason=>{throw Error(reason);}),stopRequested.then(()=>'stopped'),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('O servidor local não iniciou em 30 segundos. Confira outputs/presentation-supervisor-server.log.')),30000);}),
  ]).finally(()=>clearTimeout(timer));
  if(ready==='stopped')return;
  const publicVerified=publicUrl?await verifyHttp(publicUrl+'/api/store',8):false;
  await writeFile(join(output,'presentation-current.json'),JSON.stringify({url,localUrl,publicUrl,mode:publicUrl?'public':'local',publicVerified,localVerified:ready==='http',port,supervisorPid:process.pid,serverPid:server.pid,tunnelPid:tunnel?.pid||null,startedAt:new Date().toISOString()}));
  for(const [name,target]of [['ABRIR-SITE',url],['ABRIR-ADMIN',url+'/admin'],['ABRIR-LOCAL',localUrl]])await writeFile(join(output,name+'.url'),'[InternetShortcut]\r\nURL='+target+'\r\n');
  console.log('\n'+(publicVerified?'APRESENTAÇÃO PÚBLICA VERIFICADA':publicUrl?'TÚNEL CRIADO; VERIFICAÇÃO PÚBLICA PENDENTE':'SITE INICIADO EM MODO LOCAL'));
  console.log('Site:  '+url+'\nAdmin: '+url+'/admin');
  if(publicUrl)console.log('Endereço local: '+localUrl);
  if(ready!=='http')console.log('O servidor informou que está pronto; a consulta HTTP não pôde ser confirmada neste ambiente.');
  console.log('Mantenha esta janela e o computador ligados. Ctrl+C encerra a apresentação.');
  console.log('É usada a base separada de apresentação. Nenhum administrador, cliente ou pedido é criado automaticamente.');
  const reason=await Promise.race([serverEnded,...(tunnelRun?[tunnelRun.closed]:[]),stopRequested]);
  if(!stopping)throw Error(String(reason));
}
console.log('Preparando a apresentação da Castelinho…');let failures=0;
while(!stopping){
  try{await session();}catch(error){console.error(error.message);failures++;}
  finally{await stop(server);await stop(tunnel);server=null;tunnel=null;}
  if(stopping)break;
  if(failures>=3){console.error('Não foi possível iniciar o site. Confira os logs em outputs.');process.exitCode=1;break;}
  console.log('Tentando restabelecer a apresentação em 5 segundos.');await Promise.race([delay(5000),stopRequested]);
}
