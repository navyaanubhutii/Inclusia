import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

const source=await readFile(new URL('../src/services/learningProgress.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
  .replace("import { getAuthToken, getCurrentUser } from './authApi';","const { getAuthToken, getCurrentUser } = globalThis.progressMocks;")
  .replace("import { API_BASE, fetchWithTimeout, getSelectedClassroom } from './apiConfig';","const { API_BASE, fetchWithTimeout, getSelectedClassroom } = globalThis.progressMocks;");
const storage=new Map();
globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
globalThis.window=new EventTarget();
let user={id:10,role:'student',classrooms:['class-one']},token='student-one',offline=true;
const calls=[];
globalThis.progressMocks={
  getAuthToken:()=>token,getCurrentUser:()=>user,getSelectedClassroom:rooms=>rooms[0],
  API_BASE:'https://test.invalid/api/v1',
  fetchWithTimeout:async(url,options)=>{
    if(offline)throw Error('offline');
    calls.push({url,options});
    const body=JSON.parse(options.body);
    return {ok:true,status:200,json:async()=>({lesson_id:body.lesson_key,status:'completed',quiz_score:100,quiz_total:3,updated_at:'2026-01-01'})};
  }
};
const p=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const event={lesson_key:'math-fractions',accessibility_mode:'blind',sections_seen:3,answers:[1,2,1]};
const tick=()=>new Promise(r=>setImmediate(r));

test('offline events are retained, retried only for the correct account and classroom, and cleared after acknowledgement',async()=>{
  const original=p.currentProgressScope();
  p.enqueueProgress(original,event);
  await tick();
  assert.ok(p.hasPending(original));
  user={id:11,role:'student',classrooms:['class-two']};token='student-two';offline=false;
  await p.flushProgress(original);
  assert.equal(calls.length,0);assert.ok(p.hasPending(original));
  assert.deepEqual(p.readProgress(p.currentProgressScope()),{});
  user={id:10,role:'student',classrooms:['class-one']};token='student-one-new';
  await p.flushProgress(original);
  assert.equal(calls.length,1);
  assert.equal(calls[0].options.headers.Authorization,'Bearer student-one-new');
  assert.ok(calls[0].url.endsWith('/classroom/class-one/progress'));
  assert.deepEqual(JSON.parse(calls[0].options.body),event);
  assert.equal(p.readProgress(original)['math-fractions'].score,3);
  assert.equal(p.hasPending(original),false);
});

test('anonymous activity is never attributed to a signed-in student',async()=>{
  user=null;token=null;
  const start=calls.length;
  p.saveCompletion(null,'geo-water',2,3);
  p.enqueueProgress(null,event);
  assert.equal(calls.length,start);
  user={id:12,role:'student',classrooms:['class-one']};token='student-three';
  assert.deepEqual(p.readProgress(p.currentProgressScope()),{});
  assert.equal(p.readProgress(null)['geo-water'].score,2);
});
