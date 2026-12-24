-- 034: Notification type for a task waiting for review. Run this file ON ITS OWN, then run 035.
alter type notification_type add value if not exists 'task_in_review';
