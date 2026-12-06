package com.pms.backend.controller;

import com.pms.backend.dao.IssueAttachmentRepository;
import com.pms.backend.exception.ResourceNotFoundException;
import com.pms.backend.model.IssueAttachment;
import com.pms.backend.security.ProjectSecurity;
import com.pms.backend.service.interfaces.IFileStorageService;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.Set;

@RestController
public class AttachmentController {

    private static final Set<String> SAFE_INLINE_TYPES = Set.of(
            "image/jpeg",
            "image/png",
            "image/gif",
            "image/webp",
            "application/pdf"
    );

    private final IFileStorageService fileStorageService;
    private final IssueAttachmentRepository attachmentRepository;
    private final ProjectSecurity projectSecurity;

    public AttachmentController(IFileStorageService fileStorageService,
                                IssueAttachmentRepository attachmentRepository,
                                ProjectSecurity projectSecurity) {
        this.fileStorageService = fileStorageService;
        this.attachmentRepository = attachmentRepository;
        this.projectSecurity = projectSecurity;
    }

    @Transactional(readOnly = true)
    @GetMapping({"/api/attachments/files/{fileName:.+}", "/attachments/files/{fileName:.+}"})
    public ResponseEntity<Resource> serveFile(@PathVariable String fileName) {
        // Sanitize path traversal attempts
        if (fileName.contains("..") || fileName.contains("/") || fileName.contains("\\")) {
            return ResponseEntity.badRequest().build();
        }

        // Kiểm tra quyền truy cập dự án nếu tệp thuộc về một IssueAttachment
        Optional<IssueAttachment> attachmentOpt = attachmentRepository.findFirstByFileUrlEndingWith("/" + fileName);
        if (attachmentOpt.isPresent()) {
            Long projectId = attachmentOpt.get().getIssue().getProject().getId();
            if (!projectSecurity.isMember(projectId)) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
            }
        }

        byte[] data = fileStorageService.loadFileData(fileName);
        if (data == null) {
            return ResponseEntity.notFound().build();
        }

        String contentType = fileStorageService.getContentType(fileName);
        String normalizedType = contentType != null ? contentType.toLowerCase().split(";")[0].trim() : "";
        boolean isSafeInline = SAFE_INLINE_TYPES.contains(normalizedType);

        MediaType mediaType;
        if (isSafeInline) {
            try {
                mediaType = MediaType.parseMediaType(normalizedType);
            } catch (Exception e) {
                mediaType = MediaType.APPLICATION_OCTET_STREAM;
                isSafeInline = false;
            }
        } else {
            // Không bao giờ render HTML/SVG/JS/text trực tiếp trên origin của hệ thống
            mediaType = MediaType.APPLICATION_OCTET_STREAM;
        }

        String dispositionType = isSafeInline ? "inline" : "attachment";

        // Clean user-friendly display name (strip UUID prefix)
        String displayName = fileName;
        if (fileName.contains("-") && fileName.indexOf('-') < fileName.length() - 1) {
            displayName = fileName.substring(fileName.indexOf('-') + 1);
        }

        String safeDisplayName = sanitizeHeaderFilename(displayName);
        String encodedName = URLEncoder.encode(safeDisplayName, StandardCharsets.UTF_8).replace("+", "%20");

        return ResponseEntity.ok()
                .contentType(mediaType)
                .header(HttpHeaders.CONTENT_DISPOSITION, dispositionType + "; filename=\"" + safeDisplayName + "\"; filename*=UTF-8''" + encodedName)
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CACHE_CONTROL, "private, no-store")
                .body(new ByteArrayResource(data));
    }

    @Transactional(readOnly = true)
    @GetMapping({"/api/attachments/{id}/download", "/attachments/{id}/download"})
    public ResponseEntity<Resource> downloadAttachmentById(@PathVariable Long id) {
        IssueAttachment attachment = attachmentRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Tệp đính kèm không tồn tại"));

        Long projectId = attachment.getIssue().getProject().getId();
        if (!projectSecurity.isMember(projectId)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }

        String rawUrl = attachment.getFileUrl();
        String fileName = rawUrl != null && rawUrl.contains("/")
                ? rawUrl.substring(rawUrl.lastIndexOf('/') + 1)
                : rawUrl;

        byte[] data = fileStorageService.loadFileData(fileName);
        if (data == null) {
            return ResponseEntity.notFound().build();
        }

        String originalName = attachment.getFileName() != null ? attachment.getFileName() : fileName;
        String safeOriginalName = sanitizeHeaderFilename(originalName);
        String encodedName = URLEncoder.encode(safeOriginalName, StandardCharsets.UTF_8).replace("+", "%20");

        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + safeOriginalName + "\"; filename*=UTF-8''" + encodedName)
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CACHE_CONTROL, "private, no-store")
                .body(new ByteArrayResource(data));
    }

    private static String sanitizeHeaderFilename(String rawName) {
        if (rawName == null || rawName.isBlank()) {
            return "attachment";
        }
        String sanitized = rawName
                .replaceAll("[\\r\\n\\t\"\\\\/;]", "_")
                .replaceAll("[\\x00-\\x1F\\x7F]", "")
                .trim();
        return sanitized.isEmpty() ? "attachment" : sanitized;
    }
}
