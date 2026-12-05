create table members (
  id bigint generated always as identity primary key,
  email varchar(254) not null unique check (email = lower(email)),
  full_name varchar(100) not null,
  password_hash varchar(100) not null,
  role varchar(16) not null default 'MEMBER' check (role in ('MEMBER','REVIEWER')),
  credential_version integer not null default 0,
  created_at timestamptz not null default now()
);
create table password_resets (
  digest varchar(64) primary key,
  member_id bigint not null references members on delete cascade,
  expires_at timestamptz not null
);
create table assessments (
  id bigint generated always as identity primary key,
  member_id bigint not null references members on delete cascade,
  experience varchar(16) not null check (experience in ('BEGINNER','INTERMEDIATE','ADVANCED')),
  gender varchar(32) not null,
  height_cm numeric(6,2) not null check (height_cm > 0),
  weight_kg numeric(6,2) not null check (weight_kg > 0),
  created_at timestamptz not null default now(),
  unique (member_id,id)
);
create table profiles (
  member_id bigint primary key references members on delete cascade,
  assessment_id bigint,
  context varchar(8) not null default 'HOME' check (context in ('HOME','GYM')),
  minutes integer not null default 30 check (minutes in (15,30,45)),
  training_days varchar(40) not null default '1,3,5',
  avatar_key uuid,
  avatar_type varchar(32),
  foreign key (member_id,assessment_id) references assessments(member_id,id)
);
create table goals (
  member_id bigint primary key references members on delete cascade,
  kind varchar(24) not null check (kind in ('WEIGHT_LOSS','MUSCLE_GAIN','STRENGTH','ENDURANCE')),
  baseline numeric(10,2) not null,
  target numeric(10,2) not null check (target > 0),
  starts_on date not null
);
create table weekly_targets (
  member_id bigint not null references members on delete cascade,
  effective_week date not null check (extract(isodow from effective_week)=1),
  target integer not null check (target between 1 and 7),
  primary key (member_id,effective_week)
);
create table equipment (
  code varchar(64) primary key,
  name varchar(100) not null,
  location varchar(100),
  portable boolean not null default false
);
create table member_equipment (
  member_id bigint not null references members on delete cascade,
  equipment_code varchar(64) not null references equipment,
  primary key (member_id,equipment_code)
);
create table exercises (
  id bigint generated always as identity primary key,
  slug varchar(80) not null unique,
  name varchar(100) not null,
  instructions text not null,
  experience integer not null check (experience between 1 and 3),
  metric varchar(10) not null check (metric in ('REPS','TIMED')),
  pattern varchar(16) not null
);
create table muscles (
  code varchar(24) primary key,
  name varchar(40) not null
);
create table exercise_muscles (
  exercise_id bigint not null references exercises on delete cascade,
  muscle_code varchar(24) not null references muscles,
  direct boolean not null,
  primary key (exercise_id,muscle_code)
);
create table exercise_equipment (
  exercise_id bigint not null references exercises on delete cascade,
  equipment_code varchar(64) not null references equipment,
  attachment varchar(100),
  primary key (exercise_id,equipment_code)
);
create table routines (
  id bigint generated always as identity primary key,
  member_id bigint not null references members on delete cascade,
  name varchar(100) not null,
  context varchar(8) not null check (context in ('HOME','GYM')),
  minutes integer not null check (minutes in (15,30,45)),
  unique (member_id,id)
);
create table routine_exercises (
  routine_id bigint not null references routines on delete cascade,
  position integer not null,
  exercise_id bigint not null references exercises,
  primary key (routine_id,position)
);
create table scheduled_sessions (
  id bigint generated always as identity primary key,
  member_id bigint not null references members on delete cascade,
  routine_id bigint not null,
  scheduled_on date not null,
  title varchar(100) not null,
  context varchar(8) not null,
  minutes integer not null,
  state varchar(12) not null default 'SCHEDULED' check (state in ('SCHEDULED','ACTIVE','COMPLETED')),
  unique (member_id,id),
  foreign key (member_id,routine_id) references routines(member_id,id)
);
create table session_exercises (
  session_id bigint not null references scheduled_sessions on delete cascade,
  position integer not null,
  exercise_id bigint not null references exercises,
  primary key (session_id,position)
);
create table workouts (
  id bigint generated always as identity primary key,
  member_id bigint not null references members on delete cascade,
  session_id bigint unique,
  title varchar(100) not null,
  workout_day date not null,
  state varchar(10) not null check (state in ('ACTIVE','COMPLETED')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  elapsed_seconds integer not null default 0 check (elapsed_seconds >= 0),
  notes varchar(2000) not null default '',
  check ((state = 'COMPLETED') = (completed_at is not null)),
  foreign key (member_id,session_id) references scheduled_sessions(member_id,id)
);
create unique index workouts_one_active on workouts(member_id) where state='ACTIVE';
create index workouts_member_day on workouts(member_id, workout_day);
create index sessions_member_day on scheduled_sessions(member_id, scheduled_on);
create table workout_exercises (
  id uuid primary key,
  workout_id bigint not null references workouts on delete cascade,
  exercise_id bigint not null references exercises,
  position integer not null,
  unique (workout_id,id),
  unique (workout_id,position)
);
create table workout_sets (
  id uuid primary key,
  workout_id bigint not null,
  workout_exercise_id uuid not null,
  reps integer not null check (reps between 0 and 999),
  weight_kg numeric(8,2) not null check (weight_kg between 0 and 5000),
  duration_seconds integer not null check (duration_seconds between 0 and 86400),
  effort integer check (effort between 1 and 10),
  working boolean not null,
  notes varchar(500) not null,
  created_at timestamptz not null default now(),
  check (reps > 0 or duration_seconds > 0),
  foreign key (workout_id,workout_exercise_id) references workout_exercises(workout_id,id) on delete cascade
);
create table workout_sync_actions (
  workout_id bigint not null references workouts on delete cascade,
  action_id uuid not null,
  applied_at timestamptz not null default now(),
  primary key (workout_id,action_id)
);
create table personal_records (
  member_id bigint not null references members on delete cascade,
  exercise_id bigint not null references exercises,
  set_id uuid not null references workout_sets on delete cascade,
  workout_id bigint not null references workouts on delete cascade,
  achieved_on date not null,
  metric varchar(16) not null,
  score numeric(12,3) not null,
  primary key (member_id,exercise_id,metric,set_id)
);
create table measurements (
  id bigint generated always as identity primary key,
  member_id bigint not null references members on delete cascade,
  measured_on date not null,
  weight_kg numeric(6,2) check (weight_kg > 0),
  waist_cm numeric(6,2) check (waist_cm > 0),
  chest_cm numeric(6,2) check (chest_cm > 0),
  arms_cm numeric(6,2) check (arms_cm > 0),
  check (num_nonnulls(weight_kg,waist_cm,chest_cm,arms_cm) > 0),
  unique (member_id,measured_on)
);
create table progress_photos (
  id uuid primary key,
  member_id bigint not null references members on delete cascade,
  taken_on date not null,
  angle varchar(8) not null check (angle in ('FRONT','SIDE','BACK')),
  notes varchar(500) not null,
  media_type varchar(30) not null,
  byte_size integer not null,
  created_at timestamptz not null default now()
);
create index photos_member_day on progress_photos(member_id,taken_on);
create table quests (
  code varchar(24) primary key,
  name varchar(80) not null,
  category varchar(24) not null,
  unit varchar(24) not null,
  default_target integer not null check (default_target > 0),
  reward integer not null check (reward > 0)
);
create table member_quests (
  id bigint generated always as identity primary key,
  member_id bigint not null references members on delete cascade,
  quest_code varchar(24) not null references quests,
  quest_day date not null,
  target integer not null check (target > 0),
  progress integer not null default 0 check (progress >= 0),
  completed_at timestamptz,
  unique (member_id,quest_day,quest_code),
  unique (member_id,id)
);
create table activity_reviews (
  workout_id bigint primary key references workouts on delete cascade,
  reason varchar(250) not null,
  status varchar(10) not null check (status in ('PENDING','APPROVED','REJECTED')),
  reviewer_id bigint references members,
  reviewed_at timestamptz
);
create table xp_awards (
  id bigint generated always as identity primary key,
  member_id bigint not null references members on delete cascade,
  workout_id bigint unique references workouts on delete cascade,
  quest_id bigint unique,
  category varchar(24) not null,
  earned_on date not null,
  requested integer not null check (requested > 0),
  amount integer not null check (amount between 0 and requested),
  state varchar(16) not null check (state in ('AWARDED','CAPPED','PENDING','REJECTED')),
  foreign key (member_id,quest_id) references member_quests(member_id,id) on delete cascade,
  check (num_nonnulls(workout_id,quest_id)=1)
);
create index xp_member_day on xp_awards(member_id,earned_on);
create table tier_milestones (
  member_id bigint not null references members on delete cascade,
  tier varchar(16) not null,
  achieved_at timestamptz not null default now(),
  primary key (member_id,tier)
);
create table notifications (
  id bigint generated always as identity primary key,
  member_id bigint not null references members on delete cascade,
  event_key varchar(100) not null,
  message varchar(250) not null,
  href varchar(200) not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (member_id,event_key)
);
