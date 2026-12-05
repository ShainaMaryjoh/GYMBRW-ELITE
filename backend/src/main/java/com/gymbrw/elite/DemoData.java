package com.gymbrw.elite;

import java.math.BigDecimal;
import java.util.*;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@ConditionalOnProperty(name="gymbrw.demo-enabled", havingValue="true")
class DemoData implements ApplicationRunner {
    final Db db;
    final Members members;
    final AccountService accounts;
    final PlanningService plans;
    final RewardsService rewards;
    final EliteApplication.Rules rules;

    DemoData(Db db, Members members, AccountService accounts, PlanningService plans, RewardsService rewards, EliteApplication.Rules rules) {
        this.db = db;
        this.members = members;
        this.accounts = accounts;
        this.plans = plans;
        this.rewards = rewards;
        this.rules = rules;
    }

    @Override @Transactional
    public void run(ApplicationArguments args) {
        if (rules.demoMemberPassword().length()<10 || rules.demoReviewerPassword().length()<10)
            throw new IllegalArgumentException("Set both DEMO_MEMBER_PASSWORD and DEMO_REVIEWER_PASSWORD before enabling demo mode.");
        if (!members.existsByEmail("reviewer@gymbrw.test")) accounts.create("Demo Reviewer","reviewer@gymbrw.test",rules.demoReviewerPassword(),"REVIEWER");
        if (members.existsByEmail("member@gymbrw.test")) return;
        long member = accounts.create("Alex Reyes","member@gymbrw.test",rules.demoMemberPassword(),"MEMBER").id;
        plans.saveProfile(member, new PlanningService.Assessment("INTERMEDIATE","Prefer not to say",new BigDecimal("174"),new BigDecimal("73"),
            "GYM",30,List.of(1,3,5),List.of("DACS-001","BARBELL","DUMBBELLS"),"STRENGTH",new BigDecimal("5"),3));
        var exercises = db.jdbc.queryForList("""
            select id from exercises where slug in ('back-squat','barbell-press','single-arm-cable-row')
            order by case slug when 'back-squat' then 1 when 'barbell-press' then 2 else 3 end
            """, Long.class);
        long routine = plans.saveRoutine(member,null,new PlanningService.Routine("Full Body Strength","GYM",30,exercises));
        plans.schedule(member,new PlanningService.Schedule(routine,plans.today()));
        plans.schedule(member,new PlanningService.Schedule(routine,plans.today().plusDays(2)));
        var roster = List.of("Maya Lee","Devon Rivera","Nia Cruz","Eli Santos","Robin Tan","Sam Garcia","Jamie Lim","Casey Ramos","Ari Flores");
        for (int index=0; index<roster.size(); index++) {
            long id = accounts.create(roster.get(index),"roster-"+index+"@gymbrw.test",UUID.randomUUID().toString(),"MEMBER").id;
            for (int day=1; day<=roster.size()-index; day++) {
                var dates = plans.today().minusDays(day);
                long quest = db.insert("""
                    insert into member_quests(member_id,quest_code,quest_day,target,progress,completed_at) values (?,'PUSH_UP',?,20,20,now())
                    """, id,dates);
                db.write("""
                    insert into xp_awards(member_id,quest_id,category,earned_on,requested,amount,state) values (?,?,'STRENGTH',?,30,0,'CAPPED')
                    """, id,quest,dates);
                rewards.rebalance(id,dates);
            }
        }
    }
}
