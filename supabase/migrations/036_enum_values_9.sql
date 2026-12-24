-- 036: Notification types for team discussion: someone mentioned you, commented on your task, or replied to your update.
-- Run this file ON ITS OWN, then run 037.
alter type notification_type add value if not exists 'mention';
alter type notification_type add value if not exists 'task_comment';
alter type notification_type add value if not exists 'update_reply';
