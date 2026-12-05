package com.gymbrw.elite;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.io.Serializable;
import java.util.List;
import org.springframework.context.annotation.*;
import org.springframework.security.authentication.*;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.*;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.web.filter.OncePerRequestFilter;

@Configuration
class SecurityConfig {
    record Viewer(long id, String email, String hash, String role, int version) implements UserDetails, Serializable {
        public String getUsername() { return email; }
        public String getPassword() { return hash; }
        public List<GrantedAuthority> getAuthorities() { return List.of(new SimpleGrantedAuthority("ROLE_" + role)); }
        Viewer withoutCredentials() { return new Viewer(id, email, null, role, version); }
    }

    @Bean PasswordEncoder passwords() { return new BCryptPasswordEncoder(); }
    @Bean HttpSessionSecurityContextRepository contexts() { return new HttpSessionSecurityContextRepository(); }
    @Bean HttpSessionCsrfTokenRepository tokens() { return new HttpSessionCsrfTokenRepository(); }

    @Bean AuthenticationManager authentication(Members members, PasswordEncoder passwords) {
        UserDetailsService users = email -> members.findByEmail(email)
            .map(m -> new Viewer(m.id, m.email, m.passwordHash, m.role, m.credentialVersion))
            .orElseThrow(() -> new UsernameNotFoundException("Unknown email"));
        var provider = new DaoAuthenticationProvider(users);
        provider.setPasswordEncoder(passwords);
        return new ProviderManager(provider);
    }

    @Bean SecurityFilterChain security(HttpSecurity http, HttpSessionSecurityContextRepository contexts,
                                        HttpSessionCsrfTokenRepository tokens, Db db) throws Exception {
        return http
            .csrf(csrf -> csrf.csrfTokenRepository(tokens))
            .securityContext(security -> security.securityContextRepository(contexts))
            .requestCache(cache -> cache.disable())
            .exceptionHandling(errors -> errors
                .authenticationEntryPoint((request, response, error) -> json(response, 401, "Sign in to continue."))
                .accessDeniedHandler((request, response, error) -> json(response, 403, "Access denied or session expired. Refresh and try again.")))
            .addFilterAfter(new OncePerRequestFilter() {
                @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                        throws IOException, ServletException {
                    var authentication = SecurityContextHolder.getContext().getAuthentication();
                    if (authentication != null && authentication.getPrincipal() instanceof Viewer viewer
                            && db.count("select count(*) from members where id=? and credential_version=?", viewer.id(), viewer.version()) == 0) {
                        SecurityContextHolder.clearContext();
                        if (request.getSession(false) != null) request.getSession(false).invalidate();
                    }
                    chain.doFilter(request, response);
                }
            }, SecurityContextHolderFilter.class)
            .authorizeHttpRequests(routes -> routes
                .requestMatchers("/api/auth/csrf", "/api/auth/signup", "/api/auth/signin", "/api/auth/forgot", "/api/auth/reset", "/error").permitAll()
                .requestMatchers("/api/reviews/**").hasRole("REVIEWER")
                .anyRequest().authenticated())
            .logout(logout -> logout.logoutUrl("/api/auth/signout")
                .logoutSuccessHandler((request, response, authentication) -> response.setStatus(204)))
            .build();
    }

    private static void json(HttpServletResponse response, int status, String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json");
        response.getWriter().write("{\"message\":\"" + message + "\"}");
    }
}
