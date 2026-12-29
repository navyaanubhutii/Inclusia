import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const source = await readFile(new URL('../src/data/curriculum.ts',import.meta.url),'utf8');
const js = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {SUBJECTS,TOPICS,subjectFor}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
test('All required subjects have two complete lessons',()=>{
  assert.equal(SUBJECTS.length,6);
  assert.equal(new Set(TOPICS.map(t=>t.id)).size,TOPICS.length);
  for(const s of SUBJECTS) {
    assert.equal(TOPICS.filter(t=>t.subject===s.id).length,2);
    assert.equal(subjectFor(s.name).id,s.id);
  }
  assert.equal(subjectFor('Maths').id,'mathematics');
});
test('Every quiz question has valid options, an answer, and an explanation',()=>{
  for(const t of TOPICS){
    assert.ok(t.sections.length>=2);
    assert.ok(t.description && t.vocabulary.length);
    assert.equal(t.questions.length,3);
    for(const q of t.questions){
      assert.equal(new Set(q.options).size,4);
      assert.ok(Number.isInteger(q.answer)&&q.answer>=0&&q.answer<q.options.length);
      assert.ok(q.prompt&&q.explanation);
    }
  }
});


test('Server grading catalog matches every published built-in lesson', async()=>{
  const catalog=JSON.parse(await readFile(new URL('../../app/services/curriculum_progress.json',import.meta.url),'utf8'));
  assert.deepEqual(catalog,Object.fromEntries(TOPICS.map(t=>[t.id,{
    title:t.title,subject:SUBJECTS.find(s=>s.id===t.subject).name,sections:t.sections.length,
    questions:t.questions.map(q=>({answer:q.answer,options:q.options.length}))
  }])));
});
