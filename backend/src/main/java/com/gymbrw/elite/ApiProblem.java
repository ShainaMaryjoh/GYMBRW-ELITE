package com.gymbrw.elite;

import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingRequestValueException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

class ApiProblem extends RuntimeException {
    final HttpStatus status;
    ApiProblem(HttpStatus status, String message) { super(message); this.status = status; }
    static ApiProblem bad(String message) { return new ApiProblem(HttpStatus.BAD_REQUEST, message); }
    static ApiProblem missing(String message) { return new ApiProblem(HttpStatus.NOT_FOUND, message); }
    static ApiProblem conflict(String message) { return new ApiProblem(HttpStatus.CONFLICT, message); }
}

@RestControllerAdvice
class ApiErrors {
    @ExceptionHandler(ApiProblem.class)
    ResponseEntity<?> problem(ApiProblem error) { return reply(error.status, error.getMessage()); }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<?> validation(MethodArgumentNotValidException error) {
        Map<String, String> fields = new LinkedHashMap<>();
        error.getBindingResult().getFieldErrors().forEach(field -> fields.putIfAbsent(field.getField(), field.getDefaultMessage()));
        return ResponseEntity.badRequest().body(Db.data("message", "Check the highlighted fields.", "fields", fields));
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class, MissingRequestValueException.class})
    ResponseEntity<?> format(Exception error) { return reply(HttpStatus.BAD_REQUEST, "Check the request values and try again."); }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<?> large(Exception error) { return reply(HttpStatus.PAYLOAD_TOO_LARGE, "Choose an image under 8 MB."); }

    @ExceptionHandler(AuthenticationException.class)
    ResponseEntity<?> authentication(Exception error) { return reply(HttpStatus.UNAUTHORIZED, "The email or password is incorrect."); }

    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<?> integrity(Exception error) { return reply(HttpStatus.CONFLICT, "This record conflicts with saved data. Refresh and try again."); }

    private ResponseEntity<?> reply(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(Map.of("message", message));
    }
}
