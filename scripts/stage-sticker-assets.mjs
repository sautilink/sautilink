import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';

// Public, already-reviewed SautiLink artwork. Build-time only; browsers never contact this repository.
export const STICKER_SOURCE_REVISION='0accfa6e9b149ad09587dcab95ff8b2e2720cea5';
export async function stageStickerAssets(projectRoot,{fetcher=fetch}={}) {
 const root=resolve(projectRoot,'app/assets/stickers');
 const manifest=JSON.parse(await readFile(resolve(root,'integrity.json'),'utf8'));
 const entries=Object.entries(manifest);let next=0,downloaded=0;
 const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
 async function worker(){
  while(next<entries.length){
   const [path,expected]=entries[next++];
   if(!/^\/assets\/[a-z0-9/_-]+\.(webp|svg|json)$/.test(path)||!/^[a-f0-9]{64}$/.test(expected))throw Error('Invalid audited sticker manifest');
   const destination=resolve(root,'.'+path);
   const existing=await readFile(destination).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
   if(existing){if(digest(existing)!==expected)throw Error('Sticker integrity mismatch: '+path);continue;}
   // Small SVG/vector artwork is tracked locally. Only hash-pinned WebP data can be downloaded.
   if(!path.endsWith('.webp'))throw Error('Missing bundled artwork: '+path);
   const url=`https://raw.githubusercontent.com/sautilink/stickers/${STICKER_SOURCE_REVISION}/public${path}`;
   let bytes;
   for(let attempt=0;attempt<3;attempt++){
    try{
     const response=await fetcher(url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(60000)});
     if(!response.ok)throw Error('Sticker source returned '+response.status);
     if(Number(response.headers.get('content-length'))>4000000)throw Error('Sticker data exceeds release limit');
     bytes=Buffer.from(await response.arrayBuffer());
     if(bytes.length>4000000||digest(bytes)!==expected||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')throw Error('Sticker integrity mismatch: '+path);
     break;
    }catch(error){if(attempt===2)throw error;await new Promise(done=>setTimeout(done,1000*(attempt+1)));}
   }
   await mkdir(dirname(destination),{recursive:true});await writeFile(destination,bytes);downloaded++;
  }
 }
 await Promise.all(Array.from({length:8},worker));
 console.log(`Verified ${entries.length} audited sticker assets (${downloaded} staged from the pinned artwork release).`);
}
