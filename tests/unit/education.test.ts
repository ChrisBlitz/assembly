import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAJORS, UNIVERSITIES, expandAbbreviation, suggest } from '../../src/lib/education.ts';

test('an abbreviation offers the full major first', () => {
  assert.equal(suggest(MAJORS, 'CE')[0], 'Computer Engineering');
  assert.equal(suggest(MAJORS, 'cs')[0], 'Computer Science');
  assert.equal(suggest(MAJORS, 'EE')[0], 'Electrical Engineering');
  assert.equal(suggest(MAJORS, 'econ')[0], 'Economics');
});
test('typing the start of a major or a word inside it finds it', () => {
  assert.ok(suggest(MAJORS, 'electr').includes('Electrical Engineering'));
  assert.ok(suggest(MAJORS, 'comp').includes('Computer Science'));
  assert.ok(suggest(MAJORS, 'engineering').length > 3);
});
test('university abbreviations and nicknames find the right school', () => {
  assert.equal(suggest(UNIVERSITIES, 'UMD')[0], 'University of Maryland, College Park');
  assert.equal(suggest(UNIVERSITIES, 'mit')[0], 'Massachusetts Institute of Technology');
  assert.equal(suggest(UNIVERSITIES, 'IIT Bombay')[0], 'Indian Institute of Technology Bombay');
  assert.equal(suggest(UNIVERSITIES, 'georgia tech')[0], 'Georgia Institute of Technology');
  assert.ok(suggest(UNIVERSITIES, 'univ of mary').includes('University of Maryland, College Park') || suggest(UNIVERSITIES, 'maryland').includes('University of Maryland, College Park'));
});
test('one letter, empty input and nonsense offer nothing', () => {
  assert.deepEqual(suggest(MAJORS, ''), []);
  assert.deepEqual(suggest(MAJORS, 'c'), []);
  assert.deepEqual(suggest(UNIVERSITIES, 'qzxqzx'), []);
});
test('at most six suggestions, no repeats', () => {
  const r = suggest(MAJORS, 'engineering'); assert.ok(r.length <= 6); assert.equal(new Set(r).size, r.length);
});
test('auto-expand only when the abbreviation is unique', () => {
  assert.equal(expandAbbreviation(MAJORS, 'CE'), 'Computer Engineering');
  assert.equal(expandAbbreviation(UNIVERSITIES, 'UMD'), 'University of Maryland, College Park');
  assert.equal(expandAbbreviation(MAJORS, 'ECE'), null);          // two different majors share it: the person chooses
  assert.equal(expandAbbreviation(UNIVERSITIES, 'OSU'), null);     // Ohio State and Oregon State
  assert.equal(expandAbbreviation(MAJORS, 'Computer Science'), null);
  assert.equal(expandAbbreviation(MAJORS, 'Underwater Basket Weaving'), null);
});
