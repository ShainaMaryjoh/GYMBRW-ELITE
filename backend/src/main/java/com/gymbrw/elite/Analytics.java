package com.gymbrw.elite;

import static com.gymbrw.elite.Db.*;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.function.ToDoubleFunction;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.*;

@Service
class AnalyticsService {
    static final List<String> MEASURES = List.of("weight_kg", "waist_cm", "chest_cm", "arms_cm");
    final Db db;
    final CheckInService checkIns;
    final PlanningService plan;

    AnalyticsService(Db db, CheckInService checkIns, PlanningService plan) {
        this.db = db;
        this.checkIns = checkIns;
        this.plan = plan;
    }

    Map<String, Object> range(long member, LocalDate from, LocalDate to) {
        if (from.isAfter(to) || to.isAfter(from.plusYears(5))) throw ApiProblem.bad("Choose a valid range of up to five years.");
        var measurements = checkIns.measurements(member,from,to);
        var changes = MEASURES.stream().map(metric -> change(measurements,metric)).toList();
        var weekly = db.list("""
            select s.d::date week,coalesce(w.workouts,0) workouts,
              coalesce((select target from weekly_targets where member_id=? and effective_week<=s.d::date
                    order by effective_week desc limit 1),3) target
            from generate_series(?::date,?::date,interval '1 week') s(d)
            left join (select date_trunc('week',workout_day::timestamp)::date week,count(*) workouts from workouts
                where member_id=? and state='COMPLETED' and workout_day between ? and ? group by 1) w on w.week=s.d::date
            order by s.d
            """, member,monday(from),monday(to),member,from,to);
        var totals = db.required("""
            select count(*) workouts,count(distinct workout_day) active_days,coalesce(sum(elapsed_seconds),0) seconds,
             (select count(*) from personal_records where member_id=? and achieved_on between ? and ?) records
             from workouts where member_id=? and state='COMPLETED' and workout_day between ? and ?
            """, member,from,to,member,from,to);
        var strength = db.list("""
            with comparable as (
               select e.id,e.name,w.id workout_id,w.workout_day,s.reps,s.weight_kg,
                     row_number() over(partition by e.id,s.reps order by w.workout_day,w.completed_at,s.created_at,s.id) original,
                     row_number() over(partition by e.id,s.reps order by w.workout_day desc,w.completed_at desc,s.created_at desc,s.id desc) latest
               from workout_sets s join workout_exercises we on we.id=s.workout_exercise_id join exercises e on e.id=we.exercise_id
               join workouts w on w.id=s.workout_id
               where w.member_id=? and w.state='COMPLETED' and s.working and e.metric='REPS'
                  and s.weight_kg>0 and w.workout_day between ? and ?
            )
            select a.name,a.reps,a.workout_day first_day,b.workout_day last_day,
                   a.weight_kg first_weight,b.weight_kg last_weight,b.workout_id
            from comparable a join comparable b on b.id=a.id and b.reps=a.reps and b.latest=1
            where a.original=1 and a.workout_id<>b.workout_id order by b.workout_day desc,a.name,a.reps limit 40
            """, member,from,to);
        var records = db.list("""
            select p.achieved_on,p.metric,p.workout_id,e.name,s.weight_kg,s.reps,s.duration_seconds
            from personal_records p join exercises e on e.id=p.exercise_id join workout_sets s on s.id=p.set_id
            where p.member_id=? and p.achieved_on between ? and ? order by p.achieved_on desc,p.workout_id,p.score desc limit 100
            """, member,from,to);
        return data("from",from,"to",to,"weekly",weekly,"totals",totals,"measurements",measurements,
            "changes",changes,"strength",strength,"records",records,"streaks",streaks(member));
    }

    private Map<String, Object> change(List<Map<String, Object>> all, String metric) {
        var rows = all.stream().filter(row -> row.get(metric)!=null).toList();
        if (rows.isEmpty()) return data("metric",metric,"count",0);
        var first = rows.getFirst();
        var last = rows.getLast();
        var a = (BigDecimal) first.get(metric);
        var b = (BigDecimal) last.get(metric);
        return data("metric",metric,"count",rows.size(),"first",a,"last",b,"first_day",first.get("measured_on"),
            "last_day",last.get("measured_on"),"delta",b.subtract(a));
    }

    private Map<String, Object> streaks(long member) {
        LocalDate today = plan.today();
        var dates = db.jdbc.queryForList("""
            select distinct workout_day from workouts where member_id=? and state='COMPLETED' and workout_day<=? order by workout_day
            """, java.sql.Date.class, member,today).stream().map(java.sql.Date::toLocalDate).toList();
        var weeks = db.jdbc.queryForList("""
            select week from (
               select date_trunc('week',workout_day::timestamp)::date week,count(*) workouts from workouts
               where member_id=? and state='COMPLETED' and workout_day<=? group by 1
            ) w where workouts>=coalesce((select target from weekly_targets where member_id=? and effective_week<=w.week
                order by effective_week desc limit 1),3) order by week
            """, java.sql.Date.class, member,today,member).stream().map(java.sql.Date::toLocalDate).toList();
        return data("workout_days",sequence(dates, today,1), "weekly_goals",sequence(weeks,monday(today),7));
    }

    private Map<String, Object> sequence(List<LocalDate> dates, LocalDate recent, int interval) {
        int longest = 0;
        int run = 0;
        LocalDate last = null;
        for (var date : dates) {
            run = last != null && last.plusDays(interval).equals(date) ? run+1 : 1;
            longest = Math.max(longest,run);
            last = date;
        }
        return data("current", last != null && !last.isBefore(recent.minusDays(interval)) ? run : 0,"longest",longest);
    }

    Map<String, Object> months(long member, YearMonth a, YearMonth b, int year) {
        if (year < 1900 || year > 2200) throw ApiProblem.bad("Select a year between 1900 and 2200.");
        var months = db.list("""
            with dates as (select generate_series(make_date(?,1,1)::timestamp,make_date(?,12,1)::timestamp,interval '1 month')::date as month_start),
            work as (select date_trunc('month',workout_day::timestamp)::date as month_start,count(*) workouts,sum(elapsed_seconds) seconds
                from workouts where member_id=? and state='COMPLETED' group by 1),
            records as (select date_trunc('month',achieved_on::timestamp)::date as month_start,count(*) records
                from personal_records where member_id=? group by 1),
            sessions as (select date_trunc('month',scheduled_on::timestamp)::date as month_start,count(*) scheduled,
                count(*) filter(where state='COMPLETED') completed from scheduled_sessions where member_id=? group by 1)
            select d.month_start as "month",coalesce(workouts,0) workouts,coalesce(seconds,0) seconds,
               coalesce(records.records,0) records,coalesce(scheduled,0) scheduled,coalesce(completed,0) completed,
               round(100.0*completed/nullif(scheduled,0),1) consistency
            from dates d left join work using(month_start) left join records using(month_start) left join sessions using(month_start)
            order by d.month_start
            """, year,year,member,member,member);
        var bestWorkouts = best(months, row -> number(row,"workouts"), "workouts");
        var bestRecords = best(months, row -> number(row,"records"), "records");
        var consistent = best(months.stream().filter(row -> row.get("consistency")!=null).toList(),
            row -> ((Number)row.get("consistency")).doubleValue(), "scheduled");
        return data("first", month(member,a), "last", month(member,b),
            "highlights",data("workouts",bestWorkouts,"records",bestRecords,"consistency",consistent));
    }

    private Map<String, Object> best(List<Map<String, Object>> rows, ToDoubleFunction<Map<String, Object>> score, String positive) {
        return rows.stream().filter(row -> number(row,positive)>0).max(Comparator.comparingDouble(score)).orElse(null);
    }

    private Map<String, Object> month(long member, YearMonth month) {
        var a = month.atDay(1);
        var b = month.atEndOfMonth();
        return db.required("""
            select ?::date as "month",w.workouts,w.seconds,
                (select count(*) from personal_records where member_id=? and achieved_on between ? and ?) records,
                s.scheduled,s.completed,round(100.0*s.completed/nullif(s.scheduled,0),1) consistency
            from (
                select count(*) scheduled,count(*) filter(where state='COMPLETED') completed from scheduled_sessions
                where member_id=? and scheduled_on between ? and ?
            ) s cross join (
                select count(*) workouts,coalesce(sum(elapsed_seconds),0) seconds from workouts
                where member_id=? and state='COMPLETED' and workout_day between ? and ?
            ) w
            """, a,member,a,b,member,a,b,member,a,b);
    }
}

@RestController
@RequestMapping("/api/analytics")
class Analytics {
    final AnalyticsService analytics;
    Analytics(AnalyticsService analytics) { this.analytics=analytics; }
    @GetMapping
    Object range(@AuthenticationPrincipal SecurityConfig.Viewer v,@RequestParam LocalDate from,@RequestParam LocalDate to) {
        return analytics.range(v.id(),from,to);
    }
    @GetMapping("/months")
    Object months(@AuthenticationPrincipal SecurityConfig.Viewer v,@RequestParam YearMonth first,@RequestParam YearMonth last,@RequestParam int year) {
        return analytics.months(v.id(),first,last,year);
    }
}
