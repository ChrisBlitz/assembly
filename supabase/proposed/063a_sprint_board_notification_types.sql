-- 063a: two notification kinds for the sprint board (work approved, changes requested). Run this FIRST, on its own, then 063.
alter type notification_type add value if not exists 'task_approved';
alter type notification_type add value if not exists 'task_changes';
