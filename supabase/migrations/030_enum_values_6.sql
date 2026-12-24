-- 030: Notification type for reinstating a flagged teammate. Run this file ON ITS OWN, then run 031.
alter type notification_type add value if not exists 'member_reinstated';
