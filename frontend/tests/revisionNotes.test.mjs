import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/utils/revisionNotes.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {extractRevisionPoints,revisionTranscript}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
test('fallback extracts at most five actual points, without invented or padded facts',()=>{
  const notes=['Plants capture sunlight.','Roots absorb water.','Leaves contain chlorophyll.','Plants create glucose.','Oxygen is released.','Photosynthesis supports ecosystems.'];
  const output=extractRevisionPoints(notes.join('\n'));
  assert.equal(output.length,5);
  assert.ok(output.every(x=>notes.includes(x)));
  assert.deepEqual(extractRevisionPoints('Plants capture sunlight.\nPlants capture sunlight.'),[notes[0]]);
  assert.deepEqual(extractRevisionPoints('   '),[]);
});
test('session transcript preserves distinct classroom notes instead of unrelated lesson titles',()=>{
  assert.equal(revisionTranscript(['First note','Second note','First note'],'Third note','Second note'),'First note\nSecond note\nThird note');
});
