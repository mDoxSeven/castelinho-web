import {drizzle} from 'drizzle-orm/sqlite-proxy';
import type {DatabaseSync,SQLInputValue} from 'node:sqlite';
import {openConnection} from '../scripts/sqlite.mjs';

type Result<T=Record<string,any>>={results:T[];meta:{changes:number;last_row_id?:number}};
type Bound={_execute:()=>Result;bind:(...params:unknown[])=>Bound;first:<T=Record<string,any>>()=>Promise<T|null>;all:<T=Record<string,any>>()=>Promise<Result<T>>;run:()=>Promise<Result>};
const cache=globalThis as typeof globalThis&{castelinhoConnection?:DatabaseSync};
export function rawDatabase(){return cache.castelinhoConnection??=(openConnection() as DatabaseSync);}
const args=(params:unknown[])=>params.map(value=>value===undefined?null:typeof value==='boolean'?Number(value):value) as SQLInputValue[];
function prepare(sql:string,params:unknown[]=[]):Bound{
  const execute=():Result=>{
    const statement=rawDatabase().prepare(sql);
    if(statement.columns().length)return {results:statement.all(...args(params)) as Record<string,any>[],meta:{changes:0}};
    const result=statement.run(...args(params));return {results:[],meta:{changes:Number(result.changes),last_row_id:Number(result.lastInsertRowid)}};
  };
  return {
    _execute:execute,bind:(...values)=>prepare(sql,values),
    first:async<T,>()=>(rawDatabase().prepare(sql).get(...args(params))??null) as T|null,
    all:async<T,>()=>execute() as Result<T>,run:async()=>execute(),
  };
}
export const sqliteDatabase=()=>({
  prepare,
  async batch(statements:Bound[]){
    const db=rawDatabase();db.exec('BEGIN IMMEDIATE');
    try{const results=statements.map(statement=>statement._execute());db.exec('COMMIT');return results;}
    catch(error){db.exec('ROLLBACK');throw error;}
  },
});
export const authDatabase=()=>drizzle(async(sql,params,method)=>{
  const statement=rawDatabase().prepare(sql);
  if(method==='run'){const result=statement.run(...args(params));return {rows:[],...result};}
  statement.setReturnArrays(true);
  return {rows:(method==='get'?statement.get(...args(params)):statement.all(...args(params))) as any};
});
