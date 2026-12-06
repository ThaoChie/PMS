package com.pms.backend.service;

import com.pms.backend.dao.AttachmentBlobRepository;
import com.pms.backend.model.AttachmentBlob;
import com.pms.backend.service.impl.FileStorageServiceImpl;
import io.minio.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.ByteArrayInputStream;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class FileStorageServiceImplTest {

    private MinioClient minioClient;
    private AttachmentBlobRepository blobRepository;
    private FileStorageServiceImpl service;

    @BeforeEach
    void setup() {
        minioClient = mock(MinioClient.class);
        blobRepository = mock(AttachmentBlobRepository.class);
        service = new FileStorageServiceImpl(minioClient, blobRepository);
        ReflectionTestUtils.setField(service, "bucketName", "epms-attachments");
        ReflectionTestUtils.setField(service, "minioUrl", "http://localhost:9000");
    }

    @Test
    void localAndDatabaseFallback_UploadLoadContentTypeAndDelete() {
        MockMultipartFile file = new MockMultipartFile("file", "hello world.png", "image/png", new byte[]{1, 2, 3});
        String storedName = service.uploadFile(file);
        assertTrue(storedName.endsWith("hello_world.png"));
        verify(blobRepository).save(any(AttachmentBlob.class));

        assertEquals("/api/attachments/files/" + storedName, service.getFileUrl(storedName));
        assertEquals("", service.getFileUrl("  "));

        // Load from local cache
        byte[] loaded = service.loadFileData(storedName);
        assertArrayEquals(new byte[]{1, 2, 3}, loaded);

        // Delete removes local cache & DB blob
        service.deleteFile("/api/attachments/files/" + storedName);
        verify(blobRepository).deleteByFileName(storedName);

        // Load from DB when not in local cache
        AttachmentBlob blob = new AttachmentBlob("from-db.pdf", "application/pdf", 2L, new byte[]{9, 8});
        when(blobRepository.findByFileName("from-db.pdf")).thenReturn(Optional.of(blob));
        assertArrayEquals(new byte[]{9, 8}, service.loadFileData("from-db.pdf"));
        service.deleteFile("from-db.pdf");

        assertNull(service.loadFileData("  "));
        when(blobRepository.findByFileName("missing.bin")).thenReturn(Optional.empty());
        assertNull(service.loadFileData("missing.bin"));
    }

    @Test
    void getContentType_CoversBlobAndExtensions() {
        AttachmentBlob blob = new AttachmentBlob("a.bin", "custom/type", 1L, new byte[]{1});
        when(blobRepository.findByFileName("a.bin")).thenReturn(Optional.of(blob));
        assertEquals("custom/type", service.getContentType("a.bin"));
        assertEquals("application/octet-stream", service.getContentType(null));

        when(blobRepository.findByFileName(anyString())).thenReturn(Optional.empty());
        assertEquals("image/png", service.getContentType("a.png"));
        assertEquals("image/jpeg", service.getContentType("a.jpg"));
        assertEquals("image/gif", service.getContentType("a.gif"));
        assertEquals("image/webp", service.getContentType("a.webp"));
        assertEquals("image/svg+xml", service.getContentType("a.svg"));
        assertEquals("application/pdf", service.getContentType("a.pdf"));
        assertEquals("text/plain", service.getContentType("a.txt"));
        assertEquals("application/json", service.getContentType("a.json"));
        assertEquals("application/zip", service.getContentType("a.zip"));
        assertEquals("application/msword", service.getContentType("a.doc"));
        assertEquals("application/vnd.openxmlformats-officedocument.wordprocessingml.document", service.getContentType("a.docx"));
        assertEquals("application/octet-stream", service.getContentType("a.unknown"));
    }

    @Test
    void minioActiveMode_UploadPresignedUrlLoadAndDelete() throws Exception {
        ReflectionTestUtils.setField(service, "minioUrl", "https://minio.example.com");
        ReflectionTestUtils.setField(service, "minioAvailable", null);

        when(minioClient.bucketExists(any(BucketExistsArgs.class))).thenReturn(false);
        when(minioClient.getPresignedObjectUrl(any(GetPresignedObjectUrlArgs.class))).thenReturn("https://minio.example.com/signed");

        MockMultipartFile file = new MockMultipartFile("file", "doc.pdf", "application/pdf", new byte[]{5, 6});
        String stored = service.uploadFile(file);
        verify(minioClient).makeBucket(any(MakeBucketArgs.class));
        verify(minioClient).putObject(any(PutObjectArgs.class));

        assertEquals("https://minio.example.com/signed", service.getFileUrl(stored));

        GetObjectResponse getResp = mock(GetObjectResponse.class);
        when(getResp.readAllBytes()).thenReturn(new byte[]{7, 8});
        when(minioClient.getObject(any(GetObjectArgs.class))).thenReturn(getResp);
        when(blobRepository.findByFileName("remote.pdf")).thenReturn(Optional.empty());
        assertArrayEquals(new byte[]{7, 8}, service.loadFileData("remote.pdf"));

        service.deleteFile("remote.pdf");
        verify(minioClient).removeObject(any(RemoveObjectArgs.class));

        // Edge cases & fallback when MinIO putObject throws
        assertEquals("", service.getFileUrl("  "));
        assertNull(service.loadFileData("  "));
        service.deleteFile("  ");

        doThrow(new RuntimeException("minio down")).when(minioClient).putObject(any(PutObjectArgs.class));
        ReflectionTestUtils.setField(service, "minioAvailable", true);
        String fallbackName = service.uploadFile(file);
        assertNotNull(fallbackName);
        verify(blobRepository, atLeastOnce()).save(any(AttachmentBlob.class));

        // Blank minioUrl -> loadFileData falls back to blobRepository
        ReflectionTestUtils.setField(service, "minioUrl", "   ");
        ReflectionTestUtils.setField(service, "minioAvailable", null);
        String uniqueDbFile = "fromdb-" + java.util.UUID.randomUUID() + ".png";
        AttachmentBlob dbBlob = new AttachmentBlob(uniqueDbFile, "image/png", 2L, new byte[]{9, 10});
        when(blobRepository.findByFileName(uniqueDbFile)).thenReturn(Optional.of(dbBlob));
        assertArrayEquals(new byte[]{9, 10}, service.loadFileData(uniqueDbFile));

        // MinIO getObject throws -> returns null
        ReflectionTestUtils.setField(service, "minioUrl", "https://minio.example.com");
        ReflectionTestUtils.setField(service, "minioAvailable", true);
        String missFile = "miss-" + java.util.UUID.randomUUID() + ".bin";
        when(blobRepository.findByFileName(missFile)).thenReturn(Optional.empty());
        when(minioClient.getObject(any(GetObjectArgs.class))).thenThrow(new RuntimeException("not found"));
        assertNull(service.loadFileData(missFile));

        // MinIO getPresignedObjectUrl & removeObject throw -> fallback / no crash
        when(minioClient.getPresignedObjectUrl(any(GetPresignedObjectUrlArgs.class)))
                .thenThrow(new RuntimeException("presign err"));
        assertEquals("/api/attachments/files/fallback.png", service.getFileUrl("fallback.png"));

        doThrow(new RuntimeException("remove err")).when(minioClient).removeObject(any(RemoveObjectArgs.class));
        service.deleteFile("fallback.png");
    }
}
