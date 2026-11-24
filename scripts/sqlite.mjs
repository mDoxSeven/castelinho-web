import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readFileSync,readdirSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {createHash} from 'node:crypto';

export function databasePath(){return resolve(process.env.DATABASE_PATH||join(process.cwd(),'data','castelinho.sqlite'));}
export function openConnection(){
  const filename=databasePath();mkdirSync(dirname(filename),{recursive:true});
  const db=new DatabaseSync(filename);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  return db;
}
export function runMigrations(){
  const db=openConnection();
  try{
    db.exec('CREATE TABLE IF NOT EXISTS _migrations(name TEXT PRIMARY KEY, hash TEXT NOT NULL, applied_at TEXT NOT NULL)');
    for(const filename of readdirSync(resolve('drizzle')).filter(name=>/^\d+_.+\.sql$/.test(name)).sort()){
      const sql=readFileSync(resolve('drizzle',filename),'utf8');const hash=createHash('sha256').update(sql).digest('hex');
      const applied=db.prepare('SELECT hash FROM _migrations WHERE name=?').get(filename);
      if(applied){if(applied.hash!==hash)throw new Error('Migração aplicada foi modificada: '+filename);continue;}
      db.exec('BEGIN IMMEDIATE');
      try{db.exec(sql);db.prepare('INSERT INTO _migrations(name,hash,applied_at) VALUES(?,?,?)').run(filename,hash,new Date().toISOString());db.exec('COMMIT');}
      catch(error){db.exec('ROLLBACK');throw error;}
    }
  }finally{db.close();}
}
