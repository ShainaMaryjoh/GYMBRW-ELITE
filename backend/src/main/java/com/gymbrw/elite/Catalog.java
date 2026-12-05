package com.gymbrw.elite;

import static com.gymbrw.elite.Db.*;

import java.time.Clock;
import java.time.LocalDate;
import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.*;

@Service
class CatalogService {
    final Db db;
    final Clock clock;
    final EliteApplication.Rules rules;

    CatalogService(Db db, Clock clock, EliteApplication.Rules rules) {
        this.db = db;
        this.clock = clock;
        this.rules = rules;
    }

    List<Map<String, Object>> exercises() {
        var exercises = db.list("""
            select e.*,eq.code equipment_code,eq.name equipment,eq.portable,ee.attachment,
              coalesce((select string_agg(m.name,', ' order by m.name) from exercise_muscles em
                join muscles m on m.code=em.muscle_code where em.exercise_id=e.id and em.direct),'') primary_muscles,
              coalesce((select string_agg(m.name,', ' order by m.name) from exercise_muscles em
                join muscles m on m.code=em.muscle_code where em.exercise_id=e.id and not em.direct),'') secondary_muscles,
              coalesce((select string_agg(em.muscle_code,',') from exercise_muscles em where em.exercise_id=e.id and em.direct),'') primary_codes,
              coalesce((select string_agg(em.muscle_code,',') from exercise_muscles em where em.exercise_id=e.id),'') muscle_codes
            from exercises e left join exercise_equipment ee on ee.exercise_id=e.id
            left join equipment eq on eq.code=ee.equipment_code order by e.name
            """);
        return exercises;
    }

    Map<String, Object> machine(String code) {
        var normalized = code.strip().toUpperCase(Locale.ROOT);
        var machine = db.first("select * from equipment where code=?", normalized);
        if (machine == null) throw ApiProblem.missing("Equipment code not recognized. Check the label and try again.");
        machine.put("exercises", exercises().stream().filter(e -> normalized.equals(e.get("equipment_code"))).toList());
        return machine;
    }

    List<Map<String, Object>> recovery(long member, int days) {
        if (days != 7 && days != 30) throw ApiProblem.bad("Choose 7 or 30 days.");
        LocalDate today = LocalDate.now(clock);
        var logs = db.list("""
            select em.muscle_code,em.direct,e.name,w.id workout_id,w.workout_day,
              count(*) sets,sum((case when em.direct then 1.0 else 0.4 end)*coalesce(s.effort/7.0,1.0)) load,
              greatest(0,extract(epoch from (now() - (
                (w.workout_day + (w.completed_at at time zone ?)::time) at time zone ?
              )))/3600.0) hours
            from workouts w join workout_sets s on s.workout_id=w.id join workout_exercises we on we.id=s.workout_exercise_id
            join exercises e on e.id=we.exercise_id join exercise_muscles em on em.exercise_id=e.id
            where w.member_id=? and w.state='COMPLETED' and s.working and w.workout_day between ? and ?
            group by em.muscle_code,em.direct,e.name,w.id order by w.workout_day desc,w.id desc,e.name
            """, clock.getZone().getId(), clock.getZone().getId(), member, today.minusDays(Math.max(days, (rules.recoveryHours()+23)/24)-1), today);
        var result = db.list("select * from muscles order by name");
        for (var muscle : result) {
            var contributing = logs.stream().filter(log -> log.get("muscle_code").equals(muscle.get("code"))).toList();
            var volume = contributing.stream().filter(log -> !date(log,"workout_day").isBefore(today.minusDays(days-1))).toList();
            var recent = contributing.stream().filter(log -> ((Number) log.get("hours")).doubleValue() < rules.recoveryHours()).toList();
            double score = recent.stream().mapToDouble(log -> ((Number) log.get("load")).doubleValue()
                * (1 - ((Number) log.get("hours")).doubleValue()/rules.recoveryHours())).sum();
            long direct = sets(volume, true);
            long indirect = sets(volume, false);
            String latest = volume.isEmpty() ? null : date(volume.getFirst(), "workout_day").toString();
            String status = volume.isEmpty() && recent.isEmpty() ? "No Recent Data"
                : score >= rules.recoveryFatiguedScore() ? "Fatigued" : score >= 0.5 ? "Recovering" : "Ready";
            String reason = switch (status) {
                case "No Recent Data" -> "No working sets logged in the selected period.";
                case "Ready" -> "Recent training load has eased.";
                default -> sets(recent,true) + " direct and " + sets(recent,false) + " indirect sets in the last " + rules.recoveryHours() + " hours.";
            };
            muscle.putAll(data("direct",direct,"indirect",indirect,"last_trained",latest,"status",status,"reason",reason,"logs",volume));
        }
        return result;
    }

    private long sets(List<Map<String, Object>> logs, boolean direct) {
        return logs.stream().filter(log -> log.get("direct").equals(direct)).mapToLong(log -> number(log,"sets")).sum();
    }
}

@RestController
@RequestMapping("/api")
class Catalog {
    final CatalogService catalog;
    final Db db;
    Catalog(CatalogService catalog, Db db) { this.catalog = catalog; this.db = db; }
    @GetMapping("/exercises") Object exercises() { return catalog.exercises(); }
    @GetMapping("/equipment") Object equipment() { return db.list("select * from equipment order by name"); }
    @GetMapping("/equipment/{code}") Object machine(@PathVariable String code) { return catalog.machine(code); }
    @GetMapping("/recovery") Object recovery(@AuthenticationPrincipal SecurityConfig.Viewer v, @RequestParam(defaultValue="7") int days) { return catalog.recovery(v.id(), days); }
}
