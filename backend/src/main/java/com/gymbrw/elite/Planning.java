package com.gymbrw.elite;

import static com.gymbrw.elite.Db.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@Service
class PlanningService {
    final Db db;
    final Clock clock;
    final RewardsService rewards;

    PlanningService(Db db, Clock clock, RewardsService rewards) {
        this.db = db;
        this.clock = clock;
        this.rewards = rewards;
    }

    record Assessment(@NotNull @Pattern(regexp="BEGINNER|INTERMEDIATE|ADVANCED") String experience,
                      @NotBlank @Size(max=32) String gender,
                      @NotNull @DecimalMin("30") @DecimalMax("300") BigDecimal height,
                      @NotNull @DecimalMin("15") @DecimalMax("700") BigDecimal weight,
                      @NotNull @Pattern(regexp="HOME|GYM") String context, int minutes,
                      @NotEmpty @Size(max=7) List<@NotNull @Min(1) @Max(7) Integer> days,
                      @NotNull @Size(max=20) List<@NotBlank String> equipment,
                      @NotNull @Pattern(regexp="WEIGHT_LOSS|MUSCLE_GAIN|STRENGTH|ENDURANCE") String goal,
                      @NotNull @DecimalMin("0.01") @DecimalMax("5000") BigDecimal target,
                      @Min(1) @Max(7) int weeklyTarget) {}

    record Routine(@NotBlank @Size(max=100) String name, @NotNull @Pattern(regexp="HOME|GYM") String context,
                   int minutes, @NotEmpty @Size(max=20) List<@NotNull Long> exercises) {}
    record Schedule(@NotNull Long routineId, @NotNull LocalDate date) {}
    record SessionExercises(@NotEmpty @Size(max=20) List<@NotNull Long> exercises) {}
    record DateInput(@NotNull LocalDate date) {}

    LocalDate today() { return LocalDate.now(clock); }
    int target(long member, LocalDate week) {
        return integer(db.required("""
            select coalesce((select target from weekly_targets where member_id=? and effective_week<=? order by effective_week desc limit 1),3) target
            """, member, monday(week)), "target");
    }

    Map<String, Object> profile(long member) {
        var profile = db.required("""
            select p.*,a.experience,a.gender,a.height_cm,a.weight_kg,g.kind,g.baseline,g.target,g.starts_on
            from profiles p left join assessments a on a.id=p.assessment_id left join goals g on g.member_id=p.member_id
            where p.member_id=?
            """, member);
        profile.put("equipment", db.jdbc.queryForList("select equipment_code from member_equipment where member_id=? order by equipment_code", String.class, member));
        profile.put("weekly_target", target(member, today()));
        profile.put("rank", rewards.rank(member));
        if (profile.get("kind") != null) {
            String kind = (String) profile.get("kind");
            LocalDate since = date(profile, "starts_on");
            Number current = switch (kind) {
                case "WEIGHT_LOSS", "MUSCLE_GAIN" -> (Number) db.required("""
                    select coalesce((select weight_kg from measurements where member_id=? and measured_on>=? and weight_kg is not null
                    order by measured_on desc limit 1),?) value
                    """, member, since, profile.get("weight_kg")).get("value");
                case "STRENGTH" -> db.count("""
                    select count(distinct workout_id) from personal_records where member_id=? and achieved_on>=?
                    """, member, since);
                default -> db.count("""
                    select coalesce(sum(elapsed_seconds),0)/60 from workouts where member_id=? and state='COMPLETED' and workout_day>=?
                    """, member, since);
            };
            double start = ((Number) profile.get("baseline")).doubleValue();
            double end = ((Number) profile.get("target")).doubleValue();
            profile.put("goal_current", current);
            profile.put("goal_percent", start == end ? 100 : Math.max(0, Math.min(100, Math.round(100 * (current.doubleValue() - start) / (end - start)))));
        }
        return profile;
    }

    @Transactional
    Map<String, Object> saveProfile(long member, Assessment a) {
        duration(a.minutes);
        db.lock(member);
        var existingGoal = db.first("select kind,baseline from goals where member_id=?", member);
        BigDecimal start = existingGoal != null && a.goal.equals(existingGoal.get("kind")) ? (BigDecimal) existingGoal.get("baseline") : a.weight;
        if (a.goal.equals("WEIGHT_LOSS") && a.target.compareTo(start) >= 0) throw ApiProblem.bad("Set a target below the goal's starting weight.");
        if (a.goal.equals("MUSCLE_GAIN") && a.target.compareTo(start) <= 0) throw ApiProblem.bad("Set a target above the goal's starting weight.");
        Set<String> equipment = new LinkedHashSet<>(a.equipment);
        var known = db.jdbc.queryForList("select code from equipment", String.class);
        if (!known.containsAll(equipment)) throw ApiProblem.bad("Choose equipment from the list.");
        long assessment = db.insert("insert into assessments(member_id,experience,gender,height_cm,weight_kg) values (?,?,?,?,?)",
            member, a.experience, a.gender, a.height, a.weight);
        String days = a.days.stream().distinct().sorted().map(Object::toString).collect(Collectors.joining(","));
        db.write("update profiles set assessment_id=?,context=?,minutes=?,training_days=? where member_id=?",
            assessment, a.context, a.minutes, days, member);
        db.write("delete from member_equipment where member_id=?", member);
        equipment.forEach(code -> db.write("insert into member_equipment values (?,?)", member, code));
        db.write("""
            insert into weekly_targets values (?,?,?) on conflict(member_id,effective_week) do update set target=excluded.target
            """, member, monday(today()), a.weeklyTarget);
        BigDecimal baseline = a.goal.equals("WEIGHT_LOSS") || a.goal.equals("MUSCLE_GAIN") ? a.weight : BigDecimal.ZERO;
        db.write("""
            insert into goals values (?,?,?,?,?) on conflict(member_id) do update set kind=excluded.kind,
            baseline=case when goals.kind=excluded.kind then goals.baseline else excluded.baseline end,
            target=excluded.target,starts_on=case when goals.kind=excluded.kind then goals.starts_on else excluded.starts_on end
            """, member, a.goal, baseline, a.target, today());
        rewards.milestones(member);
        return profile(member);
    }

    List<Map<String, Object>> routines(long member) {
        var list = db.list("select id,name,context,minutes from routines where member_id=? order by id desc", member);
        list.forEach(row -> row.put("exercises", db.list("""
            select e.id,e.name from routine_exercises re join exercises e on e.id=re.exercise_id where routine_id=? order by position
            """, row.get("id"))));
        return list;
    }

    @Transactional
    long saveRoutine(long member, Long id, Routine routine) {
        duration(routine.minutes);
        db.lock(member);
        for (long exercise : routine.exercises) db.required("select id from exercises where id=?", exercise);
        long routineId;
        if (id == null) {
            routineId = db.insert("insert into routines(member_id,name,context,minutes) values (?,?,?,?)",
                member, routine.name.trim(), routine.context, routine.minutes);
        } else {
            db.required("select id from routines where id=? and member_id=?", id, member);
            routineId = id;
            db.write("update routines set name=?,context=?,minutes=? where id=?", routine.name.trim(), routine.context, routine.minutes, id);
            db.write("delete from routine_exercises where routine_id=?", id);
        }
        for (int i = 0; i < routine.exercises.size(); i++)
            db.write("insert into routine_exercises values (?,?,?)", routineId, i, routine.exercises.get(i));
        return routineId;
    }

    @Transactional
    void addToRoutine(long member, long routine, long exercise) {
        db.lock(member);
        db.required("select id from routines where id=? and member_id=?", routine, member);
        db.required("select id from exercises where id=?", exercise);
        db.write("""
            insert into routine_exercises select ?,coalesce(max(position)+1,0),? from routine_exercises
            where routine_id=? having count(*)<20 and count(*) filter(where exercise_id=?)=0
            """, routine, exercise, routine, exercise);
    }

    Map<String, Object> suggestion(long member, String context, int minutes) {
        duration(minutes);
        if (!Set.of("HOME","GYM").contains(context)) throw ApiProblem.bad("Choose Home or Gym.");
        var profile = profile(member);
        int level = switch (String.valueOf(profile.get("experience"))) {
            case "ADVANCED" -> 3;
            case "INTERMEDIATE" -> 2;
            default -> 1;
        };
        String goal = String.valueOf(profile.get("kind"));
        var choices = db.list("""
            select e.id,e.name,e.pattern,e.slug,e.experience,exists(select 1 from exercise_equipment where exercise_id=e.id) equipped
            from exercises e where e.experience<=? and not exists (
                select 1 from exercise_equipment ee join equipment eq on eq.code=ee.equipment_code
                where ee.exercise_id=e.id and ( (?='HOME' and not eq.portable)
                    or not exists(select 1 from member_equipment me where me.member_id=? and me.equipment_code=eq.code)))
            order by e.experience desc,equipped desc,e.id
            """, level, context, member);
        List<String> patterns = switch (goal) {
            case "ENDURANCE", "WEIGHT_LOSS" -> List.of("CARDIO","SQUAT","PUSH","CORE","HINGE","PULL");
            default -> List.of("SQUAT","PUSH","PULL","HINGE","CORE","CALF");
        };
        var exercises = patterns.stream().map(pattern -> choices.stream().filter(row -> pattern.equals(row.get("pattern"))).findFirst())
            .flatMap(Optional::stream).limit(minutes / 5 + 1).toList();
        return data("name", (context.equals("HOME") ? "Home" : "Gym") + (goal.equals("ENDURANCE") ? " Endurance" : " Full Body"),
            "context", context, "minutes", minutes, "exercises", exercises);
    }

    @Transactional
    long schedule(long member, Schedule input) {
        if (input.date.isBefore(today())) throw ApiProblem.bad("Choose today or a future date for a planned session.");
        db.lock(member);
        var routine = db.required("select * from routines where id=? and member_id=?", input.routineId, member);
        long session = db.insert("""
            insert into scheduled_sessions(member_id,routine_id,scheduled_on,title,context,minutes) values (?,?,?,?,?,?)
            """, member, input.routineId, input.date, routine.get("name"), routine.get("context"), routine.get("minutes"));
        db.write("insert into session_exercises select ?,position,exercise_id from routine_exercises where routine_id=?", session, input.routineId);
        rewards.notify(member, "schedule:" + session, "Scheduled " + routine.get("name") + " for " + input.date, "/calendar?day=" + input.date);
        return session;
    }

    @Transactional
    void reschedule(long member, long session, LocalDate date) {
        if (date.isBefore(today())) throw ApiProblem.bad("Choose today or a future date.");
        db.lock(member);
        var row = db.required("select state,title from scheduled_sessions where id=? and member_id=?", session, member);
        if (!row.get("state").equals("SCHEDULED")) throw ApiProblem.conflict("Only upcoming or missed sessions can be rescheduled.");
        db.write("update scheduled_sessions set scheduled_on=? where id=?", date, session);
        rewards.notify(member, "reschedule:" + session + ":" + date, row.get("title") + " moved to " + date, "/calendar?day=" + date);
    }

    List<Map<String, Object>> sessions(long member) {
        return db.list("""
            select s.*,w.id workout_id from scheduled_sessions s left join workouts w on w.session_id=s.id
            where s.member_id=? order by scheduled_on,id
            """, member);
    }

    List<Map<String, Object>> sessionExercises(long member, long session) {
        db.required("select id from scheduled_sessions where member_id=? and id=?", member, session);
        return db.list("""
            select e.id,e.name from session_exercises se join exercises e on e.id=se.exercise_id
            where se.session_id=? order by se.position
            """, session);
    }

    @Transactional
    void saveSessionExercises(long member, long session, List<Long> exercises) {
        db.lock(member);
        var row = db.required("select state from scheduled_sessions where member_id=? and id=?", member, session);
        if (!row.get("state").equals("SCHEDULED")) throw ApiProblem.conflict("Edit the exercises in the workout after a session starts.");
        for (long exercise : exercises) db.required("select id from exercises where id=?", exercise);
        db.write("delete from session_exercises where session_id=?", session);
        for (int i = 0; i < exercises.size(); i++)
            db.write("insert into session_exercises values (?,?,?)", session, i, exercises.get(i));
    }

    Map<String, Object> next(long member) {
        return next(member, today());
    }

    Map<String, Object> next(long member, LocalDate day) {
        return db.first("""
            select id,title,scheduled_on,minutes,context from scheduled_sessions
            where member_id=? and state='SCHEDULED' and scheduled_on>=? order by scheduled_on,id limit 1
            """, member, day);
    }

    private void duration(int minutes) {
        if (minutes != 15 && minutes != 30 && minutes != 45) throw ApiProblem.bad("Choose 15, 30, or 45 minutes.");
    }
}

@RestController
@RequestMapping("/api")
class Planning {
    record ExerciseInput(@NotNull Long exerciseId) {}
    private final PlanningService plans;
    Planning(PlanningService plans) { this.plans = plans; }

    @GetMapping("/profile") Object profile(@AuthenticationPrincipal SecurityConfig.Viewer v) { return plans.profile(v.id()); }
    @PutMapping("/profile") Object assessment(@AuthenticationPrincipal SecurityConfig.Viewer v, @Valid @RequestBody PlanningService.Assessment input) { return plans.saveProfile(v.id(), input); }
    @GetMapping("/routines") Object routines(@AuthenticationPrincipal SecurityConfig.Viewer v) { return plans.routines(v.id()); }
    @PostMapping("/routines") Object create(@AuthenticationPrincipal SecurityConfig.Viewer v, @Valid @RequestBody PlanningService.Routine input) { return data("id", plans.saveRoutine(v.id(), null, input)); }
    @PutMapping("/routines/{id}") Object edit(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id, @Valid @RequestBody PlanningService.Routine input) { return data("id", plans.saveRoutine(v.id(), id, input)); }
    @PostMapping("/routines/{id}/exercises") void add(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id, @Valid @RequestBody ExerciseInput input) { plans.addToRoutine(v.id(), id, input.exerciseId); }
    @GetMapping("/routines/suggestion") Object suggest(@AuthenticationPrincipal SecurityConfig.Viewer v, @RequestParam String context, @RequestParam int minutes) { return plans.suggestion(v.id(), context, minutes); }
    @GetMapping("/sessions") Object sessions(@AuthenticationPrincipal SecurityConfig.Viewer v) { return plans.sessions(v.id()); }
    @PostMapping("/sessions") Object schedule(@AuthenticationPrincipal SecurityConfig.Viewer v, @Valid @RequestBody PlanningService.Schedule input) { return data("id", plans.schedule(v.id(), input)); }
    @PatchMapping("/sessions/{id}") void reschedule(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id, @Valid @RequestBody PlanningService.DateInput input) { plans.reschedule(v.id(), id, input.date()); }
    @GetMapping("/sessions/{id}/exercises") Object sessionExercises(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id) { return plans.sessionExercises(v.id(), id); }
    @PutMapping("/sessions/{id}/exercises") void editSessionExercises(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id,
                                                                   @Valid @RequestBody PlanningService.SessionExercises input) {
        plans.saveSessionExercises(v.id(), id, input.exercises());
    }
}
