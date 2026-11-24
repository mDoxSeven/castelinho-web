import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {runMigrations} from './sqlite.mjs';
const filename='.env.local';
let contents=existsSync(filename)?readFileSync(filename,'utf8'):readFileSync('.env.example','utf8');
if(!/^BETTER_AUTH_SECRET=\S{32,}/m.test(contents)){
  const entry='BETTER_AUTH_SECRET='+randomBytes(32).toString('hex');
  contents=/^BETTER_AUTH_SECRET=.*$/m.test(contents)?contents.replace(/^BETTER_AUTH_SECRET=.*$/m,entry):contents.trimEnd()+'\n'+entry+'\n';
  writeFileSync(filename,contents,{mode:0o600});
}
process.loadEnvFile(filename);runMigrations();
console.log('Ambiente local preparado, sem clientes de demonstração.');
console.log('Crie seu administrador com npm run admin:setup e inicie com npm run dev.');
