-- Step 1 of 2. New enum values must be committed before they can be used,
-- so this is its own file. Run this FIRST, then 009_trust_and_health.sql.

alter type notification_type add value if not exists 'project_dormant';
alter type notification_type add value if not exists 'application_expired';
alter type notification_type add value if not exists 'member_left';
alter type notification_type add value if not exists 'member_removed';
alter type notification_type add value if not exists 'vouch_received';
alter type notification_type add value if not exists 'ownership_claim';
alter type notification_type add value if not exists 'ownership_transferred';

alter type application_status add value if not exists 'expired';
