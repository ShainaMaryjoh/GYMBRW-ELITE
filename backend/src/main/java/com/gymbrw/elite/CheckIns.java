package com.gymbrw.elite;

import static com.gymbrw.elite.Db.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@Service
class CheckInService {
    record Photo(@NotNull LocalDate date, @NotNull @Pattern(regexp="FRONT|SIDE|BACK") String angle, @NotNull @Size(max=500) String notes) {}
    record Measurement(@NotNull LocalDate date, @DecimalMin("1") @DecimalMax("700") BigDecimal weight,
                       @DecimalMin("1") @DecimalMax("500") BigDecimal waist, @DecimalMin("1") @DecimalMax("500") BigDecimal chest,
                       @DecimalMin("1") @DecimalMax("500") BigDecimal arms) {}

    final Db db;
    final Clock clock;
    private final Path root;

    CheckInService(Db db, Clock clock, EliteApplication.Rules rules) {
        this.db = db;
        this.clock = clock;
        root = Path.of(rules.privateDirectory()).toAbsolutePath().normalize();
    }

    @Transactional
    Map<String, Object> measure(long member, Measurement input) {
        if (input.date.isAfter(LocalDate.now(clock))) throw ApiProblem.bad("Choose today or an earlier date.");
        if (input.weight == null && input.waist == null && input.chest == null && input.arms == null)
            throw ApiProblem.bad("Enter at least one measurement.");
        db.lock(member);
        return db.required("""
            insert into measurements(member_id,measured_on,weight_kg,waist_cm,chest_cm,arms_cm) values (?,?,?,?,?,?)
            on conflict(member_id,measured_on) do update set weight_kg=coalesce(excluded.weight_kg,measurements.weight_kg),
            waist_cm=coalesce(excluded.waist_cm,measurements.waist_cm),chest_cm=coalesce(excluded.chest_cm,measurements.chest_cm),
            arms_cm=coalesce(excluded.arms_cm,measurements.arms_cm) returning *
            """, member, input.date, input.weight, input.waist, input.chest, input.arms);
    }

    @Transactional
    UUID addPhoto(long member, Photo photo, MultipartFile file) throws IOException {
        UUID id = UUID.randomUUID();
        byte[] bytes = file.getBytes();
        String type = mediaType(bytes);
        Path path = put(id, bytes);
        cleanAfter(path, false);
        db.write("insert into progress_photos(id,member_id,taken_on,angle,notes,media_type,byte_size) values (?,?,?,?,?,?,?)",
            id, member, photo.date, photo.angle, photo.notes, type, bytes.length);
        return id;
    }

    @Transactional
    void updatePhoto(long member, UUID id, Photo photo) {
        if (db.write("update progress_photos set taken_on=?,angle=?,notes=? where id=? and member_id=?",
            photo.date,photo.angle,photo.notes,id,member) == 0) throw ApiProblem.missing("Photo could not be found.");
    }

    @Transactional
    void deletePhoto(long member, UUID id) {
        if (db.write("delete from progress_photos where id=? and member_id=?", id, member) == 0)
            throw ApiProblem.missing("Photo could not be found.");
        cleanAfter(root.resolve(id.toString()), true);
    }

    ResponseEntity<FileSystemResource> photo(long member, UUID id) {
        var photo = db.required("select media_type from progress_photos where id=? and member_id=?", id, member);
        return file(id, (String) photo.get("media_type"));
    }

    @Transactional
    void saveAvatar(long member, MultipartFile input) throws IOException {
        db.lock(member);
        var profile = db.required("select avatar_key from profiles where member_id=?", member);
        byte[] bytes = input.getBytes();
        String type = mediaType(bytes);
        UUID key = UUID.randomUUID();
        cleanAfter(put(key,bytes), false);
        db.write("update profiles set avatar_key=?,avatar_type=? where member_id=?", key,type,member);
        if (profile.get("avatar_key") != null) cleanAfter(root.resolve(profile.get("avatar_key").toString()), true);
    }

    ResponseEntity<FileSystemResource> avatar(long member) {
        var row = db.required("select avatar_key,avatar_type from profiles where member_id=? and avatar_key is not null", member);
        return file((UUID) row.get("avatar_key"), (String) row.get("avatar_type"));
    }

    private ResponseEntity<FileSystemResource> file(UUID key, String type) {
        var resource = new FileSystemResource(root.resolve(key.toString()));
        if (!resource.exists()) throw ApiProblem.missing("Image file could not be found.");
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).header("X-Content-Type-Options", "nosniff")
            .contentType(MediaType.parseMediaType(type)).body(resource);
    }

    private Path put(UUID key, byte[] bytes) throws IOException {
        Files.createDirectories(root);
        Path file = root.resolve(key.toString());
        try { return Files.write(file, bytes, StandardOpenOption.CREATE_NEW); }
        catch (IOException error) { Files.deleteIfExists(file); throw error; }
    }

    private void cleanAfter(Path path, boolean committed) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCompletion(int status) {
                if ((status == STATUS_COMMITTED) == committed) {
                    try { Files.deleteIfExists(path); }
                    catch (IOException error) { System.getLogger(CheckInService.class.getName()).log(System.Logger.Level.ERROR, "Could not remove private image " + path.getFileName(), error); }
                }
            }
        });
    }

    private String mediaType(byte[] b) {
        if (b.length > 12) {
            if (Arrays.equals(Arrays.copyOf(b,8), new byte[]{(byte)137,80,78,71,13,10,26,10})) return "image/png";
            if (b[0]==(byte)255 && b[1]==(byte)216 && b[2]==(byte)255) return "image/jpeg";
            if (b[0]=='R' && b[1]=='I' && b[2]=='F' && b[3]=='F' && b[8]=='W' && b[9]=='E' && b[10]=='B' && b[11]=='P') return "image/webp";
        }
        throw ApiProblem.bad("Choose a JPEG, PNG or WebP image.");
    }

    Map<String, Object> calendar(long member, LocalDate from, LocalDate to) {
        return calendar(member, from, to, false);
    }

    Map<String, Object> calendar(long member, LocalDate from, LocalDate to, boolean details) {
        var workouts = db.list("""
            select w.id,w.title,w.workout_day,w.elapsed_seconds,w.session_id,w.state,
              (select count(*) from workout_sets s where s.workout_id=w.id) sets,
              (select count(*) from personal_records p where p.workout_id=w.id) records
            from workouts w where w.member_id=? and w.workout_day between ? and ? and (? or w.state='COMPLETED')
            order by w.workout_day,w.id
            """, member,from,to,details);
        if (details && !workouts.isEmpty()) {
            var slugsByWorkout = new HashMap<Long, List<String>>();
            for (var exercise : db.list("""
                select w.id,e.slug from workouts w join workout_exercises we on we.workout_id=w.id
                join exercises e on e.id=we.exercise_id
                where w.member_id=? and w.workout_day between ? and ? order by w.id,we.position
                """, member,from,to)) {
                slugsByWorkout.computeIfAbsent(number(exercise,"id"), ignored -> new ArrayList<>()).add((String) exercise.get("slug"));
            }
            workouts.forEach(workout -> workout.put("exercise_slugs", slugsByWorkout.getOrDefault(number(workout,"id"), List.of())));
        }
        return data("sessions", db.list("""
            select s.id,s.title,s.context,s.minutes,s.state,s.scheduled_on,w.id workout_id
            from scheduled_sessions s left join workouts w on w.session_id=s.id
            where s.member_id=? and s.scheduled_on between ? and ? order by s.scheduled_on,s.id
            """, member,from,to),
            "workouts", workouts,
            "measurements", measurements(member,from,to),
            "photos", db.list("""
                select id,taken_on,angle,notes,media_type,byte_size from progress_photos
                where member_id=? and taken_on between ? and ? order by taken_on,created_at,id
                """, member,from,to));
    }

    List<Map<String, Object>> measurements(long member, LocalDate from, LocalDate to) {
        return db.list("""
            select id,measured_on,weight_kg,waist_cm,chest_cm,arms_cm from measurements
            where member_id=? and measured_on between ? and ? order by measured_on
            """, member,from,to);
    }
}

@RestController
@RequestMapping("/api")
class CheckIns {
    final CheckInService checkIns;
    CheckIns(CheckInService checkIns) { this.checkIns = checkIns; }
    @PostMapping("/measurements") Object measure(@AuthenticationPrincipal SecurityConfig.Viewer v, @Valid @RequestBody CheckInService.Measurement input) { return checkIns.measure(v.id(), input); }

    @GetMapping("/calendar")
    Object calendar(@AuthenticationPrincipal SecurityConfig.Viewer v, @RequestParam YearMonth month) {
        return checkIns.calendar(v.id(), month.atDay(1), month.atEndOfMonth());
    }

    @GetMapping("/calendar/day")
    Object day(@AuthenticationPrincipal SecurityConfig.Viewer v, @RequestParam LocalDate date) {
        return checkIns.calendar(v.id(), date, date, true);
    }

    @GetMapping("/calendar/compare")
    Object compare(@AuthenticationPrincipal SecurityConfig.Viewer v, @RequestParam LocalDate first, @RequestParam LocalDate last) {
        return data("first",checkIns.calendar(v.id(),first,first),"last",checkIns.calendar(v.id(),last,last));
    }

    @PostMapping("/photos")
    Object add(@AuthenticationPrincipal SecurityConfig.Viewer v, @Valid @RequestPart CheckInService.Photo photo,
               @RequestPart MultipartFile file) throws IOException {
        return data("id",checkIns.addPhoto(v.id(), photo, file));
    }
    @PatchMapping("/photos/{id}")
    void edit(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable UUID id, @Valid @RequestBody CheckInService.Photo photo) { checkIns.updatePhoto(v.id(), id, photo); }
    @DeleteMapping("/photos/{id}")
    void delete(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable UUID id) { checkIns.deletePhoto(v.id(), id); }
    @GetMapping("/photos/{id}/file")
    ResponseEntity<FileSystemResource> photo(@AuthenticationPrincipal SecurityConfig.Viewer v, @PathVariable UUID id) { return checkIns.photo(v.id(),id); }
    @PostMapping("/profile/avatar")
    void avatar(@AuthenticationPrincipal SecurityConfig.Viewer v, @RequestPart MultipartFile file) throws IOException { checkIns.saveAvatar(v.id(), file); }
    @GetMapping("/avatars/{id}")
    ResponseEntity<FileSystemResource> avatar(@PathVariable long id) { return checkIns.avatar(id); }
}
