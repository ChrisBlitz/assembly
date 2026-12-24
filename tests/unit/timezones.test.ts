import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overlapHours, utcOffset } from '@/lib/geo';

const zones = ['America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Adelaide', 'Pacific/Auckland', 'America/Belize', 'America/St_Johns', 'Africa/Lagos'];
// Moments around daylight-saving switches in several hemispheres, where string-parsing implementations go wrong.
const instants = ['2026-01-15T12:00:00Z', '2026-03-08T07:30:00Z', '2026-03-29T00:59:00Z', '2026-04-05T15:30:00Z', '2026-07-01T00:00:00Z', '2026-09-27T14:30:00Z', '2026-10-25T00:30:00Z', '2026-11-01T06:30:00Z'].map((d) => new Date(d));

test('a person\'s offset never depends on the time zone of the phone doing the calculating', () => {
  const original = process.env.TZ;
  const results: Record<string, number[]> = {};
  for (const hostZone of ['UTC', 'America/New_York', 'Europe/London', 'Asia/Tokyo', 'Pacific/Auckland', 'America/Los_Angeles']) {
    process.env.TZ = hostZone;
    results[hostZone] = zones.flatMap((z) => instants.map((d) => utcOffset(z, d)));
  }
  process.env.TZ = original;
  const base = JSON.stringify(results['UTC']);
  for (const [host, r] of Object.entries(results)) assert.equal(JSON.stringify(r), base, `computed on a phone set to ${host}`);
});
test('known offsets, including half-hour zones and zones with no daylight saving', () => {
  assert.equal(utcOffset('America/New_York', new Date('2026-01-15T12:00:00Z')), -5);
  assert.equal(utcOffset('America/New_York', new Date('2026-07-15T12:00:00Z')), -4);
  assert.equal(utcOffset('Asia/Kolkata', new Date('2026-07-15T12:00:00Z')), 5.5);
  assert.equal(utcOffset('America/Belize', new Date('2026-03-08T07:30:00Z')), -6, 'no daylight saving, even on the US switch day');
  assert.equal(utcOffset('America/Belize', new Date('2026-11-01T06:30:00Z')), -6);
  assert.equal(utcOffset('Australia/Adelaide', new Date('2026-07-01T00:00:00Z')), 9.5);
  assert.equal(utcOffset('UTC', new Date()), 0);
});
test('an unknown zone is treated as UTC rather than crashing', () => assert.equal(utcOffset('Not/AZone'), 0));
test('overlap is symmetric, bounded by the workday, and survives daylight-saving changes', () => {
  for (const a of zones) for (const b of zones) {
    const ab = overlapHours(a, b)!, ba = overlapHours(b, a)!;
    assert.equal(ab, ba, `${a} ↔ ${b}`); assert.ok(ab >= 0 && ab <= 9, `${a} ↔ ${b} = ${ab}`);
  }
  assert.equal(overlapHours('America/New_York', 'America/New_York'), 9);
});
test('offsets are fast now that formatters are reused (1,000 lookups well under 100 ms)', () => {
  const t = performance.now(); for (let i = 0; i < 1000; i++) utcOffset(zones[i % zones.length]); const ms = performance.now() - t;
  assert.ok(ms < 100, `${ms.toFixed(0)} ms`);
});
