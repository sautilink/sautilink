import test from 'node:test';import assert from 'node:assert/strict';
import {confirmedCommentEdit} from '../src/comment-editor.js';
import {readFile} from 'node:fs/promises';
test('one-time comment editing requires exact server confirmation, not an optimistic local flag',()=>{
 const row={id:'comment',body:'Edited comment',edit_count:1};assert.equal(confirmedCommentEdit([row],'comment','Edited comment'),row);
 for(const response of [null,[],row,[{...row,id:'other'}],[{...row,body:'old body'}],[{...row,edit_count:0}],[{...row,edit_count:2}]])assert.equal(confirmedCommentEdit(response,'comment','Edited comment'),null);
});
test('profile replies use the same one-time comment editor instead of the unrestricted post caption editor',async()=>{
 const source=await readFile(new URL('../src/profile-activity.js',import.meta.url),'utf8');
 assert.match(source,/card\.dataset\.profileReply !== 'true'/);
 assert.match(source,/card\.dataset\.profileReply==='true'&&Number\(item\.edit_count\|\|0\)===0/);
 assert.match(source,/window\.__sautilinkEditComment\?\.\(item\)/);
});
