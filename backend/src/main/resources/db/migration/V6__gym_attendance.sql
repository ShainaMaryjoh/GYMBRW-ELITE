create table gym_attendance (
  id bigint generated always as identity primary key,
  member_id bigint not null references members on delete cascade,
  attended_on date not null,
  checked_in_at timestamptz not null,
  unique (member_id, attended_on)
);

-- A result reported by the member's browser, not proof of identity or presence.
-- Do not store face images, templates, or matching scores in the database.
create table facial_recognition_records (
  attendance_id bigint primary key references gym_attendance on delete cascade,
  matched_at timestamptz not null
);
