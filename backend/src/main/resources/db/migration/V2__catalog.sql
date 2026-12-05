insert into muscles values ('chest','Chest'),('shoulders','Shoulders'),('biceps','Biceps'),('triceps','Triceps'),
 ('core','Core'),('quads','Quads'),('calves','Calves'),('back','Upper back'),('lats','Lats'),
 ('glutes','Glutes'),('hamstrings','Hamstrings');
insert into equipment values ('DACS-001','Dual Adjustable Cable Station','GYMBRW Demo Gym',false),
 ('DUMBBELLS','Dumbbells',null,true),('BARBELL','Barbell and rack',null,false),('BAND','Resistance band',null,true);
insert into exercises(slug,name,instructions,experience,metric,pattern) values
 ('push-up','Push-up','Brace your core. Lower your chest with elbows angled back. Push the floor away.',1,'REPS','PUSH'),
 ('bodyweight-squat','Bodyweight Squat','Sit between your hips with heels down. Stand by driving through your feet.',1,'REPS','SQUAT'),
 ('walking','Walking','Walk at a steady pace with relaxed shoulders. Log the duration of each interval.',1,'TIMED','CARDIO'),
 ('glute-bridge','Glute Bridge','Lie with knees bent. Squeeze your glutes to raise your hips, pause and lower.',1,'REPS','HINGE'),
 ('plank','Forearm Plank','Place elbows under shoulders and hold your body in a straight line.',1,'TIMED','CORE'),
 ('goblet-squat','Dumbbell Goblet Squat','Hold a dumbbell at your chest. Sit between your hips and return to standing.',1,'REPS','SQUAT'),
 ('dumbbell-row','Dumbbell Row','Support your body with one hand. Row the dumbbell toward your hip and lower it slowly.',1,'REPS','PULL'),
 ('back-squat','High-Bar Back Squat','Set the bar on your upper traps. Brace, lower under control, then drive back up.',2,'REPS','SQUAT'),
 ('cable-fly','Cable Chest Fly','Set both pulleys at chest height. Draw the handles together with elbows softly bent.',1,'REPS','PUSH'),
 ('rope-pushdown','Rope Triceps Pushdown','Keep your elbows near your sides and extend the rope toward your thighs.',1,'REPS','PUSH'),
 ('single-arm-cable-row','Single-Arm Cable Row','Keep your torso steady. Draw the handle toward your ribs, then release slowly.',1,'REPS','PULL'),
 ('cable-curl','Cable Biceps Curl','Keep your upper arms still. Curl the handle up and lower it under control.',1,'REPS','PULL'),
 ('band-row','Resistance Band Row','Anchor the band and pull your elbows back. Return slowly to the start.',1,'REPS','PULL'),
 ('barbell-press','Incline Barbell Press','Brace your feet and lower the bar to your upper chest. Press up with control.',2,'REPS','PUSH'),
 ('calf-raise','Standing Calf Raise','Rise onto the balls of your feet, pause, and lower slowly.',1,'REPS','CALF');
insert into exercise_muscles
select e.id,v.muscle,v.direct from (values
 ('push-up','chest',true),('push-up','triceps',false),('push-up','shoulders',false),
 ('bodyweight-squat','quads',true),('bodyweight-squat','glutes',false),
 ('walking','calves',true),('walking','quads',false),('walking','glutes',false),
 ('glute-bridge','glutes',true),('glute-bridge','hamstrings',false),
 ('plank','core',true),('plank','shoulders',false),
 ('goblet-squat','quads',true),('goblet-squat','glutes',true),('goblet-squat','core',false),
 ('dumbbell-row','back',true),('dumbbell-row','lats',true),('dumbbell-row','biceps',false),
 ('back-squat','quads',true),('back-squat','glutes',true),('back-squat','core',false),
 ('cable-fly','chest',true),('cable-fly','shoulders',false),('rope-pushdown','triceps',true),
 ('single-arm-cable-row','lats',true),('single-arm-cable-row','back',true),('single-arm-cable-row','biceps',false),
 ('cable-curl','biceps',true),('band-row','back',true),('band-row','biceps',false),
 ('barbell-press','chest',true),('barbell-press','shoulders',false),('barbell-press','triceps',false),
 ('calf-raise','calves',true)
) v(slug,muscle,direct) join exercises e using(slug);
insert into exercise_equipment
select e.id,v.code,v.attachment from (values
 ('goblet-squat','DUMBBELLS','One dumbbell'),('dumbbell-row','DUMBBELLS','One dumbbell'),
 ('back-squat','BARBELL','Rack and barbell'),('barbell-press','BARBELL','Incline bench and barbell'),
 ('band-row','BAND','Resistance band'),('cable-fly','DACS-001','Two D-handles'),
 ('rope-pushdown','DACS-001','Triceps rope'),('single-arm-cable-row','DACS-001','D-handle'),
 ('cable-curl','DACS-001','Straight bar')
) v(slug,code,attachment) join exercises e using(slug);
insert into quests values ('PUSH_UP','Push-up volume','STRENGTH','reps',20,30),
 ('SQUAT','Squat challenge','STRENGTH','reps',25,35),
 ('WALK','Walk it out','ENDURANCE','minutes',15,25);
