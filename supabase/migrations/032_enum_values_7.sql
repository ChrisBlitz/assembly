-- 032: Notification types for contribution review. Run this file ON ITS OWN, then run 033.
alter type notification_type add value if not exists 'contribution_acknowledged';
alter type notification_type add value if not exists 'contribution_disputed';
alter type notification_type add value if not exists 'contribution_clarified';
alter type notification_type add value if not exists 'contribution_resolved';
