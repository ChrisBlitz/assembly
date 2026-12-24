-- 026: New notification types for the sprint workspace. Run this file ON ITS OWN (enum changes can't share a transaction
-- with the code that uses them), then run 027.
alter type notification_type add value if not exists 'sprint_started';
alter type notification_type add value if not exists 'intro_scheduled';
alter type notification_type add value if not exists 'pulse_due';
alter type notification_type add value if not exists 'pulse_missed';
alter type notification_type add value if not exists 'pulse_flagged';
alter type notification_type add value if not exists 'pulse_blocked';
