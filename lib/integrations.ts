import {createCipheriv,createDecipheriv,hkdfSync,randomBytes} from 'node:crypto';
import {rawDatabase} from './database';

type Provider='google'|'pix';
const names={google:['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET'],pix:['MP_ACCESS_TOKEN','MP_WEBHOOK_SECRET']} as const;
export function publicHttps(url?:string){
  if(!url)return false;
  try{const u=new URL(url);return u.protocol==='https:'&&u.hostname.includes('.')&&u.hostname!=='127.0.0.1'&&u.origin===url.replace(/\/$/,'');}catch{return false;}
}
function key(provider:Provider){
  const secret=process.env.INTEGRATIONS_KEY||process.env.BETTER_AUTH_SECRET;
  if(!secret||secret.length<32)throw Error('Chave de integrações indisponível');
  return Buffer.from(hkdfSync('sha256',secret,'castelinho-web','integrations/'+provider,32));
}
export function integrationSource(provider:Provider){
  if(process.env.CASTELINHO_PREVIEW==='1')return 'preview';
  if(names[provider].some(name=>process.env[name]))return 'env';
  if((process.env.INTEGRATIONS_KEY||process.env.BETTER_AUTH_SECRET||'').length<32)return 'missing';
  return 'panel';
}
export function saveIntegration(provider:Provider,id:string,secret:string){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key(provider),iv);
  const data=Buffer.concat([cipher.update(JSON.stringify([id,secret])),cipher.final()]);
  const value=Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64');
  rawDatabase().prepare('INSERT INTO configuration(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('integration:'+provider,value);
}
export function credentials(provider:Provider){
  const source=integrationSource(provider);
  if(source==='env')return names[provider].map(name=>process.env[name]?.trim());
  if(source!=='panel')return [];
  const row=rawDatabase().prepare('SELECT value FROM configuration WHERE key=?').get('integration:'+provider);
  if(!row)return [];
  try{
    const buf=Buffer.from(String(row.value),'base64');
    const decipher=createDecipheriv('aes-256-gcm',key(provider),buf.subarray(0,12));
    decipher.setAuthTag(buf.subarray(12,28));
    return JSON.parse(Buffer.concat([decipher.update(buf.subarray(28)),decipher.final()]).toString()) as string[];
  }catch{return [];}
}
