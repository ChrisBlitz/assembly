-- 020 · New notification types. Run this file ON ITS OWN (Postgres needs new enum values committed before they can be used), then run 021.
alter type notification_type add value if not exists 'member_joined';
alter type notification_type add value if not exists 'application_waiting';
alter type notification_type add value if not exists 'first_update_reminder';
