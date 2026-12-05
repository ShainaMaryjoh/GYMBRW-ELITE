insert into muscles(code, name) values
 ('forearms', 'Forearms'), ('lower_back', 'Lower back'), ('shins', 'Shins');

insert into exercises(slug, name, instructions, experience, metric, pattern) values
 ('dumbbell-wrist-curl', 'Dumbbell Wrist Curl', 'Support your forearm on a bench with your palm up. Curl the dumbbell at the wrist and lower it slowly.', 1, 'REPS', 'GRIP'),
 ('wall-tibialis-raise', 'Wall Tibialis Raise', 'Lean against a wall with your heels on the floor. Lift your toes toward your shins and lower slowly.', 1, 'REPS', 'SHIN'),
 ('bird-dog', 'Bird Dog', 'Start on hands and knees. Reach one arm and the opposite leg away while keeping your back steady. Return and alternate sides.', 1, 'REPS', 'CORE');

insert into exercise_muscles(exercise_id, muscle_code, direct)
select e.id, mapping.muscle_code, mapping.direct
from (values
 ('dumbbell-wrist-curl', 'forearms', true),
 ('dumbbell-row', 'forearms', false),
 ('single-arm-cable-row', 'forearms', false),
 ('cable-curl', 'forearms', false),
 ('wall-tibialis-raise', 'shins', true),
 ('walking', 'shins', false),
 ('bird-dog', 'lower_back', true),
 ('bird-dog', 'core', false),
 ('back-squat', 'lower_back', false),
 ('goblet-squat', 'lower_back', false)
) mapping(slug, muscle_code, direct) join exercises e using(slug);

insert into exercise_equipment(exercise_id, equipment_code, attachment)
select id, 'DUMBBELLS', 'One dumbbell' from exercises where slug = 'dumbbell-wrist-curl';
