import test from 'node:test';
import assert from 'node:assert/strict';
import {profileChromeState} from '../src/member61-shell.js';
test('desktop profile actions take over when the cover enters the fixed desktop masthead',()=>{
 assert.deepEqual(profileChromeState({top:128,bottom:400},128),{visible:false,identity:false});
 assert.deepEqual(profileChromeState({top:127,bottom:399},128),{visible:true,identity:false});
 assert.deepEqual(profileChromeState({top:-100,bottom:127},128),{visible:true,identity:true});
});
test('approved mobile profile thresholds remain at the top of the viewport',()=>{
 assert.deepEqual(profileChromeState({top:0,bottom:200}),{visible:false,identity:false});
 assert.deepEqual(profileChromeState({top:-1,bottom:199}),{visible:true,identity:false});
 assert.deepEqual(profileChromeState({top:-201,bottom:-1}),{visible:true,identity:true});
});
