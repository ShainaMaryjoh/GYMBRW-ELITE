package com.gymbrw.elite;

import static com.gymbrw.elite.Db.*;
import static java.nio.charset.StandardCharsets.UTF_8;

import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.nio.file.*;
import java.security.*;
import java.time.Clock;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.authentication.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@Service
class AccountService {
    private final Members members;
    private final Db db;
    private final PasswordEncoder passwords;
    private final EliteApplication.Rules rules;
    private final ObjectProvider<JavaMailSender> mail;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    AccountService(Members members, Db db, PasswordEncoder passwords, EliteApplication.Rules rules,
                   ObjectProvider<JavaMailSender> mail, Clock clock) {
        this.members = members;
        this.db = db;
        this.passwords = passwords;
        this.rules = rules;
        this.mail = mail;
        this.clock = clock;
    }

    static String email(String value) { return value.trim().toLowerCase(Locale.ROOT); }

    @Transactional
    Member create(String fullName, String email, String password, String role) {
        validatePassword(password);
        if (members.existsByEmail(email(email))) throw ApiProblem.conflict("An account already uses this email.");
        var member = members.saveAndFlush(new Member(email(email), fullName.trim(), passwords.encode(password), role));
        db.write("insert into profiles(member_id) values (?)", member.id);
        return member;
    }

    Map<String, Object> me(long id) {
        return db.required("""
                select m.id,m.full_name,m.email,m.role,(p.assessment_id is not null) assessed
                from members m join profiles p on p.member_id=m.id where m.id=?
                """, id);
    }

    void sendReset(String email) {
        var sender = mail.getIfAvailable();
        if (sender == null && !rules.demoEnabled())
            throw new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "Password recovery requires the configured email service.");
        members.findByEmail(email(email)).ifPresent(member -> {
            byte[] bytes = new byte[32];
            random.nextBytes(bytes);
            String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
            db.write("delete from password_resets where expires_at<now()");
            db.write("insert into password_resets values (?,?,?)", digest(token), member.id,
                clock.instant().plusSeconds(1800).atOffset(java.time.ZoneOffset.UTC));
            String link = rules.publicOrigin() + "/reset-password?token=" + token;
            try {
                if (sender == null) {
                    Path outbox = Path.of(rules.privateDirectory()).resolve("demo-reset-outbox");
                    Files.createDirectories(outbox);
                    Files.writeString(outbox.resolve(member.id + ".txt"), link + System.lineSeparator());
                } else {
                    var message = new SimpleMailMessage();
                    message.setFrom(rules.recoverySender());
                    message.setTo(member.email);
                    message.setSubject("Reset your GYMBRW password");
                    message.setText("This link expires in 30 minutes.\n" + link);
                    sender.send(message);
                }
            } catch (java.io.IOException | org.springframework.mail.MailException error) {
                db.write("delete from password_resets where digest=?", digest(token));
                throw new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "Password recovery could not send the link. Try again later.");
            }
        });
    }

    @Transactional
    void reset(String token, String password) {
        validatePassword(password);
        String digest = digest(token);
        var row = db.first("select member_id from password_resets where digest=? and expires_at>now()", digest);
        if (row == null) throw ApiProblem.bad("This reset link has expired or was already used.");
        long member = number(row, "member_id");
        db.lock(member);
        if (db.write("delete from password_resets where digest=? and expires_at>now()", digest) == 0)
            throw ApiProblem.bad("This reset link has expired or was already used.");
        db.write("delete from password_resets where member_id=?", member);
        db.write("update members set password_hash=?, credential_version=credential_version+1 where id=?", passwords.encode(password), member);
    }

    private void validatePassword(String password) {
        if (password.length() < 10 || password.getBytes(UTF_8).length > 72)
            throw ApiProblem.bad("Use at least 10 characters and at most 72 UTF-8 bytes for your password.");
    }

    private String digest(String token) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(UTF_8))); }
        catch (NoSuchAlgorithmException error) { throw new IllegalStateException(error); }
    }
}

@RestController
@RequestMapping("/api/auth")
class Accounts {
    record Register(@NotBlank @Size(max=100) String fullName, @NotBlank @Email @Size(max=254) String email,
                    @NotBlank @Size(min=10,max=72) String password) {}
    record Login(@NotBlank @Email @Size(max=254) String email, @NotBlank @Size(max=72) String password) {}
    record Forgot(@NotBlank @Email @Size(max=254) String email) {}
    record Reset(@NotBlank @Size(max=60) String token, @NotBlank @Size(min=10,max=72) String password) {}

    private final AccountService accounts;
    private final AuthenticationManager authentication;
    private final HttpSessionSecurityContextRepository contexts;
    private final HttpSessionCsrfTokenRepository tokens;

    Accounts(AccountService accounts, AuthenticationManager authentication, HttpSessionSecurityContextRepository contexts,
             HttpSessionCsrfTokenRepository tokens) {
        this.accounts = accounts;
        this.authentication = authentication;
        this.contexts = contexts;
        this.tokens = tokens;
    }

    @GetMapping("/csrf") Map<String, Object> csrf(CsrfToken token) { return data("token", token.getToken(), "header", token.getHeaderName()); }
    @GetMapping("/me") Object me(@AuthenticationPrincipal SecurityConfig.Viewer viewer) { return accounts.me(viewer.id()); }

    @PostMapping("/signup") @ResponseStatus(HttpStatus.CREATED)
    Object register(@RequestBody @Valid Register input, HttpServletRequest request, HttpServletResponse response) {
        accounts.create(input.fullName, input.email, input.password, "MEMBER");
        return login(new Login(input.email, input.password), request, response);
    }

    @PostMapping("/signin")
    Object login(@RequestBody @Valid Login input, HttpServletRequest request, HttpServletResponse response) {
        var result = authentication.authenticate(UsernamePasswordAuthenticationToken.unauthenticated(AccountService.email(input.email), input.password));
        var viewer = ((SecurityConfig.Viewer) result.getPrincipal()).withoutCredentials();
        request.getSession();
        request.changeSessionId();
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(viewer, null, viewer.getAuthorities()));
        SecurityContextHolder.setContext(context);
        contexts.saveContext(context, request, response);
        tokens.saveToken(null, request, response);
        return accounts.me(viewer.id());
    }

    @PostMapping("/forgot") @ResponseStatus(HttpStatus.NO_CONTENT)
    void forgot(@RequestBody @Valid Forgot input) { accounts.sendReset(input.email); }
    @PostMapping("/reset") @ResponseStatus(HttpStatus.NO_CONTENT)
    void reset(@RequestBody @Valid Reset input) { accounts.reset(input.token, input.password); }
}
