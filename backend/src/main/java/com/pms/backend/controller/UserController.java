package com.pms.backend.controller;

import com.pms.backend.common.ApiResponse;
import com.pms.backend.dto.ChangePasswordRequest;
import com.pms.backend.dto.UpdateProfileRequest;
import com.pms.backend.dto.UserResponse;
import com.pms.backend.model.User;
import com.pms.backend.security.AuthUserPrincipal;
import com.pms.backend.service.interfaces.IUserService;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping({"/api/users", "/users"})
public class UserController {

    private final IUserService userService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.pms.backend.service.interfaces.IFileStorageService fileStorageService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.pms.backend.dao.IssueAttachmentRepository attachmentRepository;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.pms.backend.security.ProjectSecurity projectSecurity;

    public UserController(IUserService userService) {
        this.userService = userService;
    }

    private Long getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof AuthUserPrincipal principal) {
            return principal.getId();
        }
        throw new IllegalStateException("User not authenticated");
    }

    @GetMapping("/me")
    public ApiResponse<UserResponse> getCurrentUser() {
        User user = userService.getUserById(getCurrentUserId());
        return ApiResponse.success(UserResponse.from(user));
    }

    @PutMapping("/me")
    public ApiResponse<UserResponse> updateProfile(@Valid @RequestBody UpdateProfileRequest request) {
        User user = userService.updateProfile(getCurrentUserId(), request);
        return ApiResponse.success(UserResponse.from(user));
    }

    @PostMapping("/me/avatar")
    public ApiResponse<Map<String, String>> updateAvatar(@RequestParam("avatar") MultipartFile file) {
        String avatarUrl = userService.updateAvatar(getCurrentUserId(), file);
        return ApiResponse.success(Map.of("avatarUrl", avatarUrl));
    }

    @GetMapping("/avatars/{fileName:.+}")
    public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> getAvatar(@PathVariable String fileName) {
        if (fileName.contains("..") || fileName.contains("/") || fileName.contains("\\")) {
            return org.springframework.http.ResponseEntity.badRequest().build();
        }
        if (fileStorageService == null) {
            return org.springframework.http.ResponseEntity.notFound().build();
        }
        if (attachmentRepository != null && attachmentRepository.findFirstByFileUrlEndingWith("/" + fileName).isPresent()) {
            return org.springframework.http.ResponseEntity.status(org.springframework.http.HttpStatus.FORBIDDEN).build();
        }
        byte[] data = fileStorageService.loadFileData(fileName);
        if (data == null) {
            return org.springframework.http.ResponseEntity.notFound().build();
        }
        String contentType = fileStorageService.getContentType(fileName);
        String normalizedType = contentType != null ? contentType.toLowerCase().split(";")[0].trim() : "";
        if (!java.util.Set.of("image/png", "image/jpeg", "image/jpg", "image/gif", "image/webp").contains(normalizedType)) {
            return org.springframework.http.ResponseEntity.status(org.springframework.http.HttpStatus.FORBIDDEN).build();
        }
        return org.springframework.http.ResponseEntity.ok()
                .contentType(org.springframework.http.MediaType.parseMediaType(normalizedType))
                .header(org.springframework.http.HttpHeaders.CACHE_CONTROL, "public, max-age=86400")
                .body(new org.springframework.core.io.ByteArrayResource(data));
    }

    @PutMapping("/me/password")
    public ApiResponse<String> changePasswordPut(@Valid @RequestBody ChangePasswordRequest request) {
        userService.changePassword(getCurrentUserId(), request);
        return ApiResponse.success("Đổi mật khẩu thành công");
    }

    @PostMapping("/me/password")
    public ApiResponse<String> changePasswordPost(@Valid @RequestBody ChangePasswordRequest request) {
        userService.changePassword(getCurrentUserId(), request);
        return ApiResponse.success("Đổi mật khẩu thành công");
    }

    @GetMapping("/search")
    @org.springframework.security.access.prepost.PreAuthorize("#projectId == null or @projectSecurity.isMember(#projectId)")
    public ApiResponse<List<UserResponse>> searchUsers(@RequestParam(required = false) String q,
                                                       @RequestParam(required = false) Long projectId) {
        if (projectId != null && projectSecurity != null && !projectSecurity.isMember(projectId)) {
            throw new org.springframework.security.access.AccessDeniedException("Bạn không có quyền thực hiện hành động này");
        }
        List<User> users = userService.searchUsers(q, projectId);
        return ApiResponse.success(users.stream().map(UserResponse::from).collect(Collectors.toList()));
    }
}
