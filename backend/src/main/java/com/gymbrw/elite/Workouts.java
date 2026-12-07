package com.gymbrw.elite;

import static com.gymbrw.elite.Db.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@Service
class WorkoutService {
    final Db db;
    final PlanningService plans;
    final RewardsService rewards;
    final Clock clock;

    WorkoutService(Db db, PlanningService plans, RewardsService rewards, Clock clock) {
        this.db = db;
        this.plans = plans;
        this.rewards = rewards;
        this.clock = clock;
    }

    record Start(Long sessionId, @Size(max=100) String title, LocalDate date) {}
    record ExerciseChange(@NotNull Long exerciseId, UUID replace) {}
    record SetInput(@NotNull UUID actionId, @NotNull UUID exercise, @Min(0) @Max(999) int reps,
                    @NotNull @DecimalMin("0") @DecimalMax("5000") BigDecimal weight,
                    @Min(0) @Max(86400) int duration, @Min(1) @Max(10) Integer effort,
                    boolean working, @NotNull @Size(max=500) String notes) {}
    record Finish(@NotNull LocalDate date, @NotNull @Size(max=2000) String notes, @Min(0) @Max(604800) Integer elapsedSeconds) {}

    Map<String, Object> owned(long member, long id) {
        return db.required("select * from workouts where member_id=? and id=?", member, id);
    }

    @Transactional
    Map<String, Object> start(long member, Start input) {
        db.lock(member);
        LocalDate day = plans.today();
        LocalDate workoutDay = input.sessionId == null && input.date != null ? input.date : day;
        if (workoutDay.isAfter(day)) throw ApiProblem.bad("Choose today or an earlier date to log a workout.");
        Map<String, Object> session = null;
        if (input.sessionId != null) {
            session = db.required("select * from scheduled_sessions where member_id=? and id=?", member, input.sessionId);
            var existing = db.first("select id from workouts where session_id=? and member_id=?", input.sessionId, member);
            if (existing != null) return get(member, number(existing, "id"));
            if (!session.get("state").equals("SCHEDULED")) throw ApiProblem.conflict("This session cannot be started.");
            if (date(session,"scheduled_on").isAfter(day)) throw ApiProblem.bad("Reschedule this session to today before starting.");
        }
        var active = db.first("select id,workout_day from workouts where member_id=? and state='ACTIVE'", member);
        if (active != null) {
            if (input.sessionId != null) throw ApiProblem.conflict("Complete or discard the active workout before starting another session.");
            if (input.date != null && !workoutDay.equals(date(active,"workout_day")))
                throw ApiProblem.conflict("Complete or discard the active workout before logging one on a different date.");
            return get(member, number(active,"id"));
        }
        String title = session == null ? (input.title == null || input.title.isBlank() ? "Quick Workout" : input.title.trim())
            : session.get("title").toString();
        long id = db.insert("""
            insert into workouts(member_id,session_id,title,workout_day,state) values (?,?,?,?,'ACTIVE')
            """, member, input.sessionId, title, workoutDay);
        if (session != null) {
            for (var exercise : db.list("select position,exercise_id from session_exercises where session_id=? order by position", input.sessionId))
                db.write("insert into workout_exercises values (?,?,?,?)", UUID.randomUUID(), id, exercise.get("exercise_id"), exercise.get("position"));
            db.write("update scheduled_sessions set state='ACTIVE' where id=?", input.sessionId);
        }
        return get(member, id);
    }

    Map<String, Object> get(long member, long id) {
        var result = owned(member, id);
        var exercises = db.list("""
            select we.id,we.exercise_id,e.slug,e.name,e.metric,e.pattern from workout_exercises we
            join exercises e on e.id=we.exercise_id where we.workout_id=? order by we.position
            """, id);
        for (var exercise : exercises) {
            exercise.put("sets", db.list("""
                select id,reps,weight_kg,duration_seconds,effort,working,notes from workout_sets
                where workout_exercise_id=? order by created_at,id
                """, exercise.get("id")));
            exercise.put("previous", db.first("""
                select s.reps,s.weight_kg,s.duration_seconds,s.notes,s.effort,s.working,w.workout_day from workout_sets s
                join workout_exercises we on we.id=s.workout_exercise_id join workouts w on w.id=s.workout_id
                where we.exercise_id=? and w.member_id=? and w.id<>? and w.state='COMPLETED' and s.working
                order by w.workout_day desc,w.completed_at desc,s.created_at desc limit 1
                """, exercise.get("exercise_id"), member, id));
        }
        result.put("exercises", exercises);
        if (result.get("state").equals("COMPLETED")) {
            result.put("records", db.list("""
                select p.metric,p.score,e.name,s.weight_kg,s.reps,s.duration_seconds from personal_records p
                join exercises e on e.id=p.exercise_id join workout_sets s on s.id=p.set_id where p.workout_id=?
                """, id));
            result.put("award", db.first("select amount,state from xp_awards where workout_id=?", id));
            result.put("next", plans.next(member));
        }
        return result;
    }

    @Transactional
    void exercise(long member, long id, ExerciseChange input) {
        db.lock(member);
        var row = owned(member, id);
        db.required("select id from exercises where id=?", input.exerciseId);
        if (input.replace != null) {
            db.required("select id from workout_exercises where workout_id=? and id=?", id, input.replace);
            if (db.count("select count(*) from workout_sets where workout_exercise_id=?", input.replace) != 0)
                throw ApiProblem.conflict("Remove the exercise's sets before substituting it.");
            db.write("update workout_exercises set exercise_id=? where workout_id=? and id=?", input.exerciseId, id, input.replace);
        } else {
            if (db.count("select count(*) from workout_exercises where workout_id=?", id) >= 30) throw ApiProblem.bad("This workout already has 30 exercises.");
            db.write("""
                insert into workout_exercises select ?,?,?,coalesce(max(position)+1,0) from workout_exercises where workout_id=?
                """, UUID.randomUUID(), id, input.exerciseId, id);
        }
        if (row.get("state").equals("COMPLETED")) records(member);
    }

    @Transactional
    void removeExercise(long member, long workout, UUID exercise) {
        db.lock(member);
        owned(member, workout);
        db.required("select id from workout_exercises where workout_id=? and id=?", workout, exercise);
        if (db.count("select count(*) from workout_sets where workout_exercise_id=?", exercise) != 0)
            throw ApiProblem.conflict("Remove the exercise's sets before removing it.");
        db.write("delete from workout_exercises where workout_id=? and id=?", workout, exercise);
    }

    @Transactional
    Map<String, Object> set(long member, long workout, UUID set, SetInput input) {
        db.lock(member);
        var row = owned(member, workout);
        if (!observe(workout, input.actionId)) return data("status","SYNCED","duplicate",true);
        if (input.reps == 0 && input.duration == 0) throw ApiProblem.bad("Enter reps or a duration.");
        var exercise = db.required("""
            select e.metric from workout_exercises we join exercises e on e.id=we.exercise_id
            where we.id=? and we.workout_id=?
            """, input.exercise, workout);
        if (exercise.get("metric").equals("TIMED") && input.duration == 0) throw ApiProblem.bad("Enter a duration for this exercise.");
        if (exercise.get("metric").equals("REPS") && input.reps == 0) throw ApiProblem.bad("Enter reps for this exercise.");
        if (db.write("""
            insert into workout_sets(id,workout_id,workout_exercise_id,reps,weight_kg,duration_seconds,effort,working,notes)
            values (?,?,?,?,?,?,?,?,?) on conflict(id) do update set reps=excluded.reps,weight_kg=excluded.weight_kg,
            duration_seconds=excluded.duration_seconds,effort=excluded.effort,working=excluded.working,notes=excluded.notes
            where workout_sets.workout_id=excluded.workout_id and workout_sets.workout_exercise_id=excluded.workout_exercise_id
            """, set, workout, input.exercise, input.reps, input.weight, input.duration, input.effort, input.working, input.notes) == 0)
            throw ApiProblem.conflict("This set belongs to another workout exercise.");
        if (row.get("state").equals("COMPLETED")) {
            if (db.count("select count(*) from workout_sets where workout_id=? and working", workout) == 0)
                throw ApiProblem.conflict("Keep at least one working set or delete the completed workout.");
            records(member);
        }
        return data("status","SYNCED","duplicate",false);
    }

    @Transactional
    void deleteSet(long member, long workout, UUID set, UUID actionId) {
        db.lock(member);
        var row = owned(member, workout);
        if (!observe(workout, actionId)) return;
        int deleted = db.write("delete from workout_sets where workout_id=? and id=?", workout, set);
        if (deleted > 0 && row.get("state").equals("COMPLETED")) {
            if (db.count("select count(*) from workout_sets where workout_id=? and working", workout) == 0)
                throw ApiProblem.conflict("Keep at least one working set or delete the completed workout.");
            records(member);
        }
    }

    private boolean observe(long workout, UUID action) {
        return db.write("insert into workout_sync_actions(workout_id,action_id) values (?,?) on conflict do nothing", workout, action) > 0;
    }

    @Transactional
    Map<String, Object> finish(long member, long workout, Finish input, boolean edit) {
        db.lock(member);
        var row = owned(member, workout);
        boolean completed = row.get("state").equals("COMPLETED");
        if (completed && !edit) {
            var summary = get(member, workout);
            summary.put("already_completed", true);
            return summary;
        }
        if (!completed && edit) throw ApiProblem.conflict("Complete the workout before editing its summary.");
        if (input.date.isAfter(plans.today())) throw ApiProblem.bad("A completed workout cannot be dated in the future.");
        if (db.count("select count(*) from workout_sets where workout_id=? and working", workout) == 0)
            throw ApiProblem.bad("Log at least one working set before completing this workout.");
        int oldSeconds = integer(row, "elapsed_seconds");
        int seconds = completed ? (input.elapsedSeconds == null ? oldSeconds : input.elapsedSeconds)
            : integer(db.required("select least(604800,greatest(0,extract(epoch from now()-started_at)::int)) seconds from workouts where id=?", workout), "seconds");
        LocalDate old = date(row,"workout_day");
        db.write("""
            update workouts set workout_day=?,state='COMPLETED',completed_at=coalesce(completed_at,now()),elapsed_seconds=?,notes=? where id=?
            """, input.date, seconds, input.notes, workout);
        if (row.get("session_id") != null) db.write("update scheduled_sessions set state='COMPLETED' where id=?", row.get("session_id"));
        records(member);
        if (!completed || !old.equals(input.date) || seconds != oldSeconds) {
            rewards.workoutAward(member, workout, input.date, seconds, !completed || seconds != oldSeconds);
            if (!old.equals(input.date)) rewards.rebalance(member, old);
        }
        return get(member, workout);
    }

    @Transactional
    void delete(long member, long workout) {
        db.lock(member);
        var row = owned(member, workout);
        db.write("delete from workouts where id=?", workout);
        if (row.get("session_id") != null) db.write("update scheduled_sessions set state='SCHEDULED' where id=?", row.get("session_id"));
        records(member);
        rewards.rebalance(member, date(row,"workout_day"));
    }

    void records(long member) {
        db.write("delete from personal_records where member_id=?", member);
        db.write("""
            insert into personal_records(member_id,exercise_id,set_id,workout_id,achieved_on,metric,score)
            with scored as (
              select w.member_id,we.exercise_id,s.id set_id,w.id workout_id,w.workout_day,w.completed_at,s.created_at,
                case when e.metric='TIMED' then 'DURATION' when s.weight_kg=0 then 'BODYWEIGHT_REPS' else 'EST_1RM' end metric,
                case when e.metric='TIMED' then s.duration_seconds when s.weight_kg=0 then s.reps
                  else round(s.weight_kg*(1+s.reps/30.0),3) end score
              from workouts w join workout_sets s on s.workout_id=w.id join workout_exercises we on we.id=s.workout_exercise_id
              join exercises e on e.id=we.exercise_id where w.member_id=? and w.state='COMPLETED' and s.working
            ), ranked as (
              select *,max(score) over(partition by exercise_id,metric order by workout_day,completed_at,created_at,set_id
                rows between unbounded preceding and 1 preceding) previous from scored
            )
            select member_id,exercise_id,set_id,workout_id,workout_day,metric,score from ranked where score>coalesce(previous,0)
            """, member);
    }

    @Transactional
    Map<String, Object> today(long member) {
        LocalDate day = plans.today();
        LocalDate monday = monday(day);
        var active = db.first("select id,title,session_id,started_at,workout_day from workouts where member_id=? and state='ACTIVE'", member);
        if (active != null && active.get("session_id") != null) {
            active.putAll(db.required("select context,minutes from scheduled_sessions where id=?", active.get("session_id")));
        }
        if (active != null && day.equals(date(active,"workout_day"))) {
            active.put("exercise_slugs", db.jdbc.queryForList("""
                select e.slug from workout_exercises we join exercises e on e.id=we.exercise_id
                where we.workout_id=? order by we.position
                """, String.class, active.get("id")));
        }
        var next = plans.next(member, day);
        boolean scheduledToday = next != null && day.equals(date(next,"scheduled_on"));
        if (scheduledToday) {
            next.put("exercise_slugs", db.jdbc.queryForList("""
                select e.slug from session_exercises se join exercises e on e.id=se.exercise_id
                where se.session_id=? order by se.position
                """, String.class, next.get("id")));
        }
        var quests = rewards.quests(member);
        return data("date",day, "active",active, "next",next, "scheduled_today",scheduledToday,
            "weekly_count", db.count("select count(*) from workouts where member_id=? and state='COMPLETED' and workout_day between ? and ?",
                member, monday, monday.plusDays(6)),
            "weekly_target", plans.target(member, monday),
            "quest", quests.stream().filter(q -> q.get("completed_at")==null && "DAILY".equals(q.get("recurrence")))
                .findFirst().orElse(quests.getFirst()));
    }
}

@RestController
@RequestMapping("/api")
class Workouts {
    private final WorkoutService workouts;
    Workouts(WorkoutService workouts) { this.workouts = workouts; }

    @GetMapping("/today") Object today(@AuthenticationPrincipal SecurityConfig.Viewer v) { return workouts.today(v.id()); }
    @PostMapping("/workouts") Object start(@AuthenticationPrincipal SecurityConfig.Viewer v, @Valid @RequestBody WorkoutService.Start input) { return workouts.start(v.id(),input); }
    @GetMapping("/workouts/{id}") Object workout(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id) { return workouts.get(v.id(),id); }
    @PostMapping("/workouts/{id}/exercises") void exercise(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id, @Valid @RequestBody WorkoutService.ExerciseChange input) { workouts.exercise(v.id(),id,input); }
    @DeleteMapping("/workouts/{id}/exercises/{exercise}") void removeExercise(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id, @PathVariable UUID exercise) { workouts.removeExercise(v.id(),id,exercise); }
    @PutMapping("/workouts/{id}/sets/{set}") Object set(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id, @PathVariable UUID set, @Valid @RequestBody WorkoutService.SetInput input) { return workouts.set(v.id(),id,set,input); }
    @DeleteMapping("/workouts/{id}/sets/{set}") void deleteSet(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id, @PathVariable UUID set, @RequestParam UUID actionId) { workouts.deleteSet(v.id(),id,set,actionId); }
    @PostMapping("/workouts/{id}/complete") Object finish(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id, @Valid @RequestBody WorkoutService.Finish input) { return workouts.finish(v.id(),id,input,false); }
    @PatchMapping("/workouts/{id}") Object edit(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id, @Valid @RequestBody WorkoutService.Finish input) { return workouts.finish(v.id(),id,input,true); }
    @DeleteMapping("/workouts/{id}") void delete(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id) { workouts.delete(v.id(),id); }
}
