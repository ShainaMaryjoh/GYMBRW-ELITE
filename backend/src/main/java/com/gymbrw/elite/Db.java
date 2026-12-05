package com.gymbrw.elite;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class Db {
    final JdbcTemplate jdbc;

    Db(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    List<Map<String, Object>> list(String sql, Object... args) { return jdbc.queryForList(sql, args); }
    Map<String, Object> first(String sql, Object... args) {
        var rows = list(sql, args);
        return rows.isEmpty() ? null : rows.getFirst();
    }
    Map<String, Object> required(String sql, Object... args) {
        var row = first(sql, args);
        if (row == null) throw ApiProblem.missing("This record could not be found.");
        return row;
    }
    int write(String sql, Object... args) { return jdbc.update(sql, args); }
    long count(String sql, Object... args) { return jdbc.queryForObject(sql, Long.class, args); }
    long insert(String sql, Object... args) { return count(sql + " returning id", args); }
    void lock(long member) { required("select id from members where id=? for update", member); }

    static Map<String, Object> data(Object... pairs) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) result.put((String) pairs[i], pairs[i + 1]);
        return result;
    }
    static long number(Map<String, Object> row, String key) { return ((Number) row.get(key)).longValue(); }
    static int integer(Map<String, Object> row, String key) { return ((Number) row.get(key)).intValue(); }
    static LocalDate date(Map<String, Object> row, String key) {
        return LocalDate.parse(row.get(key).toString());
    }
    static LocalDate monday(LocalDate d) { return d.minusDays(d.getDayOfWeek().getValue() - 1L); }
}
