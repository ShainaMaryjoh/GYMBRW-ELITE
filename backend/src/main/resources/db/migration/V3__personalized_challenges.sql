alter table quests add column recurrence varchar(8) not null default 'DAILY'
  check (recurrence in ('DAILY','WEEKLY'));

insert into quests(code,name,category,unit,default_target,reward,recurrence) values
  ('WEEKLY_WALK','Weekly Walk Challenge','ENDURANCE','minutes',60,45,'WEEKLY'),
  ('WEEKLY_SQUAT','Weekly Squat Challenge','STRENGTH','reps',80,45,'WEEKLY');
