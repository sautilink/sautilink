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
   const sources=[
    `https://raw.githubusercontent.com/sautilink/stickers/${STICKER_SOURCE_REVISION}/public${path}`,
    `https://sautilink.com/app/assets/stickers${path}`,
   ];
   let bytes;
   retry: for(let attempt=0;attempt<3;attempt++){
    for(let source=0;source<sources.length;source++){
     try{
      const response=await fetcher(sources[source],{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(60000)});
      if(!response.ok){const error=Error('Sticker source returned '+response.status);error.retryable=response.status===408||response.status===429||response.status>=500;throw error;}
      if(Number(response.headers.get('content-length'))>4000000)throw Error('Sticker data exceeds release limit');
      bytes=Buffer.from(await response.arrayBuffer());
      if(bytes.length>4000000||digest(bytes)!==expected||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')throw Error('Sticker integrity mismatch: '+path);
      break retry;
     }catch(error){
      // The production copy is only a mirror: identical manifest hash and WebP
      // checks remain mandatory. Never fall back after an integrity failure.
      const retryable=error.retryable||error instanceof TypeError||['TimeoutError','AbortError'].includes(error.name);
      if(!retryable||(attempt===2&&source===sources.length-1))throw error;
      if(source===sources.length-1)await new Promise(done=>setTimeout(done,1000*(attempt+1)));
     }
    }
   }
   await mkdir(dirname(destination),{recursive:true});await writeFile(destination,bytes);downloaded++;
  }
 }
 await Promise.all(Array.from({length:8},worker));
 console.log(`Verified ${entries.length} audited sticker assets (${downloaded} staged from the pinned artwork release).`);
}
