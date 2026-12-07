package com.pms.backend.service;

import com.pms.backend.dao.IssueCustomFieldValueRepository;
import com.pms.backend.dao.ProjectCustomFieldRepository;
import com.pms.backend.dao.ProjectRepository;
import com.pms.backend.dto.CreateCustomFieldRequest;
import com.pms.backend.dto.CustomFieldDto;
import com.pms.backend.dto.UpdateCustomFieldRequest;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.exception.ValidationException;
import com.pms.backend.model.Issue;
import com.pms.backend.model.Project;
import com.pms.backend.model.ProjectCustomField;
import com.pms.backend.model.User;
import com.pms.backend.security.ProjectSecurity;
import com.pms.backend.service.impl.CustomFieldServiceImpl;
import com.pms.backend.service.interfaces.IAuditService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class CustomFieldServiceTest {

    @Mock
    private ProjectCustomFieldRepository customFieldRepository;

    @Mock
    private IssueCustomFieldValueRepository customFieldValueRepository;

    @Mock
    private ProjectRepository projectRepository;

    @Mock
    private ProjectSecurity projectSecurity;

    @Mock
    private IAuditService auditService;

    @InjectMocks
    private CustomFieldServiceImpl customFieldService;

    private Project project;
    private User pmUser;

    @BeforeEach
    public void setup() {
        project = new Project();
        project.setId(1L);
        project.setName("Test Project");

        pmUser = new User();
        pmUser.setId(10L);
        pmUser.setFullName("PM User");
    }

    @Test
    public void testCreateCustomField_InvalidType_ThrowsValidationException() {
        CreateCustomFieldRequest req = new CreateCustomFieldRequest();
        req.setName("Invalid Field");
        req.setType("UNKNOWN_TYPE");

        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));

        assertThrows(ValidationException.class, () -> {
            customFieldService.createCustomField(1L, req, pmUser);
        });
    }

    @Test
    public void testCreateCustomField_DropdownMissingOptions_ThrowsValidationException() {
        CreateCustomFieldRequest req = new CreateCustomFieldRequest();
        req.setName("Dropdown Field");
        req.setType("DROPDOWN");
        req.setOptions(""); // Empty options

        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));

        assertThrows(ValidationException.class, () -> {
            customFieldService.createCustomField(1L, req, pmUser);
        });
    }

    @Test
    public void testCreateCustomField_DuplicateKey_ThrowsConflict() {
        CreateCustomFieldRequest req = new CreateCustomFieldRequest();
        req.setName("Existing Field");
        req.setFieldKey("existing_key");
        req.setType("TEXT");

        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(customFieldRepository.existsByProjectIdAndFieldKey(1L, "existing_key")).thenReturn(true);

        assertThrows(BusinessException.class, () -> {
            customFieldService.createCustomField(1L, req, pmUser);
        });
    }

    @Test
    public void testCreateCustomField_ValidDropdown_Success() {
        CreateCustomFieldRequest req = new CreateCustomFieldRequest();
        req.setName("Environment");
        req.setFieldKey("env");
        req.setType("DROPDOWN");
        req.setOptions("Dev, Staging, Prod");
        req.setRequired(true);

        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(customFieldRepository.existsByProjectIdAndFieldKey(1L, "env")).thenReturn(false);

        ProjectCustomField saved = new ProjectCustomField(
                project, "Environment", "env", "DROPDOWN", true, "Dev, Staging, Prod", null, null, 0
        );
        saved.setId(100L);

        when(customFieldRepository.save(any(ProjectCustomField.class))).thenReturn(saved);

        CustomFieldDto result = customFieldService.createCustomField(1L, req, pmUser);

        assertNotNull(result);
        assertEquals("Environment", result.getName());
        assertEquals("DROPDOWN", result.getType());
        assertEquals("Dev, Staging, Prod", result.getOptions());
        assertTrue(result.getRequired());
        verify(auditService, times(1)).log(eq("CREATE_CUSTOM_FIELD"), eq("PROJECT"), eq(1L), eq(1L), any(), any());
    }

    @Test
    public void testUpdateCustomField_InvalidType_ThrowsValidationException() {
        UpdateCustomFieldRequest req = new UpdateCustomFieldRequest();
        req.setName("Updated Field");
        req.setType("INVALID_TYPE");

        ProjectCustomField existing = new ProjectCustomField();
        existing.setId(50L);
        existing.setProject(project);
        existing.setName("Old Name");
        existing.setType("TEXT");

        when(customFieldRepository.findById(50L)).thenReturn(Optional.of(existing));

        assertThrows(ValidationException.class, () -> {
            customFieldService.updateCustomField(1L, 50L, req, pmUser);
        });
    }

    @Test
    public void testValidateAndSaveIssueCustomFields_CheckboxInvalidValue_ThrowsValidationException() {
        Issue issue = new Issue();
        issue.setId(200L);
        issue.setProject(project);

        ProjectCustomField checkboxField = new ProjectCustomField();
        checkboxField.setId(10L);
        checkboxField.setFieldKey("is_blocking");
        checkboxField.setName("Is Blocking");
        checkboxField.setType("CHECKBOX");

        when(customFieldRepository.findByProjectIdOrderByPositionAscIdAsc(1L))
                .thenReturn(List.of(checkboxField));

        assertThrows(ValidationException.class, () -> {
            customFieldService.validateAndSaveIssueCustomFields(issue, Map.of("is_blocking", "not_a_boolean"));
        });
    }

    @Test
    public void testValidateAndSaveIssueCustomFields_DropdownInvalidOption_ThrowsValidationException() {
        Issue issue = new Issue();
        issue.setId(200L);
        issue.setProject(project);

        ProjectCustomField dropdownField = new ProjectCustomField();
        dropdownField.setId(11L);
        dropdownField.setFieldKey("severity");
        dropdownField.setName("Severity");
        dropdownField.setType("DROPDOWN");
        dropdownField.setOptions("Low, Medium, High");

        when(customFieldRepository.findByProjectIdOrderByPositionAscIdAsc(1L))
                .thenReturn(List.of(dropdownField));

        assertThrows(ValidationException.class, () -> {
            customFieldService.validateAndSaveIssueCustomFields(issue, Map.of("severity", "Extreme"));
        });
    }

    @Test
    public void testValidateAndSaveIssueCustomFields_NumberInvalid_ThrowsValidationException() {
        Issue issue = new Issue();
        issue.setId(200L);
        issue.setProject(project);

        ProjectCustomField numberField = new ProjectCustomField();
        numberField.setId(12L);
        numberField.setFieldKey("score");
        numberField.setName("Score");
        numberField.setType("NUMBER");

        when(customFieldRepository.findByProjectIdOrderByPositionAscIdAsc(1L))
                .thenReturn(List.of(numberField));

        assertThrows(ValidationException.class, () -> {
            customFieldService.validateAndSaveIssueCustomFields(issue, Map.of("score", "abc"));
        });
    }

    @Test
    public void testValidateAndSaveIssueCustomFields_DuplicateRowsInDb_UpdatesFirstAndDeletesExtras() {
        Issue issue = new Issue();
        issue.setId(200L);
        issue.setProject(project);

        ProjectCustomField textField = new ProjectCustomField();
        textField.setId(13L);
        textField.setFieldKey("note");
        textField.setName("Note");
        textField.setType("TEXT");

        com.pms.backend.model.IssueCustomFieldValue row1 = new com.pms.backend.model.IssueCustomFieldValue(issue, textField, "old1");
        row1.setId(1L);
        com.pms.backend.model.IssueCustomFieldValue row2 = new com.pms.backend.model.IssueCustomFieldValue(issue, textField, "old2");
        row2.setId(2L);

        when(customFieldRepository.findByProjectIdOrderByPositionAscIdAsc(1L))
                .thenReturn(List.of(textField));
        when(customFieldValueRepository.findAllByIssueIdAndFieldIdOrderByIdAsc(200L, 13L))
                .thenReturn(List.of(row1, row2));

        customFieldService.validateAndSaveIssueCustomFields(issue, Map.of("note", "updated"));

        assertEquals("updated", row1.getFieldValue());
        verify(customFieldValueRepository).save(row1);
        verify(customFieldValueRepository).deleteAll(List.of(row2));
    }

    @Test
    public void testUpdateDeleteGetIssueFieldsAndValidationDefinitions() {
        ProjectCustomField field = new ProjectCustomField();
        field.setId(10L);
        field.setProject(project);
        field.setFieldKey("score");
        field.setName("Score");
        field.setType("NUMBER");
        field.setDefaultValue("5");
        field.setOptions("min=0,max=10");

        when(customFieldRepository.findById(10L)).thenReturn(Optional.of(field));
        when(customFieldRepository.save(any(ProjectCustomField.class))).thenAnswer(inv -> inv.getArgument(0));

        UpdateCustomFieldRequest upReq = new UpdateCustomFieldRequest();
        upReq.setName("Score Updated");
        upReq.setType("NUMBER");
        upReq.setOptions("min=1,max=100");
        upReq.setDefaultValue("50");
        upReq.setRequired(true);
        upReq.setDescription("Desc");
        upReq.setPosition(2);

        CustomFieldDto updated = customFieldService.updateCustomField(1L, 10L, upReq, pmUser);
        assertEquals("Score Updated", updated.getName());

        // Validation errors on update
        upReq.setType("INVALID");
        assertThrows(ValidationException.class, () -> customFieldService.updateCustomField(1L, 10L, upReq, pmUser));

        upReq.setType("DROPDOWN");
        upReq.setOptions("A, B");
        upReq.setDefaultValue("C");
        assertThrows(ValidationException.class, () -> customFieldService.updateCustomField(1L, 10L, upReq, pmUser));

        upReq.setOptions("A, a");
        assertThrows(ValidationException.class, () -> customFieldService.updateCustomField(1L, 10L, upReq, pmUser));

        upReq.setType("DATE");
        upReq.setOptions(null);
        upReq.setDefaultValue("not-a-date");
        assertThrows(ValidationException.class, () -> customFieldService.updateCustomField(1L, 10L, upReq, pmUser));

        upReq.setType("CHECKBOX");
        upReq.setDefaultValue("maybe");
        assertThrows(ValidationException.class, () -> customFieldService.updateCustomField(1L, 10L, upReq, pmUser));

        // getIssueCustomFields with value & default fallback
        ProjectCustomField field2 = new ProjectCustomField();
        field2.setId(11L);
        field2.setProject(project);
        field2.setFieldKey("flag");
        field2.setName("Flag");
        field2.setType("CHECKBOX");
        field2.setDefaultValue("true");

        Issue issue = new Issue();
        issue.setId(99L);
        issue.setProject(project);
        when(customFieldRepository.findByProjectIdOrderByPositionAscIdAsc(1L)).thenReturn(List.of(field, field2));
        when(customFieldValueRepository.findByIssueId(99L))
                .thenReturn(List.of(new com.pms.backend.model.IssueCustomFieldValue(issue, field, "75")));

        var issueFields = customFieldService.getIssueCustomFields(99L, 1L);
        assertEquals(2, issueFields.size());
        assertEquals("75", issueFields.get(0).getValue());
        assertNull(issueFields.get(1).getValue());

        // deleteCustomField
        customFieldService.deleteCustomField(1L, 10L, pmUser);
        verify(customFieldRepository).delete(field);

        // NUMBER min/max validation in definition
        upReq.setType("NUMBER");
        upReq.setOptions("min=10,max=5");
        upReq.setDefaultValue("7");
        assertThrows(ValidationException.class, () -> customFieldService.updateCustomField(1L, 10L, upReq, pmUser));

        upReq.setOptions("min=10,max=20");
        upReq.setDefaultValue("5");
        assertThrows(ValidationException.class, () -> customFieldService.updateCustomField(1L, 10L, upReq, pmUser));

        upReq.setDefaultValue("25");
        assertThrows(ValidationException.class, () -> customFieldService.updateCustomField(1L, 10L, upReq, pmUser));

        // validateAndSaveIssueCustomFields for NUMBER, DATE, CHECKBOX
        ProjectCustomField dateField = new ProjectCustomField();
        dateField.setId(12L);
        dateField.setProject(project);
        dateField.setFieldKey("due_custom");
        dateField.setName("Due Custom");
        dateField.setType("DATE");

        ProjectCustomField cbField = new ProjectCustomField();
        cbField.setId(13L);
        cbField.setProject(project);
        cbField.setFieldKey("approved");
        cbField.setName("Approved");
        cbField.setType("CHECKBOX");

        when(customFieldRepository.findByProjectIdOrderByPositionAscIdAsc(1L))
                .thenReturn(List.of(field, dateField, cbField));
        customFieldService.validateAndSaveIssueCustomFields(issue, Map.of(
                "score", "50",
                "due_custom", "2026-12-31",
                "approved", "true"
        ));

        // Validation errors + clear value
        field.setOptions("min=10,max=100");
        assertThrows(ValidationException.class, () ->
                customFieldService.validateAndSaveIssueCustomFields(issue, Map.of("score", "5")));
        assertThrows(ValidationException.class, () ->
                customFieldService.validateAndSaveIssueCustomFields(issue, Map.of("score", "150")));
        assertThrows(ValidationException.class, () ->
                customFieldService.validateAndSaveIssueCustomFields(issue, Map.of("score", "abc")));
        assertThrows(ValidationException.class, () ->
                customFieldService.validateAndSaveIssueCustomFields(issue, Map.of("due_custom", "not-a-date")));
        assertThrows(ValidationException.class, () ->
                customFieldService.validateAndSaveIssueCustomFields(issue, Map.of("approved", "maybe")));

        ProjectCustomField dropField = new ProjectCustomField();
        dropField.setId(14L);
        dropField.setProject(project);
        dropField.setFieldKey("env");
        dropField.setName("Env");
        dropField.setType("DROPDOWN");
        dropField.setOptions("DEV,PROD");
        when(customFieldRepository.findByProjectIdOrderByPositionAscIdAsc(1L)).thenReturn(List.of(dropField));
        assertThrows(ValidationException.class, () ->
                customFieldService.validateAndSaveIssueCustomFields(issue, Map.of("env", "QA")));

        when(customFieldValueRepository.findAllByIssueIdAndFieldIdOrderByIdAsc(99L, 14L))
                .thenReturn(List.of(new com.pms.backend.model.IssueCustomFieldValue(issue, dropField, "DEV")));
        customFieldService.validateAndSaveIssueCustomFields(issue, Map.of("env", ""), false);
        verify(customFieldValueRepository).deleteAll(anyList());

        // Definition type/dropdown validations
        upReq.setName("Bad");
        upReq.setType("UNKNOWN");
        assertThrows(ValidationException.class, () -> customFieldService.updateCustomField(1L, 10L, upReq, pmUser));

        upReq.setType("DROPDOWN");
        upReq.setOptions("  ");
        assertThrows(ValidationException.class, () -> customFieldService.updateCustomField(1L, 10L, upReq, pmUser));

        upReq.setOptions("A, a");
        assertThrows(ValidationException.class, () -> customFieldService.updateCustomField(1L, 10L, upReq, pmUser));

        assertTrue(customFieldService.getCustomFields(999L).isEmpty());

        com.pms.backend.dto.CreateCustomFieldRequest createReq = new com.pms.backend.dto.CreateCustomFieldRequest();
        createReq.setName("Story Points");
        createReq.setType("NUMBER");
        createReq.setOptions("min=1,max=100");
        createReq.setDefaultValue("5");
        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(customFieldRepository.save(any(ProjectCustomField.class))).thenAnswer(inv -> {
            ProjectCustomField f = inv.getArgument(0);
            f.setId(20L);
            return f;
        });
        assertNotNull(customFieldService.createCustomField(1L, createReq, pmUser));

        createReq.setName("  ");
        assertThrows(ValidationException.class, () -> customFieldService.createCustomField(1L, createReq, pmUser));

        when(customFieldRepository.findById(999L)).thenReturn(Optional.empty());
        assertThrows(com.pms.backend.exception.ResourceNotFoundException.class,
                () -> customFieldService.updateCustomField(1L, 999L, upReq, pmUser));
    }

    @Test
    void duplicateNameAndRequiredCheckboxValidation() {
        Project project = new Project();
        project.setId(1L);
        User pmUser = new User();
        pmUser.setId(5L);

        ProjectCustomField existing = new ProjectCustomField();
        existing.setId(10L);
        existing.setProject(project);
        existing.setName("Mức độ");
        existing.setFieldKey("muc_do_1");
        existing.setType("CHECKBOX");
        existing.setRequired(true);

        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(customFieldRepository.findByProjectIdOrderByPositionAscIdAsc(1L)).thenReturn(List.of(existing));
        when(customFieldRepository.findById(20L)).thenReturn(Optional.of(existing));

        com.pms.backend.dto.CreateCustomFieldRequest dupCreate = new com.pms.backend.dto.CreateCustomFieldRequest();
        dupCreate.setName("  mức độ ");
        dupCreate.setFieldKey("muc_do_2");
        dupCreate.setType("TEXT");
        assertThrows(BusinessException.class, () -> customFieldService.createCustomField(1L, dupCreate, pmUser));

        ProjectCustomField other = new ProjectCustomField();
        other.setId(20L);
        other.setProject(project);
        other.setName("Khác");
        other.setFieldKey("khac");
        when(customFieldRepository.findById(20L)).thenReturn(Optional.of(other));

        UpdateCustomFieldRequest dupUpdate = new UpdateCustomFieldRequest();
        dupUpdate.setName("Mức độ");
        dupUpdate.setType("TEXT");
        assertThrows(BusinessException.class, () -> customFieldService.updateCustomField(1L, 20L, dupUpdate, pmUser));

        Issue issue = new Issue();
        issue.setId(99L);
        issue.setProject(project);
        assertThrows(ValidationException.class,
                () -> customFieldService.validateAndSaveIssueCustomFields(issue, Map.of("muc_do_1", "false"), true));

        // BUG-189: CHECKBOX with required=true and defaultValue="false" must throw ValidationException
        CreateCustomFieldRequest badCheckbox = new CreateCustomFieldRequest();
        badCheckbox.setName("Xác nhận");
        badCheckbox.setFieldKey("xac_nhan_cb");
        badCheckbox.setType("CHECKBOX");
        badCheckbox.setRequired(true);
        badCheckbox.setDefaultValue("false");
        assertThrows(ValidationException.class, () -> customFieldService.createCustomField(1L, badCheckbox, pmUser));
    }
}

