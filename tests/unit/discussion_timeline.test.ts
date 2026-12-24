import assert from 'node:assert/strict';
import { test } from 'node:test';
import { insertMention, mentionQuery, mentionSuggestions, splitMentions } from '../../src/lib/discussion.ts';
import { describeEvent } from '../../src/lib/timeline.ts';

const team = [{ id: 'me', name: 'Sam Lee', handle: 'sam' }, { id: 'b', name: 'Bob Chen', handle: 'bob.dev' }, { id: 'c', name: 'Carol Bose', handle: 'carol' }];
test('typing @ suggests teammates by handle or first name, never yourself', () => {
  assert.equal(mentionQuery('hey @bo'), 'bo'); assert.equal(mentionQuery('email a@b.com'), null); assert.equal(mentionQuery('no mention'), null);
  assert.deepEqual(mentionSuggestions('', team, 'me').map((u) => u.id), ['b', 'c']);
  assert.deepEqual(mentionSuggestions('car', team, 'me').map((u) => u.id), ['c']); assert.deepEqual(mentionSuggestions('sa', team, 'me'), []);
});
test('picking a suggestion completes the handle', () => { assert.equal(insertMention('thanks @bo', 'bob.dev'), 'thanks @bob.dev '); });
test('mentions are highlighted only for real handles, not inside emails or longer words', () => {
  const parts = splitMentions('@carol and @bob.dev, mail carol@x.io or @carolyn', ['carol', 'bob.dev']);
  assert.deepEqual(parts.filter((p) => p.mention).map((p) => p.text), ['@carol', '@bob.dev']);
  assert.equal(parts.map((p) => p.text).join(''), '@carol and @bob.dev, mail carol@x.io or @carolyn');
});
test('timeline events read as plain sentences', () => {
  assert.equal(describeEvent({ kind: 'member_joined', detail: 'Frontend' }, 'Maya'), 'Maya joined as Frontend');
  assert.equal(describeEvent({ kind: 'sprint_completed', detail: 'Sprint 1: Shipped auth' }), 'Sprint 1 completed: Shipped auth');
  assert.equal(describeEvent({ kind: 'milestone_done', detail: 'Auth' }), 'Milestone done: Auth');
  assert.equal(describeEvent({ kind: 'recruiting_closed' }), 'Recruitment closed');
  assert.equal(describeEvent({ kind: 'shipped' }), 'Shipped 🚀');
});
