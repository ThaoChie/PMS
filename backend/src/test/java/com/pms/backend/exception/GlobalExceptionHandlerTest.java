package com.pms.backend.exception;

import com.pms.backend.enu.ErrorCode;
import com.pms.backend.enu.Priority;
import jakarta.persistence.OptimisticLockException;
import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.validation.BeanPropertyBindingResult;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.sql.SQLException;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

    @Test
    void standardExceptionHandlersReturnExpectedHttpStatus() {
        assertEquals(HttpStatus.BAD_REQUEST,
                handler.handleCustomValidationException(new ValidationException("invalid")).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN,
                handler.handleBusinessException(new BusinessException(ErrorCode.FORBIDDEN, "no")).getStatusCode());
        assertEquals(HttpStatus.NOT_FOUND,
                handler.handleResourceNotFound(new ResourceNotFoundException("missing")).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN,
                handler.handleForbidden(new ForbiddenException("denied")).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN,
                handler.handleAccessDenied(new AccessDeniedException("denied")).getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED,
                handler.handleUnauthorized(new UnauthorizedException("unauth")).getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED,
                handler.handleAuthException(new BadCredentialsException("bad")).getStatusCode());
        assertEquals(HttpStatus.NOT_FOUND,
                handler.handleNoResourceFound(new NoResourceFoundException(HttpMethod.GET, "/x")).getStatusCode());
        assertEquals(HttpStatus.CONFLICT,
                handler.handleOptimisticLock(new OptimisticLockException("conflict")).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST,
                handler.handleIllegalArgument(new IllegalArgumentException("bad arg")).getStatusCode());
        assertEquals(HttpStatus.PAYLOAD_TOO_LARGE,
                handler.handleMaxUploadSize(new MaxUploadSizeExceededException(100L)).getStatusCode());
        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR,
                handler.handleGenericException(new RuntimeException("boom")).getStatusCode());

        // MethodArgumentNotValidException
        BeanPropertyBindingResult br = new BeanPropertyBindingResult(new Object(), "obj");
        br.addError(new FieldError("obj", "name", "must not be blank"));
        MethodArgumentNotValidException validEx = new MethodArgumentNotValidException(
                mock(org.springframework.core.MethodParameter.class), br);
        assertEquals(HttpStatus.BAD_REQUEST, handler.handleValidationException(validEx).getStatusCode());

        // MethodArgumentTypeMismatchException (enum and non-enum)
        MethodArgumentTypeMismatchException enumMismatch = mock(MethodArgumentTypeMismatchException.class);
        when(enumMismatch.getRequiredType()).thenReturn((Class) Priority.class);
        when(enumMismatch.getValue()).thenReturn("BAD");
        when(enumMismatch.getName()).thenReturn("priority");
        assertEquals(HttpStatus.BAD_REQUEST, handler.handleMethodArgumentTypeMismatch(enumMismatch).getStatusCode());

        MethodArgumentTypeMismatchException intMismatch = mock(MethodArgumentTypeMismatchException.class);
        when(intMismatch.getRequiredType()).thenReturn((Class) Integer.class);
        when(intMismatch.getName()).thenReturn("page");
        assertEquals(HttpStatus.BAD_REQUEST, handler.handleMethodArgumentTypeMismatch(intMismatch).getStatusCode());
    }

    @Test
    void handleDataIntegrity_MapsConstraintsAndRootCauses() {
        for (String constraintName : List.of(
                "users_lower_email_idx", "project_member_uk", "uk_project_invitations_pending",
                "issue_watchers_pk", "recent_views_uk", "projects_project_key_uk",
                "issues_issue_key_uk", "labels_project_name_uk", "issue_link_uk",
                "attachment_blobs_uk", "custom_field_uk", "some_check")) {
            ConstraintViolationException cve = new ConstraintViolationException("err", new SQLException("sql"), constraintName);
            DataIntegrityViolationException dive = new DataIntegrityViolationException("wrap", cve);
            assertEquals(HttpStatus.CONFLICT, handler.handleDataIntegrity(dive).getStatusCode());
        }

        for (String msg : List.of(
                "ERROR: duplicate key violates unique constraint \"users_email_uk\"",
                "ERROR: null value in column \"summary\" violates not-null constraint",
                "ERROR: new row violates check constraint",
                "ERROR: update violates foreign key constraint",
                "ERROR: generic conflict")) {
            DataIntegrityViolationException dive = new DataIntegrityViolationException("wrap", new RuntimeException(msg));
            assertEquals(HttpStatus.CONFLICT, handler.handleDataIntegrity(dive).getStatusCode());
        }
    }
}
