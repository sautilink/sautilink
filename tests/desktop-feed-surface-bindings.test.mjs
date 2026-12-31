import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('desktop media layout targets real member surfaces, including Discover and Saved',async()=>{
 const [html,styles]=await Promise.all(['../app/index.html','../app/assets/member-ui.css'].map(p=>readFile(new URL(p,import.meta.url),'utf8')));
 const desktop=styles.split('/* Desktop workspace.')[1];
 const ids=new Set([...desktop.matchAll(/:is\(([^)]*)\)/g)].flatMap(m=>m[1].split(',').filter(s=>/^#[\w-]+$/.test(s)).map(s=>s.slice(1))));
 for(const id of ids)assert.ok(html.includes(`id="${id}"`),`Desktop selector #${id} must bind to a mounted app surface`);
 for(const id of ['stream-feed','shared-post-feed','discover-sauti-feed','saved-sauti-feed'])assert.ok(ids.has(id),`${id} uses the shared desktop stage`);
});
