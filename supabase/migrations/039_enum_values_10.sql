-- 039: Notification type for "your sprint has ended". Run this file ON ITS OWN, then run 040.
alter type notification_type add value if not exists 'sprint_ended';
