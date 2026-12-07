package com.gymbrw.elite;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.transaction.annotation.Transactional;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = {"gymbrw.demo-enabled=false", "gymbrw.zone=Asia/Manila"})
@Import(WarmUpBoundaryIT.TestClock.class)
@Transactional
class WarmUpBoundaryIT {
    @Autowired AccountService accounts;
    @Autowired PlanningService plans;
    @Autowired WorkoutService workouts;
    @Autowired CheckInService calendar;
    @Autowired BoundaryClock clock;
    @Autowired Db db;

    @Test void warmUpUsesTheEditedSessionAtMidnightAndTheSavedWorkoutAfterStarting() {
        long member = accounts.create("Warm-up boundary test", UUID.randomUUID() + "@example.test",
            "Boundary-Password-123", "MEMBER").id;
        long goblet = exercise("goblet-squat"), squat = exercise("back-squat"), calf = exercise("calf-raise");
        long curl = exercise("cable-curl"), row = exercise("single-arm-cable-row");
        long routine = plans.saveRoutine(member, null, new PlanningService.Routine("Tomorrow session", "GYM", 30, List.of(goblet)));
        LocalDate tomorrow = LocalDate.of(2026, 12, 8);
        long session = plans.schedule(member, new PlanningService.Schedule(routine, tomorrow));
        plans.saveSessionExercises(member, session, List.of(goblet, squat, calf));
        plans.saveRoutine(member, routine, new PlanningService.Routine("Changed template", "GYM", 30, List.of(curl)));

        var before = workouts.today(member);
        assertEquals(tomorrow.minusDays(1), before.get("date"));
        assertEquals(false, before.get("scheduled_today"));
        assertNull(((Map<?, ?>) before.get("next")).get("exercise_slugs"));

        clock.time = clock.time.plusSeconds(1);
        var after = workouts.today(member);
        assertEquals(tomorrow, after.get("date"));
        assertEquals(true, after.get("scheduled_today"));
        assertEquals(List.of("goblet-squat", "back-squat", "calf-raise"), ((Map<?, ?>) after.get("next")).get("exercise_slugs"));

        var active = workouts.start(member, new WorkoutService.Start(session, null, null));
        long workoutId = Db.number(active, "id");
        UUID selection = (UUID) ((Map<?, ?>) ((List<?>) active.get("exercises")).getFirst()).get("id");
        workouts.exercise(member, workoutId, new WorkoutService.ExerciseChange(row, selection));
        var today = workouts.today(member);
        assertNull(today.get("next"));
        assertEquals(List.of("single-arm-cable-row", "back-squat", "calf-raise"), ((Map<?, ?>) today.get("active")).get("exercise_slugs"));
        var day = calendar.calendar(member, tomorrow, tomorrow, true);
        var logged = (Map<?, ?>) ((List<?>) day.get("workouts")).getFirst();
        assertEquals(List.of("single-arm-cable-row", "back-squat", "calf-raise"), logged.get("exercise_slugs"));
        assertEquals(0L, logged.get("sets"));
    }

    private long exercise(String slug) { return Db.number(db.required("select id from exercises where slug=?", slug), "id"); }

    @TestConfiguration
    static class TestClock {
        @Bean @Primary BoundaryClock boundaryClock() { return new BoundaryClock(); }
    }

    static class BoundaryClock extends Clock {
        Instant time = Instant.parse("2026-12-07T15:59:59Z");
        @Override public ZoneId getZone() { return ZoneId.of("Asia/Manila"); }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(time, zone); }
        @Override public Instant instant() { return time; }
    }
}
