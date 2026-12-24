// Stage 5: the ecosystem audit flags exactly what is missing from a project, and a complete project passes.
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { as, su, db, U } = await createHarness({ seed: false, users: ['alice', 'bob'] });
const { check, done } = reporter('ecosystem.test');
await su(`update profiles set onboarded_at = now() where id in ($1,$2)`, [U.alice, U.bob]);

const mk = async (who, name, { milestones = 3, hours = 6, roleDesc = 'Build the quiz screens and the review flow.', skills = ['React'], mvp = true, recruiting = true } = {}) => {
  const P = (await as(who, `insert into projects (owner_id, name, category, tagline, description) values ($1,$2,'Software','A tagline that explains the idea well','A real problem and the solution we are building, in enough words to be clear.') returning id`, [U[who], name])).rows[0].id;
  await as(who, `insert into project_roles (project_id, title, skills, description, hours_per_week) values ($1,'Frontend',$2,$3,$4)`, [P, skills, roleDesc, hours]);
  for (let i = 0; i < milestones; i++) await as(who, `insert into milestones (project_id, title, position) values ($1,$2,$3)`, [P, `Step ${i + 1}`, i]);
  if (mvp) await su(`update projects set mvp_in = 'Upload notes and get a quiz', mvp_out = 'Teacher accounts' where id = $1`, [P]);
  if (!recruiting) await su(`update projects set recruiting = false where id = $1`, [P]);
  return P;
};
await mk('alice', 'Strong project');
await mk('alice', 'Too few milestones', { milestones: 1 });
await mk('bob', 'Unrealistic hours', { hours: 40 });
await mk('bob', 'Vague role', { roleDesc: 'Help', skills: [] });
await mk('alice', 'No MVP written', { mvp: false });
await mk('bob', 'Not recruiting', { recruiting: false });

const sql = fs.readFileSync(new URL('../ecosystem_report.sql', import.meta.url), 'utf8').split('\n').map((l) => l.replace(/--.*$/, '')).join('\n').trim().replace(/;\s*$/, '');
const rows = (await db.query(sql)).rows; const by = Object.fromEntries(rows.map((r) => [r.name, r]));
check('R1 a complete project is launch-ready and lists nothing to fix', by['Strong project']?.launch_ready === true && by['Strong project'].to_fix === '', JSON.stringify(by['Strong project']));
check('R2 one milestone is not enough, and the report says so', by['Too few milestones'].launch_ready === false && /milestones/.test(by['Too few milestones'].to_fix));
check('R3 40 hours a week is flagged as unrealistic', by['Unrealistic hours'].realistic_hours === false && /2 to 20/.test(by['Unrealistic hours'].to_fix));
check('R4 a role with no skills and a one-word description is flagged', by['Vague role'].specific_roles === false && /skills and a description/.test(by['Vague role'].to_fix));
check('R5 a missing V1 / out-of-scope text is flagged', by['No MVP written'].defined_mvp === false);
check('R6 a project not recruiting is flagged', by['Not recruiting'].recruiting === false && by['Not recruiting'].launch_ready === false);
check('R7 exactly one of the six is launch-ready', rows.filter((r) => r.launch_ready).length === 1);
check('R8 only names and yes/no flags are returned (no descriptions, ids or owners)', !Object.keys(rows[0]).some((c) => /^(description|owner_id|email|id|user_id|project_id)$/.test(c)), Object.keys(rows[0]).join());
check('R9 the file only selects', !/\b(insert|update|delete|drop|create|alter|truncate)\b/i.test(sql));
done();
