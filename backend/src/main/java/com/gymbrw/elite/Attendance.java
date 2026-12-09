package com.gymbrw.elite;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@Service
class AttendanceService {
    enum Method { MANUAL, DEVICE_FACE_MATCH }

    record Visit(long id, LocalDate date, OffsetDateTime checkedInAt, OffsetDateTime deviceMatchAt) {}
    record History(String zone, LocalDate today, List<Visit> visits) {}
    record CheckIn(Visit visit, boolean created) {}

    private static final String SELECT_VISITS = """
        select a.id, a.attended_on, a.checked_in_at, f.matched_at
        from gym_attendance a left join facial_recognition_records f on f.attendance_id = a.id
        where a.member_id = ?
        """;

    private final Db db;
    private final Clock clock;

    AttendanceService(Db db, Clock clock) {
        this.db = db;
        this.clock = clock;
    }

    History history(long member) {
        return new History(clock.getZone().getId(), LocalDate.now(clock),
            visits("order by a.attended_on desc limit 30", member));
    }

    private List<Visit> visits(String filter, Object... parameters) {
        return db.jdbc.query(SELECT_VISITS + filter, (rs, row) -> new Visit(rs.getLong("id"),
            rs.getObject("attended_on", LocalDate.class), rs.getObject("checked_in_at", OffsetDateTime.class),
            rs.getObject("matched_at", OffsetDateTime.class)), parameters);
    }

    @Transactional
    CheckIn checkIn(long member, Method method) {
        db.lock(member);
        var localTime = OffsetDateTime.now(clock);
        var day = localTime.toLocalDate();
        var now = localTime.withOffsetSameInstant(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);
        var inserted = db.first("""
            insert into gym_attendance(member_id, attended_on, checked_in_at) values (?, ?, ?)
            on conflict (member_id, attended_on) do nothing returning id
            """, member, day, now);
        if (inserted == null) {
            return new CheckIn(visits("and a.attended_on = ?", member, day).getFirst(), false);
        }
        var id = Db.number(inserted, "id");
        var matched = method == Method.DEVICE_FACE_MATCH ? now : null;
        if (matched != null) {
            db.write("insert into facial_recognition_records(attendance_id, matched_at) values (?, ?)", id, matched);
        }
        return new CheckIn(new Visit(id, day, now, matched), true);
    }

    @Transactional
    void clearDeviceMatches(long member) {
        db.lock(member);
        db.write("""
            delete from facial_recognition_records f using gym_attendance a
            where f.attendance_id = a.id and a.member_id = ?
            """, member);
    }
}

@RestController
@RequestMapping("/api/attendance")
class Attendance {
    record CheckInInput(@NotNull AttendanceService.Method method) {}

    private final AttendanceService service;

    Attendance(AttendanceService service) { this.service = service; }

    @GetMapping
    AttendanceService.History history(@AuthenticationPrincipal SecurityConfig.Viewer viewer) {
        return service.history(viewer.id());
    }

    @PostMapping
    AttendanceService.CheckIn checkIn(@AuthenticationPrincipal SecurityConfig.Viewer viewer,
                                      @Valid @RequestBody CheckInInput input) {
        return service.checkIn(viewer.id(), input.method());
    }

    @DeleteMapping("/device-matches")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void clearDeviceMatches(@AuthenticationPrincipal SecurityConfig.Viewer viewer) {
        service.clearDeviceMatches(viewer.id());
    }
}
