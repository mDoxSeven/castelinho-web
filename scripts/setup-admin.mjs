import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {build} from 'esbuild';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {runMigrations} from './sqlite.mjs';

async function hiddenPassword(prompt){
  stdout.write(prompt);stdin.setRawMode(true);stdin.resume();stdin.setEncoding('utf8');
  return new Promise(resolve=>{let value='';const receive=chunk=>{for(const char of chunk){if(char==='\u0003')process.exit(130);if(char==='\r'||char==='\n'){stdin.off('data',receive);stdin.setRawMode(false);stdin.pause();stdout.write('\n');resolve(value);return;}if(char==='\u007f'||char==='\b')value=value.slice(0,-1);else value+=char;}};stdin.on('data',receive);});
}
// This option runs only when the owner explicitly invokes it from the local terminal.
// Starting the site or tunnel never invokes this command or provisions accounts.
if(process.argv.includes('--presentation')){
  const presentation=JSON.parse(readFileSync('outputs/presentation-environment.json','utf8'));
  for(const key of ['DATABASE_PATH','APP_URL','BETTER_AUTH_SECRET']){
    if(!presentation[key])throw new Error('Inicie a apresentação antes de preparar o acesso dela.');
    process.env[key]=presentation[key];
  }
  console.log('Você escolheu a base separada da apresentação.');
}
let input;
if(stdin.isTTY){
  const rl=createInterface({input:stdin,output:stdout});
  input={name:(await rl.question('Nome do administrador: ')).trim(),email:(await rl.question('E-mail: ')).trim()};rl.close();
  input.password=await hiddenPassword('Senha (mínimo 12 caracteres, não será exibida): ');
  if(input.password!==await hiddenPassword('Repita a senha: '))throw new Error('As senhas não são iguais.');
}else{let raw='';for await(const chunk of stdin)raw+=chunk;input=JSON.parse(raw);}
if(!process.env.BETTER_AUTH_SECRET||process.env.BETTER_AUTH_SECRET.length<32)throw new Error('Configure BETTER_AUTH_SECRET no arquivo .env.local.');
runMigrations();mkdirSync('outputs/setup',{recursive:true});
const output=resolve('outputs/setup/auth.mjs');
const built=await build({stdin:{contents:"export {staffAuth} from './lib/staff-auth';export {database} from './lib/server';export {createStaff} from './lib/staff-repository';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',packages:'external',write:false});
writeFileSync(output,built.outputFiles[0].contents);
const {staffAuth,database,createStaff}=await import(pathToFileURL(output).href);
const origin=process.env.APP_URL||'http://localhost:3000';
const request=new Request(origin+'/api/staff-auth/sign-in/email',{headers:{Origin:origin}});
const email=String(input.email).trim().toLowerCase();
const existing=await database().prepare('SELECT u.id,m.role,m.active FROM staff_auth_user u LEFT JOIN staff_members m ON m.user_id=u.id WHERE u.email=?').bind(email).first();
if(existing){
  if(existing.role!=='admin'||existing.active!==1)throw new Error('Esse acesso já pertence a um funcionário. Solicite as alterações ao administrador pelo painel.');
  const auth=staffAuth(request);
  const response=await auth.api.signInEmail({body:{email,password:input.password},headers:request.headers,asResponse:true});
  if(!response.ok)throw new Error('Não foi possível validar o administrador. Confira a senha.');
  const cookie=response.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
  await auth.api.signOut({headers:new Headers({Cookie:cookie})});
  console.log('Esse administrador da equipe já está configurado.');
}else{
  const admins=await database().prepare("SELECT COUNT(*) n FROM staff_members WHERE role='admin' AND active=1").first();
  if(admins.n>0)throw new Error('O primeiro administrador já está configurado. Cadastre os demais funcionários pelo painel da equipe.');
  await createStaff(request,{name:input.name,email,password:input.password,role:'admin'});
  console.log('Primeiro administrador da equipe configurado: '+email);
}
console.log('Entre pela Área da equipe em '+origin+'/equipe/entrar');
