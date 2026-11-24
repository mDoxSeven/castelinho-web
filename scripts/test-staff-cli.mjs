import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';

test('comando local prepara somente o primeiro administrador da equipe em base temporária',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'castelinho-cli-test-'));
  const databasePath=join(folder,'cli.sqlite');
  const environment={...process.env,DATABASE_PATH:databasePath,APP_URL:'http://localhost:3000',BETTER_AUTH_SECRET:randomBytes(32).toString('hex')};
  const input={name:'Responsável QA',email:'responsavel@example.test',password:randomBytes(24).toString('hex')};
  const run=value=>new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['scripts/setup-admin.mjs'],{cwd:process.cwd(),env:environment,windowsHide:true,stdio:['pipe','pipe','pipe']});
    let log='';child.stdout.on('data',data=>log+=data);child.stderr.on('data',data=>log+=data);child.once('error',reject);child.once('exit',code=>resolve({code,log}));child.stdin.end(JSON.stringify(value));
  });
  let db;
  try{
    const first=await run(input);assert.equal(first.code,0,first.log);assert.ok(first.log.includes('/equipe/entrar'));assert.ok(!first.log.includes(input.password));
    db=new DatabaseSync(databasePath);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM staff_members').get().n,1);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM customers').get().n,0);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM customer_auth_user').get().n,0);
    assert.equal(db.prepare('SELECT role FROM staff_members').get().role,'admin');
    assert.equal((await run(input)).code,0);
    assert.notEqual((await run({...input,password:'Senha-incorreta-123456'})).code,0);
    assert.notEqual((await run({...input,email:'outro@example.test'})).code,0);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM staff_members').get().n,1);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM staff_auth_session').get().n,0);
  }finally{
    db?.close();
    const target=resolve(folder);
    assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('castelinho-cli-test-'));
    await rm(target,{recursive:true,force:true});
  }
});
