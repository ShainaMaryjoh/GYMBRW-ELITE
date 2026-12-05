package com.gymbrw.elite;

import jakarta.persistence.*;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

@Entity
@Table(name = "members")
class Member {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) Long id;
    String email;
    String fullName;
    String passwordHash;
    String role;
    int credentialVersion;

    protected Member() {}
    Member(String email, String fullName, String passwordHash, String role) {
        this.email = email;
        this.fullName = fullName;
        this.passwordHash = passwordHash;
        this.role = role;
    }
}

interface Members extends JpaRepository<Member, Long> {
    Optional<Member> findByEmail(String email);
    boolean existsByEmail(String email);
}
