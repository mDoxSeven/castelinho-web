import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {build} from 'esbuild';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {runMigrations} from './sqlite.mjs';

async function hiddenPassword(prompt){
  stdout.write(prompt);stdin.setRawMode(true);stdin.resume();stdin.setEncoding('utf8');
  return new Promise(resolve=>{let value='';const receive=chunk=>{for(const char of chunk){if(char==='\u0003')process.exit(130);if(char==='\r'||char==='\n'){stdin.off('data',receive);stdin.setRawMode(false);stdin.pause();stdout.write('\n');resolve(value);return;}if(char==='\u007f'||char==='\b')value=value.slice(0,-1);else value+=char;}};stdin.on('data',receive);});
}
let input;
if(stdin.isTTY){
  const rl=createInterface({input:stdin,output:stdout});
  input={name:(await rl.question('Nome do administrador: ')).trim(),email:(await rl.question('E-mail: ')).trim(),phone:(await rl.question('Telefone com DDD: ')).trim()};rl.close();
  input.password=await hiddenPassword('Senha (mínimo 12 caracteres, não será exibida): ');
  if(input.password!==await hiddenPassword('Repita a senha: '))throw new Error('As senhas não são iguais.');
}else{let raw='';for await(const chunk of stdin)raw+=chunk;input=JSON.parse(raw);}
if(!process.env.BETTER_AUTH_SECRET||process.env.BETTER_AUTH_SECRET.length<32)throw new Error('Configure BETTER_AUTH_SECRET no arquivo .env.local.');
runMigrations();mkdirSync('outputs/setup',{recursive:true});
const output=resolve('outputs/setup/auth.mjs');
const built=await build({stdin:{contents:"export {customerAuth,currentCustomer} from './lib/customer-auth';export {database} from './lib/server';export {updateProfile} from './lib/customer-repository';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',packages:'external',write:false});
writeFileSync(output,built.outputFiles[0].contents);
const {customerAuth,currentCustomer,database,updateProfile}=await import(pathToFileURL(output).href);
const origin=process.env.APP_URL||'http://localhost:3000';
const auth=customerAuth(new Request(origin+'/api/customer-auth/sign-up/email',{headers:{Origin:origin}}));
let response=await auth.api.signUpEmail({body:{name:input.name,email:input.email,password:input.password},headers:new Headers({Origin:origin}),asResponse:true});
if(!response.ok)response=await auth.api.signInEmail({body:{email:input.email,password:input.password},headers:new Headers({Origin:origin}),asResponse:true});
if(!response.ok)throw new Error('Não foi possível criar ou validar esse usuário. Confira os dados e a senha.');
const cookie=response.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
const customer=await currentCustomer(new Request(origin+'/api/account',{headers:{Cookie:cookie}}));
if(!customer)throw new Error('Não foi possível validar a sessão do administrador.');
await updateProfile(customer.id,{name:input.name,phone:input.phone});
await database().prepare("INSERT INTO customer_roles(customer_id,role,created_at) VALUES(?,'admin',?) ON CONFLICT(customer_id) DO UPDATE SET role='admin'").bind(customer.id,new Date().toISOString()).run();
console.log('Administrador configurado: '+customer.email);
