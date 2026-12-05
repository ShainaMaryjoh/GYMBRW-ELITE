-- Replace member@gymbrw.test with the email you use in the browser.
-- This file only reads records.
select version, description, success from flyway_schema_history order by installed_rank;

select s.id as session_id, s.scheduled_on, s.state as session_state, r.name as routine,
       w.id as workout_id, w.workout_day, w.state as workout_state,
       e.name as exercise, ws.reps, ws.weight_kg, ws.duration_seconds, ws.working
from members m
join scheduled_sessions s on s.member_id = m.id
join routines r on r.id = s.routine_id
left join workouts w on w.session_id = s.id
left join workout_sets ws on ws.workout_id = w.id
left join workout_exercises we on we.id = ws.workout_exercise_id
left join exercises e on e.id = we.exercise_id
where m.email = 'member@gymbrw.test'
order by s.scheduled_on desc, s.id desc, we.position, ws.created_at;

select w.id, w.title, w.workout_day, w.elapsed_seconds, count(s.id) as saved_sets,
       count(distinct a.id) as xp_events
from members m
join workouts w on w.member_id = m.id
left join workout_sets s on s.workout_id = w.id
left join xp_awards a on a.workout_id = w.id
where m.email = 'member@gymbrw.test'
group by w.id order by w.workout_day desc, w.id desc;

select b.measured_on, b.weight_kg, b.waist_cm, b.chest_cm, b.arms_cm
from measurements b join members m on m.id = b.member_id
where m.email = 'member@gymbrw.test' order by b.measured_on desc;

select p.id, p.taken_on, p.angle, p.notes, p.media_type, p.byte_size
from progress_photos p join members m on m.id = p.member_id
where m.email = 'member@gymbrw.test' order by p.taken_on desc, p.created_at desc;

select q.name, mq.quest_day, mq.progress, mq.target, mq.completed_at,
       a.state as xp_state, a.requested, a.amount as awarded_xp
from member_quests mq
join members m on m.id = mq.member_id
join quests q on q.code = mq.quest_code
left join xp_awards a on a.quest_id = mq.id
where m.email = 'member@gymbrw.test' order by mq.quest_day desc, q.name;

select eq.code, eq.name as equipment, eq.location, e.name as exercise, ee.attachment
from equipment eq
join exercise_equipment ee on ee.equipment_code = eq.code
join exercises e on e.id = ee.exercise_id
where eq.code = 'DACS-001' order by e.name;

select tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public' and tablename in ('scheduled_sessions', 'workouts', 'workout_sync_actions', 'workout_sets', 'xp_awards')
order by tablename, indexname;
