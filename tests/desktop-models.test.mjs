import test from 'node:test';
import assert from 'node:assert/strict';
import { agyChoices, claudeChoices, codexChoices, resolveSelection, withDefaultChoice } from '../desktop/native/model-catalog.mjs';

test('Codex exposes visible account models and their own effort levels',()=>{
 const choices=withDefaultChoice(codexChoices([
  {id:'luna',displayName:'Luna',isDefault:true,supportedReasoningEfforts:[{reasoningEffort:'high'}]},
  {id:'sol',displayName:'Sol',supportedReasoningEfforts:[{reasoningEffort:'ultra'}]},
  {id:'reserve',hidden:true}]));
 assert.deepEqual(choices.map(x=>x.id),['','luna','sol']);
 assert(resolveSelection(choices,'sol','ultra'));
 assert(!resolveSelection(choices,'luna','ultra'));
 assert(resolveSelection(choices,'','high'));
});
test('Antigravity groups actual returned variants without inventing a high setting for every model',()=>{
 const choices=agyChoices('gemini-neon-high\tGemini Neon (High)\ngemini-neon-low\tGemini Neon (Low)\norch\tOrchestrator (Carbon)');
 assert.deepEqual(choices[0].efforts,['low','high']);
 assert(resolveSelection(choices,'gemini-neon-low','low'));
 assert(!resolveSelection(choices,'gemini-neon-low','high'));
 assert(!resolveSelection(choices,'orch','high'));
});
test('Claude permits subscription context suffixes and leaves unsupported efforts unavailable',()=>{
 const choices=withDefaultChoice(claudeChoices([{value:'default',displayName:'Default',supportsEffort:true,supportedEffortLevels:['max']},{value:'claude-fable-5-2[1m]',displayName:'Fable',supportsEffort:true,supportedEffortLevels:['low','high']},{value:'haiku',displayName:'Haiku'}]));
 assert.equal(choices.length,3);
 assert(resolveSelection(choices,'','max'));
 assert(resolveSelection(choices,'claude-fable-5-2[1m]','high'));
 assert(!resolveSelection(choices,'haiku','high'));
});
