-- More engineering categories. Run this on its own (new enum values must be committed before use).
alter type project_category add value if not exists 'Software';
alter type project_category add value if not exists 'Robotics';
alter type project_category add value if not exists 'Aerospace';
alter type project_category add value if not exists 'Embedded';
