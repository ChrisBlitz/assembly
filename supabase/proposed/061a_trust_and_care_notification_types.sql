-- 061a: new notification kinds for moderation, appeals, handover and project-health alerts. Run this FIRST, on its own, then 061.
-- (A new enum value has to be committed before anything uses it.)
alter type notification_type add value if not exists 'moderation_action';
alter type notification_type add value if not exists 'appeal_decided';
alter type notification_type add value if not exists 'handover_needed';
alter type notification_type add value if not exists 'project_health';
alter type notification_type add value if not exists 'peer_feedback';
