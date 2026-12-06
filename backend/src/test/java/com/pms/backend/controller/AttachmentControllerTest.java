package com.pms.backend.controller;

import com.pms.backend.dao.IssueAttachmentRepository;
import com.pms.backend.exception.ResourceNotFoundException;
import com.pms.backend.model.Issue;
import com.pms.backend.model.IssueAttachment;
import com.pms.backend.model.Project;
import com.pms.backend.security.ProjectSecurity;
import com.pms.backend.service.interfaces.IFileStorageService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AttachmentControllerTest {

    private IFileStorageService fileStorageService;
    private IssueAttachmentRepository attachmentRepository;
    private ProjectSecurity projectSecurity;
    private AttachmentController controller;

    @BeforeEach
    void setup() {
        fileStorageService = mock(IFileStorageService.class);
        attachmentRepository = mock(IssueAttachmentRepository.class);
        projectSecurity = mock(ProjectSecurity.class);
        controller = new AttachmentController(fileStorageService, attachmentRepository, projectSecurity);
    }

    private IssueAttachment attachment(Long id, Long projectId, String url, String name) {
        Project p = new Project();
        p.setId(projectId);
        Issue issue = new Issue();
        issue.setProject(p);
        IssueAttachment att = new IssueAttachment();
        att.setId(id);
        att.setIssue(issue);
        att.setFileUrl(url);
        att.setFileName(name);
        return att;
    }

    @Test
    void serveFile_PathTraversalReturnsBadRequest() {
        assertEquals(HttpStatus.BAD_REQUEST, controller.serveFile("../secret.txt").getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, controller.serveFile("a/b.txt").getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, controller.serveFile("a\\b.txt").getStatusCode());
    }

    @Test
    void serveFile_ForbiddenWhenNotProjectMember() {
        IssueAttachment att = attachment(1L, 99L, "/api/attachments/files/uuid-doc.png", "doc.png");
        when(attachmentRepository.findFirstByFileUrlEndingWith("/uuid-doc.png")).thenReturn(Optional.of(att));
        when(projectSecurity.isMember(99L)).thenReturn(false);

        assertEquals(HttpStatus.FORBIDDEN, controller.serveFile("uuid-doc.png").getStatusCode());
    }

    @Test
    void serveFile_NotFoundWhenDataNull() {
        when(attachmentRepository.findFirstByFileUrlEndingWith("/missing.png")).thenReturn(Optional.empty());
        when(fileStorageService.loadFileData("missing.png")).thenReturn(null);

        assertEquals(HttpStatus.NOT_FOUND, controller.serveFile("missing.png").getStatusCode());
    }

    @Test
    void serveFile_SafeInlineImageAndUnsafeAttachment() {
        IssueAttachment att = attachment(1L, 10L, "/api/attachments/files/uuid-pic.png", "pic.png");
        when(attachmentRepository.findFirstByFileUrlEndingWith("/uuid-pic.png")).thenReturn(Optional.of(att));
        when(projectSecurity.isMember(10L)).thenReturn(true);
        when(fileStorageService.loadFileData("uuid-pic.png")).thenReturn(new byte[]{1, 2, 3});
        when(fileStorageService.getContentType("uuid-pic.png")).thenReturn("image/png; charset=utf-8");

        ResponseEntity<Resource> res = controller.serveFile("uuid-pic.png");
        assertEquals(HttpStatus.OK, res.getStatusCode());
        assertEquals(MediaType.IMAGE_PNG, res.getHeaders().getContentType());
        assertTrue(res.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION).startsWith("inline; filename=\"pic.png\""));

        when(attachmentRepository.findFirstByFileUrlEndingWith("/xss.html")).thenReturn(Optional.empty());
        when(fileStorageService.loadFileData("xss.html")).thenReturn(new byte[]{4, 5});
        when(fileStorageService.getContentType("xss.html")).thenReturn("text/html");

        ResponseEntity<Resource> htmlRes = controller.serveFile("xss.html");
        assertEquals(HttpStatus.OK, htmlRes.getStatusCode());
        assertEquals(MediaType.APPLICATION_OCTET_STREAM, htmlRes.getHeaders().getContentType());
        assertTrue(htmlRes.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION).startsWith("attachment;"));
    }

    @Test
    void downloadAttachmentById_CoversNotFoundForbiddenMissingAndOk() {
        when(attachmentRepository.findById(999L)).thenReturn(Optional.empty());
        assertThrows(ResourceNotFoundException.class, () -> controller.downloadAttachmentById(999L));

        IssueAttachment att = attachment(1L, 10L, "/api/attachments/files/uuid-report.pdf", "report.pdf");
        when(attachmentRepository.findById(1L)).thenReturn(Optional.of(att));
        when(projectSecurity.isMember(10L)).thenReturn(false);
        assertEquals(HttpStatus.FORBIDDEN, controller.downloadAttachmentById(1L).getStatusCode());

        when(projectSecurity.isMember(10L)).thenReturn(true);
        when(fileStorageService.loadFileData("uuid-report.pdf")).thenReturn(null);
        assertEquals(HttpStatus.NOT_FOUND, controller.downloadAttachmentById(1L).getStatusCode());

        when(fileStorageService.loadFileData("uuid-report.pdf")).thenReturn(new byte[]{10, 20});
        ResponseEntity<Resource> ok = controller.downloadAttachmentById(1L);
        assertEquals(HttpStatus.OK, ok.getStatusCode());
        assertEquals(MediaType.APPLICATION_OCTET_STREAM, ok.getHeaders().getContentType());
        assertTrue(ok.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION).contains("report.pdf"));
    }
}
