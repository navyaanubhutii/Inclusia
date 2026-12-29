import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

const compile = text => ts.transpileModule(text, {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const revision = moduleUrl(compile(await readFile(new URL('../src/utils/revisionNotes.ts',import.meta.url),'utf8')));
const apiMock = moduleUrl('export const tavilySearch=(q)=>globalThis.inclusiaMock.search(q); export const summariseLesson=(t)=>globalThis.inclusiaMock.summarise(t);');
const configMock = moduleUrl('export const fetchWithTimeout=(url,options,timeout)=>globalThis.inclusiaMock.fetch(url,options,timeout);');
const js = compile(await readFile(new URL('../src/services/studentTools.ts',import.meta.url),'utf8'))
  .replace("'./apiConfig'", JSON.stringify(configMock))
  .replace("'./api'", JSON.stringify(apiMock))
  .replace("'@/utils/revisionNotes'", JSON.stringify(revision));
const {searchStudentWeb, generateRevision, localRevision}=await import(moduleUrl(js));
globalThis.DOMParser = class { parseFromString(text) { return {body:{textContent:text}}; } };

test('real Wikipedia result is usable even while the classroom server is stalled', async () => {
  globalThis.inclusiaMock = {
    search:()=>new Promise(()=>{}),
    fetch:async (url, options)=>{
      assert.equal(new URL(url).searchParams.get('srsearch'),'photosynthesis');
      assert.equal(options.credentials,'omit');
      return {ok:true,json:async()=>({query:{search:[{title:'Photosynthesis',pageid:123,snippet:'Plants use sunlight'}]}})};
    }
  };
  const out = await searchStudentWeb('photosynthesis');
  assert.equal(out.source,'wikipedia');
  assert.equal(out.results[0].url,'https://en.wikipedia.org/?curid=123');
});

test('backend search results are still accepted if browser Wikipedia is blocked', async () => {
  globalThis.inclusiaMock = {
    search:async()=>({source:'wikipedia',results:[{title:'Plants',url:'https://en.wikipedia.org/wiki/Plant',content:'Plant facts'},{title:'Unsafe',url:'javascript:alert(1)'}]}),
    fetch:async()=>{throw Error('network unavailable');}
  };
  const out = await searchStudentWeb('plants');
  assert.equal(out.source,'wikipedia');
  assert.equal(out.results.length,1);
});
test('both providers failing is handled honestly', async () => {
  globalThis.inclusiaMock = {search:async()=>{throw Error('offline')},fetch:async()=>{throw Error('offline')}};
  assert.deepEqual(await searchStudentWeb('plants'),{source:'unavailable',results:[]});
});
test('revision is instant locally and upgraded only for genuine AI', async () => {
  const text='Plants absorb sunlight. Roots absorb water.';
  assert.equal(localRevision(text),'• Plants absorb sunlight.\n• Roots absorb water.');
  globalThis.inclusiaMock = {summarise:async()=>({source:'error',summary:'Key missing'})};
  assert.deepEqual(await generateRevision(text),{source:'local',summary:localRevision(text)});
  globalThis.inclusiaMock.summarise=async()=>({source:'groq',summary:'• Plants need sunlight and water.'});
  assert.deepEqual(await generateRevision(text),{source:'ai',summary:'• Plants need sunlight and water.'});
});
