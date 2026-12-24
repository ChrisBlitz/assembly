-- Step 1 of 2. New notification types (must be committed before use, so own file).
-- Run this FIRST, then 012_international_and_collaboration.sql.
alter type notification_type add value if not exists 'new_project';
alter type notification_type add value if not exists 'milestone_done';
alter type notification_type add value if not exists 'task_assigned';
alter type notification_type add value if not exists 'direct_message';
