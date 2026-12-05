package com.gymbrw.elite;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
@EnableConfigurationProperties(EliteApplication.Rules.class)
public class EliteApplication {
    public static void main(String[] args) { SpringApplication.run(EliteApplication.class, args); }

    @Bean Clock trainingClock(Rules rules) { return Clock.system(rules.zone()); }

    @ConfigurationProperties("gymbrw")
    public record Rules(ZoneId zone, String privateDirectory, String publicOrigin, String recoverySender, boolean demoEnabled,
                        String demoMemberPassword, String demoReviewerPassword, int xpDailyCap, int xpWorkout, int xpPerLevel,
                        int minimumWorkoutSeconds, int maximumWorkoutSeconds, List<Integer> tierWorkouts,
                        int recoveryHours, double recoveryFatiguedScore) {}
}
