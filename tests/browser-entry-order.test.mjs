import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {build} from 'esbuild';
import {browserEntrySource} from '../scripts/browser-entry-source.mjs';
import {transformPostViewMetricsSource} from '../scripts/post-view-metrics-source-transform.mjs';

test('bundled UI controllers initialize their shared icon data before rendering and run once',async()=>{
 const root=await mkdtemp(join(tmpdir(),'sautilink-entry-'));
 try{
  await writeFile(join(root,'icons.js'),"globalThis.initializations++;export const icons={settings:'canonical-settings'};export function icon(name){return icons[name];}");
  await writeFile(join(root,'controller.js'),"import {icon} from './icons.js';globalThis.events.push(icon('settings'));");
  const source=browserEntrySource("import './controller.js';globalThis.events.push('app-ready');",[join(root,'controller.js')]);
  const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'js'},bundle:true,write:false,format:'iife',target:'es2022'});
  const state={initializations:0,events:[]};runInNewContext(bundle.outputFiles[0].text,state);
  assert.equal(state.initializations,1);assert.deepEqual(state.events,['canonical-settings','app-ready']);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('both app builders use dependency imports and transformed metrics has an explicit binding',async()=>{
 for(const name of ['build-app.mjs','build-production-release.mjs']){
  const source=await readFile(new URL('../scripts/'+name,import.meta.url),'utf8');
  assert.match(source,/browserEntrySource\(/);assert.doesNotMatch(source,/\binject\s*:/);
 }
 const source=transformPostViewMetricsSource('/repo/src/app.js',"let currentMemberId = '';\n");
 assert.match(source,/import \{ installPostViewMetrics \} from '.\/post-view-metrics.js'/);
});
