-- 028: Notification types for shipping. Run this file ON ITS OWN, then run 029.
alter type notification_type add value if not exists 'badge_earned';
alter type notification_type add value if not exists 'project_shipped';
