package com.gymbrw.elite;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "gymbrw.demo-enabled=false")
@AutoConfigureMockMvc
@Transactional
class AttendanceIT {
    private static final String ATTENDANCE = "/api/attendance";
    private static final String DEVICE_MATCHES = ATTENDANCE + "/device-matches";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired Db db;
    @Autowired AccountService accounts;

    @Test void checkInUsesTheTrainingDayAcrossMidnight() {
        var zone = ZoneId.of("Asia/Manila");
        var midnight = Instant.parse("2026-12-08T16:00:00Z");
        long member = accounts.create("Attendance boundary", UUID.randomUUID() + "@example.test",
            "Attendance-Password-123", "MEMBER").id;
        var before = new AttendanceService(db, Clock.fixed(midnight.minusSeconds(1), zone));
        var after = new AttendanceService(db, Clock.fixed(midnight, zone));
        before.checkIn(member, AttendanceService.Method.MANUAL);
        after.checkIn(member, AttendanceService.Method.MANUAL);
        var history = after.history(member);
        assertEquals("2026-12-09", history.today().toString());
        assertEquals(2, history.visits().size());
        assertEquals("2026-12-09", history.visits().getFirst().date().toString());
        assertEquals("2026-12-08", history.visits().getLast().date().toString());
    }

    @Test void visitsArePrivateAndRetriesPreserveTheOriginalCheckIn() throws Exception {
        mvc.perform(get(ATTENDANCE)).andExpect(status().isUnauthorized());
        var manual = register();
        var face = register();
        var manualCsrf = csrf(manual);
        var faceCsrf = csrf(face);
        mvc.perform(post(ATTENDANCE).session(manual).contentType("application/json").content("{\"method\":\"MANUAL\"}"))
            .andExpect(status().isForbidden());
        mvc.perform(post(ATTENDANCE).session(manual).header(manualCsrf.header(), manualCsrf.token())
            .contentType("application/json").content("{}"))
            .andExpect(status().isBadRequest());

        var first = checkIn(manual, manualCsrf, "MANUAL").andExpect(jsonPath("$.created").value(true))
            .andExpect(jsonPath("$.visit.checkedInAt").isNotEmpty())
            .andExpect(jsonPath("$.visit.deviceMatchAt").doesNotExist()).andReturn();
        var original = json.readTree(first.getResponse().getContentAsString()).path("visit");
        long firstId = original.path("id").asLong();
        checkIn(manual, manualCsrf, "DEVICE_FACE_MATCH").andExpect(jsonPath("$.created").value(false))
            .andExpect(jsonPath("$.visit.id").value(is(firstId), Long.class))
            .andExpect(jsonPath("$.visit.checkedInAt").value(original.path("checkedInAt").asText()))
            .andExpect(jsonPath("$.visit.deviceMatchAt").doesNotExist());
        mvc.perform(get(ATTENDANCE).session(face)).andExpect(jsonPath("$.visits").isEmpty());
        checkIn(face, faceCsrf, "DEVICE_FACE_MATCH").andExpect(jsonPath("$.created").value(true))
            .andExpect(jsonPath("$.visit.deviceMatchAt").isNotEmpty());
        checkIn(face, faceCsrf, "MANUAL").andExpect(jsonPath("$.created").value(false))
            .andExpect(jsonPath("$.visit.deviceMatchAt").isNotEmpty());
        mvc.perform(delete(DEVICE_MATCHES).session(manual).header(manualCsrf.header(), manualCsrf.token()))
            .andExpect(status().isNoContent());
        mvc.perform(get(ATTENDANCE).session(face)).andExpect(jsonPath("$.visits.length()").value(1))
            .andExpect(jsonPath("$.visits[0].deviceMatchAt").isNotEmpty());
        mvc.perform(delete(DEVICE_MATCHES).session(face).header(faceCsrf.header(), faceCsrf.token()))
            .andExpect(status().isNoContent());
        mvc.perform(get(ATTENDANCE).session(face)).andExpect(jsonPath("$.visits.length()").value(1))
            .andExpect(jsonPath("$.visits[0].deviceMatchAt").doesNotExist());
        mvc.perform(get(ATTENDANCE).session(manual)).andExpect(jsonPath("$.visits.length()").value(1))
            .andExpect(jsonPath("$.visits[0].id").value(is(firstId), Long.class));
    }

    private ResultActions checkIn(MockHttpSession session, Csrf csrf, String method) throws Exception {
        return mvc.perform(post(ATTENDANCE).session(session).header(csrf.header(), csrf.token())
            .contentType("application/json").content(json.writeValueAsString(Map.of("method", method))))
            .andExpect(status().isOk());
    }

    private MockHttpSession register() throws Exception {
        var session = new MockHttpSession();
        var csrf = csrf(session);
        var result = mvc.perform(post("/api/auth/signup").session(session).header(csrf.header(), csrf.token())
            .contentType("application/json").content(json.writeValueAsString(Map.of("fullName", "Attendance test",
                "email", UUID.randomUUID() + "@example.test", "password", "Attendance-Password-123"))))
            .andExpect(status().isCreated()).andReturn();
        return (MockHttpSession) result.getRequest().getSession(false);
    }

    private Csrf csrf(MockHttpSession session) throws Exception {
        var body = mvc.perform(get("/api/auth/csrf").session(session)).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        return json.readValue(body, Csrf.class);
    }

    private record Csrf(String token, String header) {}
}
