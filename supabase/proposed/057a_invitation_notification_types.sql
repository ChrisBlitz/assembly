-- 057a: two new notification kinds for team invitations. Run this FIRST, on its own, then 057.
-- (A new enum value has to be committed before anything uses it.)
alter type notification_type add value if not exists 'team_invite';
alter type notification_type add value if not exists 'invite_accepted';
