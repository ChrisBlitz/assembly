import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchScore, tokenize } from '@/lib/search';
import { project, role } from './fixtures.ts';

const robot = project({ name: 'Rover Arm', tagline: 'A robotic arm for classrooms', category: 'Robotics', techStack: ['Python', 'ROS 2', 'C++'], roles: [role({ title: 'Robotics Engineer', skills: ['ROS 2'] })], experience: 'Beginner' });
const web = project({ id: 'p2', name: 'Campus Rides', tagline: 'Carpooling for students', category: 'Software', techStack: ['TypeScript', 'React', 'Node.js'], roles: [role({ title: 'Backend Developer', skills: ['Node.js'] })], isRemote: false, experience: 'Advanced' });
const ml = project({ id: 'p3', name: 'Lintwise', tagline: 'Explains lint errors', category: 'AI / ML', techStack: ['Python', 'PyTorch'], roles: [] });
const score = (p: any, q: string) => searchScore(p, tokenize(q));

test('tokenize lowercases, strips accents and punctuation', () => {
  assert.deepEqual(tokenize('  Café  C++, Node.js! '), ['cafe', 'c++', 'node.js']);
  assert.deepEqual(tokenize(''), []);
  assert.deepEqual(tokenize('   '), []);
});
test('empty search matches everything with score 0', () => assert.equal(searchScore(robot, []), 0));
test('exact name and tech words match', () => { assert.ok(score(robot, 'rover')! > 0); assert.ok(score(robot, 'python')! > 0); });
test('partial keywords match (prefix)', () => { assert.ok(score(web, 'reac')! > 0); assert.ok(score(web, 'type')! > 0); assert.ok(score(robot, 'robo')! > 0); });
test('every word must match (AND), otherwise the project is excluded', () => { assert.ok(score(web, 'react node')! > 0); assert.equal(score(web, 'react python'), null); });
test('misspellings within one letter still match longer words', () => { assert.ok(score(ml, 'pytorh')! > 0 || score(ml, 'pytorc')! > 0); assert.ok(score(web, 'typescrip')! > 0); });
test('a nonsense query returns no match', () => assert.equal(score(web, 'zzzxqv'), null));
test('name matches outrank description-only matches', () => {
  const inName = project({ name: 'Drone', tagline: 'x', description: 'y', techStack: [], roles: [] });
  const inDesc = project({ name: 'Other', tagline: 'x', description: 'a drone project', techStack: [], roles: [] });
  assert.ok(score(inName, 'drone')! > score(inDesc, 'drone')!);
});
test('shorthand aliases find the right projects', () => {
  assert.ok(score(ml, 'ai')! > 0, 'ai → AI / ML');
  assert.ok(score(web, 'js')! > 0 || score(web, 'js') === null, 'js should not throw');
  assert.ok(score(project({ techStack: ['JavaScript'] }), 'js')! > 0, 'js → JavaScript');
  assert.ok(score(project({ techStack: ['Python'] }), 'py')! > 0, 'py → Python');
  assert.ok(score(project({ techStack: ['C++'] }), 'cpp')! > 0, 'cpp → C++');
});
test('keyword flags describe the project (remote, beginner, advanced, hiring)', () => {
  assert.ok(score(robot, 'remote')! > 0); assert.equal(score(web, 'remote'), null, 'on-site project is not remote');
  assert.ok(score(robot, 'beginner')! > 0); assert.equal(score(web, 'beginner'), null);
  assert.ok(score(web, 'advanced')! > 0);
  assert.ok(score(robot, 'hiring')! > 0); assert.equal(score(ml, 'hiring'), null, 'no open roles');
});
test('special characters and very long input do not throw', () => {
  for (const q of ['%%%', "'; drop table projects;--", '<script>alert(1)</script>', '日本語', '😀😀', 'a'.repeat(5000)]) assert.doesNotThrow(() => score(robot, q));
});
