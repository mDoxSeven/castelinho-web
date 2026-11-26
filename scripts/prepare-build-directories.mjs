import {mkdir,readdir} from 'node:fs/promises';
import {join,relative} from 'node:path';

// Prepare generated directories before starting Windows build workers.
const source='app',directories=[''];
const buildDirectory=process.env.CASTELINHO_DIST_DIR||'.next';
async function walk(directory){
  for(const entry of await readdir(directory,{withFileTypes:true}))if(entry.isDirectory()){
    const path=join(directory,entry.name);directories.push(relative(source,path));await walk(path);
  }
}
await walk(source);
for(const directory of [...directories,'_not-found','_global-error']){
  for(const base of ['static/chunks/app','types/app','server/app'])await mkdir(join(buildDirectory,base,directory),{recursive:true});
  const pieces=directory.split(/[\\/]/).filter(Boolean);
  const segmentRoot=join(buildDirectory,'server/app',(directory||'index')+'.segments');
  await mkdir(segmentRoot,{recursive:true});
  for(let count=1;count<=pieces.length;count++)await mkdir(join(segmentRoot,...pieces.slice(0,count)),{recursive:true});
}
console.log('Generated directories prepared.');
