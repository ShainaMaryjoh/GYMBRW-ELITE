package com.gymbrw.elite;

import static com.gymbrw.elite.Db.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.*;
import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@Service
class RewardsService {
    static final List<String> TIERS = List.of("E", "D", "C", "B", "A", "S");
    final Db db;
    final Clock clock;
    final EliteApplication.Rules rules;

    RewardsService(Db db, Clock clock, EliteApplication.Rules rules) {
        this.db = db;
        this.clock = clock;
        this.rules = rules;
        if (rules.tierWorkouts().size()!=TIERS.size() || rules.xpPerLevel()<=0 || rules.xpDailyCap()<0 || rules.xpWorkout()<=0
                || rules.recoveryHours()<=0 || rules.minimumWorkoutSeconds()<0 || rules.maximumWorkoutSeconds()<rules.minimumWorkoutSeconds())
            throw new IllegalArgumentException("Check the configured XP, tier and recovery rules.");
    }

    void notify(long member, String event, String message, String href) {
        db.write("insert into notifications(member_id,event_key,message,href) values (?,?,?,?) on conflict do nothing", member, event, message, href);
    }

    Map<String, Object> rank(long member) {
        long xp = db.count("select coalesce(sum(amount),0) from xp_awards where member_id=? and state='AWARDED'", member);
        long count = db.count("""
            select count(*) from workouts w left join activity_reviews ar on ar.workout_id=w.id
            where w.member_id=? and w.state='COMPLETED' and (ar.status is null or ar.status='APPROVED')
            """, member);
        boolean assessed = db.count("select count(*) from profiles where member_id=? and assessment_id is not null", member) > 0;
        int tier = 0;
        for (int i = 1; assessed && i < TIERS.size(); i++) if (count >= rules.tierWorkouts().get(i)) tier = i;
        return data("tier", TIERS.get(tier), "tier_index", tier, "xp", xp, "level", xp / rules.xpPerLevel() + 1,
            "xp_per_level", rules.xpPerLevel(), "workouts", count, "assessed", assessed,
            "next_tier", tier+1<TIERS.size() ? TIERS.get(tier+1) : null,
            "next_workouts", tier+1<TIERS.size() ? rules.tierWorkouts().get(tier+1) : null,
            "milestones", db.list("select tier,achieved_at from tier_milestones where member_id=? order by achieved_at, position(tier in 'EDCBAS')", member));
    }

    void milestones(long member) {
        var rank = rank(member);
        if (!Boolean.TRUE.equals(rank.get("assessed"))) return;
        for (int i = 0; i <= integer(rank, "tier_index"); i++) {
            String tier = TIERS.get(i);
            if (db.write("insert into tier_milestones(member_id,tier) values (?,?) on conflict do nothing", member, tier) > 0)
                notify(member, "tier:" + tier, tier + " Rank unlocked", "/profile");
        }
    }

    void rebalance(long member, LocalDate day) {
        long previousLevel = number(rank(member), "level");
        int remaining = rules.xpDailyCap();
        for (var award : db.list("""
            select * from xp_awards where member_id=? and earned_on=? and state in ('AWARDED','CAPPED') order by id
            """, member, day)) {
            int amount = Math.min(remaining, integer(award, "requested"));
            remaining -= amount;
            String state = amount > 0 ? "AWARDED" : "CAPPED";
            db.write("update xp_awards set amount=?,state=? where id=?", amount, state, award.get("id"));
            if (amount > 0 && integer(award, "amount") == 0)
                notify(member, "xp:" + award.get("id"), "+" + amount + " XP awarded", "/quests");
        }
        long newLevel = number(rank(member), "level");
        if (newLevel > previousLevel)
            notify(member, "level:" + newLevel, "Level " + newLevel + " unlocked", "/profile");
        milestones(member);
    }

    void workoutAward(long member, long id, LocalDate day, int seconds, boolean reevaluate) {
        String reason = seconds < rules.minimumWorkoutSeconds() ? "Duration is below the configured minimum."
            : seconds > rules.maximumWorkoutSeconds() ? "Duration is above the configured maximum." : null;
        if (reevaluate) {
            if (reason == null) db.write("delete from activity_reviews where workout_id=?", id);
            else if (db.write("""
                insert into activity_reviews(workout_id,reason,status) values (?,?,'PENDING')
                on conflict(workout_id) do update set reason=excluded.reason,status='PENDING',reviewer_id=null,reviewed_at=null
                """, id, reason) > 0) notify(member, "review:" + id, "Workout XP is pending review", "/workouts/" + id + "/summary");
        }
        var review = db.first("select status from activity_reviews where workout_id=?", id);
        String state = review == null ? "CAPPED" : switch (review.get("status").toString()) {
            case "PENDING" -> "PENDING";
            case "REJECTED" -> "REJECTED";
            default -> "CAPPED";
        };
        db.write("""
            insert into xp_awards(member_id,workout_id,category,earned_on,requested,amount,state) values (?,?,'TRAINING',?,?,0,?)
            on conflict(workout_id) do update set earned_on=excluded.earned_on,state=excluded.state,amount=0
            """, member, id, day, rules.xpWorkout(), state);
        rebalance(member, day);
    }

    @Transactional
    List<Map<String, Object>> quests(long member) {
        db.lock(member);
        LocalDate today = today();
        db.write("""
            insert into member_quests(member_id,quest_code,quest_day,target)
            select p.member_id,q.code,case when q.recurrence='WEEKLY' then ?::date else ?::date end,
                case a.experience when 'ADVANCED' then q.default_target*2
                when 'INTERMEDIATE' then q.default_target*3/2 else q.default_target end
            from quests q cross join profiles p left join assessments a on a.id=p.assessment_id
            left join goals g on g.member_id=p.member_id where p.member_id=? and (q.recurrence='DAILY' or
                (p.assessment_id is not null and q.code=case when g.kind in ('ENDURANCE','WEIGHT_LOSS') then 'WEEKLY_WALK' else 'WEEKLY_SQUAT' end
                 and not exists (select 1 from member_quests mq join quests old on old.code=mq.quest_code
                   where mq.member_id=p.member_id and mq.quest_day=? and old.recurrence='WEEKLY')))
            on conflict do nothing
            """, monday(today), today, member, monday(today));
        return db.list("""
            select mq.*,q.name,q.unit,q.category,q.reward,q.recurrence,x.amount,x.state award_state from member_quests mq
            join quests q on q.code=mq.quest_code left join xp_awards x on x.quest_id=mq.id
            where mq.member_id=? and mq.quest_day=case when q.recurrence='WEEKLY' then ?::date else ?::date end
            order by q.recurrence,mq.id
            """, member, monday(today), today);
    }

    LocalDate today() { return LocalDate.now(clock); }

    record QuestInput(@Min(0) @Max(100000) int progress, @Min(1) @Max(10000) Integer target) {}

    @Transactional
    Map<String, Object> saveQuest(long member, long questId, QuestInput input) {
        db.lock(member);
        LocalDate today = today();
        var q = db.required("""
            select mq.*,q.name,q.reward,q.category from member_quests mq join quests q on q.code=mq.quest_code
            where mq.member_id=? and mq.id=? and mq.quest_day=case when q.recurrence='WEEKLY' then ?::date else ?::date end
            """, member, questId, monday(today), today);
        if (q.get("completed_at") != null) return award(questId, true);
        int target = input.target == null ? integer(q, "target") : input.target;
        boolean complete = input.progress >= target;
        db.write("update member_quests set progress=?,target=?,completed_at=case when ? then now() else null end where id=?",
            input.progress, target, complete, questId);
        if (!complete) return data("state", "IN_PROGRESS");
        db.write("""
            insert into xp_awards(member_id,quest_id,category,earned_on,requested,amount,state) values (?,?,?,?,?,0,'CAPPED')
            """, member, questId, q.get("category"), today, q.get("reward"));
        rebalance(member, today);
        notify(member, "quest:" + questId, q.get("name") + " completed", "/quests");
        return award(questId, false);
    }

    private Map<String, Object> award(long quest, boolean existing) {
        var row = db.required("select amount,state from xp_awards where quest_id=?", quest);
        row.put("already_awarded", existing);
        return row;
    }

    List<Map<String, Object>> leaders(String category) {
        return leaderboardRows(category, null);
    }

    Map<String, Object> standings(String category, long viewer) {
        var rows = leaderboardRows(category, viewer);
        var leaders = rows.stream().filter(row -> row.get("placement") != null).toList();
        var progress = rows.size() > leaders.size() ? rows.getLast() : null;
        if (progress != null && leaders.size() == 10) {
            var cutoff = leaders.getLast();
            // A tied score is enough when the viewer wins the member ID tie-break.
            long tieBreak = viewer < number(cutoff, "id") ? 0 : 1;
            progress.put("xp_to_top_ten", number(cutoff, "xp") - number(progress, "xp") + tieBreak);
        }
        return data("category", category, "leaders", leaders, "viewer_id", viewer, "progress", progress);
    }

    private List<Map<String, Object>> leaderboardRows(String category, Long viewer) {
        if (!Set.of("OVERALL","TRAINING","STRENGTH","ENDURANCE").contains(category)) throw ApiProblem.bad("Unknown leaderboard category.");
        var rows = db.list("""
            with eligible as (
                select m.id,m.full_name,p.avatar_key is not null has_avatar,sum(x.amount) xp
                from xp_awards x join members m on m.id=x.member_id join profiles p on p.member_id=m.id
                where x.state='AWARDED' and x.amount>0 and m.role='MEMBER' and (?='OVERALL' or x.category=?)
                group by m.id,p.avatar_key
            ), top_ten as (
                select eligible.*,row_number() over (order by xp desc,id) placement
                from eligible order by xp desc,id limit 10
            )
            select * from top_ten
            union all
            select m.id,m.full_name,p.avatar_key is not null,coalesce(e.xp,0),null
            from members m join profiles p on p.member_id=m.id left join eligible e on e.id=m.id
            where m.id=? and m.role='MEMBER' and not exists (select 1 from top_ten t where t.id=m.id)
            order by placement nulls last
            """, category, category, viewer);
        for (var row : rows) {
            row.put("tier", rank(number(row,"id")).get("tier"));
        }
        return rows;
    }

    List<Map<String, Object>> reviews() {
        return db.list("""
            select ar.*,w.member_id,w.title,w.elapsed_seconds,w.workout_day,m.full_name
            from activity_reviews ar join workouts w on w.id=ar.workout_id join members m on m.id=w.member_id
            order by (ar.status='PENDING') desc,w.id desc
            """);
    }

    @Transactional
    void review(long reviewer, long workout, String decision) {
        var row = db.required("select member_id from workouts where id=?", workout);
        long member = number(row, "member_id");
        if (reviewer == member) throw ApiProblem.bad("A different reviewer must decide on this activity.");
        db.lock(member);
        var locked = db.required("select workout_day from workouts where id=?", workout);
        if (db.write("""
            update activity_reviews set status=?,reviewer_id=?,reviewed_at=now() where workout_id=? and status='PENDING'
            """, decision, reviewer, workout) == 0) throw ApiProblem.conflict("This activity is no longer pending review.");
        db.write("update xp_awards set state=?,amount=0 where workout_id=?", decision.equals("APPROVED") ? "CAPPED" : "REJECTED", workout);
        rebalance(member, date(locked, "workout_day"));
        notify(member, "review:" + workout + ":" + decision, "Workout XP review " + decision.toLowerCase(Locale.ROOT), "/workouts/" + workout + "/summary");
    }
}

@RestController
@RequestMapping("/api")
class Rewards {
    record Decision(@NotNull @Pattern(regexp="APPROVED|REJECTED") String decision) {}
    final RewardsService rewards;
    final Db db;
    Rewards(RewardsService rewards, Db db) { this.rewards = rewards; this.db = db; }

    @GetMapping("/quests") Object quests(@AuthenticationPrincipal SecurityConfig.Viewer v) { return rewards.quests(v.id()); }
    @PutMapping("/quests/{id}") Object quest(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id, @Valid @RequestBody RewardsService.QuestInput input) { return rewards.saveQuest(v.id(), id, input); }
    @GetMapping("/leaderboards") Object leaderboard(@RequestParam(defaultValue="OVERALL") String category) { return rewards.leaders(category); }
    @GetMapping("/leaderboards/standings") Object standings(@AuthenticationPrincipal SecurityConfig.Viewer v, @RequestParam(defaultValue="OVERALL") String category) {
        return rewards.standings(category, v.id());
    }
    @GetMapping("/reviews") Object reviews() { return rewards.reviews(); }
    @PatchMapping("/reviews/{id}") void review(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id, @Valid @RequestBody Decision input) { rewards.review(v.id(), id, input.decision); }
    @GetMapping("/notifications")
    Object notifications(@AuthenticationPrincipal SecurityConfig.Viewer v) {
        LocalDate day = rewards.today();
        db.list("select id,title from scheduled_sessions where member_id=? and scheduled_on=? and state='SCHEDULED'", v.id(), day)
            .forEach(s -> rewards.notify(v.id(), "reminder:" + s.get("id") + ":" + day, s.get("title") + " is scheduled today", "/today"));
        var quests = rewards.quests(v.id());
        if (quests.stream().anyMatch(q -> q.get("completed_at") == null && "DAILY".equals(q.get("recurrence"))))
            rewards.notify(v.id(), "quests:" + day, "You have unfinished daily quests", "/quests");
        if (quests.stream().anyMatch(q -> q.get("completed_at") == null && "WEEKLY".equals(q.get("recurrence"))))
            rewards.notify(v.id(), "challenge:" + monday(day), "Your weekly challenge is in progress", "/quests");
        return db.list("select * from notifications where member_id=? order by id desc limit 100", v.id());
    }
    @PatchMapping("/notifications/{id}")
    void read(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable long id) {
        db.write("update notifications set read_at=coalesce(read_at,now()) where id=? and member_id=?", id, v.id());
    }
}
