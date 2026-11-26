import {spawn as spawnProcess} from 'node:child_process';

export function tunnelErrorDetails(message){
  if(/no such host|ENOTFOUND|EAI_AGAIN|lookup .*failed/i.test(message))return 'Não foi possível consultar o DNS do Cloudflare. A conexão de rede pode estar bloqueada neste ambiente.';
  if(/EACCES|EPERM|access.*denied|acesso.*negado|forbidden/i.test(message))return 'O sistema negou acesso à rede ou ao programa do túnel.';
  if(/ENOENT|cannot find|não.*encontr/i.test(message))return 'Cloudflare Tunnel não encontrado. Confira a instalação ou a variável CLOUDFLARED_PATH.';
  return message;
}

export function launchQuickTunnel({executable,origin,cwd,onOutput=()=>{},timeoutMs=45000,spawn=spawnProcess}){
  const child=spawn(executable,['tunnel','--url',origin,'--protocol','http2','--no-autoupdate'],{cwd,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let buffer='',settled=false,timer,resolveUrl,rejectUrl;
  const url=new Promise((resolve,reject)=>{resolveUrl=resolve;rejectUrl=reject;});
  const fail=message=>{
    if(settled)return;
    settled=true;clearTimeout(timer);
    const detail=buffer.trim().split(/\r?\n/).findLast(line=>/failed|error|ERR|fatal/i.test(line))||message;
    rejectUrl(new Error(tunnelErrorDetails(detail)));
  };
  const closed=new Promise(resolve=>{
    child.once('error',error=>{fail(error.code+': '+error.message);resolve(error.message);});
    child.once('exit',code=>{fail('O túnel encerrou com código '+code+'.');resolve('O túnel encerrou com código '+code+'.');});
  });
  const receive=chunk=>{
    const text=chunk.toString();buffer=(buffer+text).slice(-16000);onOutput(text);
    if(settled)return;
    for(const line of buffer.split(/\r?\n/)){
      if(/failed|error|\bERR\b|fatal/i.test(line))continue;
      const match=line.match(/https:\/\/([a-z0-9-]+)\.trycloudflare\.com\b/);
      if(match&&!['api','www'].includes(match[1])){settled=true;clearTimeout(timer);resolveUrl(match[0]);break;}
    }
  };
  child.stdout?.on('data',receive);child.stderr?.on('data',receive);
  timer=setTimeout(()=>fail('O túnel não forneceu um endereço em '+Math.round(timeoutMs/1000)+' segundos.'),timeoutMs);
  return {child,url,closed};
}
