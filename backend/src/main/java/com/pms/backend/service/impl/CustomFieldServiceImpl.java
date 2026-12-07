package com.pms.backend.service.impl;

import com.pms.backend.dao.IssueCustomFieldValueRepository;
import com.pms.backend.dao.ProjectCustomFieldRepository;
import com.pms.backend.dao.ProjectRepository;
import com.pms.backend.dto.CreateCustomFieldRequest;
import com.pms.backend.dto.CustomFieldDto;
import com.pms.backend.dto.CustomFieldValueDto;
import com.pms.backend.dto.UpdateCustomFieldRequest;
import com.pms.backend.enu.ErrorCode;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.exception.ResourceNotFoundException;
import com.pms.backend.exception.ValidationException;
import com.pms.backend.model.Issue;
import com.pms.backend.model.IssueCustomFieldValue;
import com.pms.backend.model.Project;
import com.pms.backend.model.ProjectCustomField;
import com.pms.backend.model.User;
import com.pms.backend.security.ProjectSecurity;
import com.pms.backend.service.interfaces.IAuditService;
import com.pms.backend.service.interfaces.ICustomFieldService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class CustomFieldServiceImpl implements ICustomFieldService {

    private final ProjectCustomFieldRepository customFieldRepository;
    private final IssueCustomFieldValueRepository customFieldValueRepository;
    private final ProjectRepository projectRepository;
    private final ProjectSecurity projectSecurity;
    private final IAuditService auditService;

    public CustomFieldServiceImpl(ProjectCustomFieldRepository customFieldRepository,
                                  IssueCustomFieldValueRepository customFieldValueRepository,
                                  ProjectRepository projectRepository,
                                  ProjectSecurity projectSecurity,
                                  IAuditService auditService) {
        this.customFieldRepository = customFieldRepository;
        this.customFieldValueRepository = customFieldValueRepository;
        this.projectRepository = projectRepository;
        this.projectSecurity = projectSecurity;
        this.auditService = auditService;
    }

    @Override
    @Transactional(readOnly = true)
    public List<CustomFieldDto> getCustomFields(Long projectId) {
        return customFieldRepository.findByProjectIdOrderByPositionAscIdAsc(projectId).stream()
                .map(CustomFieldDto::from)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional
    public CustomFieldDto createCustomField(Long projectId, CreateCustomFieldRequest request, User currentUser) {
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project not found: " + projectId));
        projectSecurity.assertProjectWritable(project);

        if (!StringUtils.hasText(request.getName())) {
            throw new ValidationException("Tên trường không được để trống");
        }
        String trimmedName = request.getName().trim();
        if (trimmedName.length() > 100) {
            throw new ValidationException("Tên trường không được vượt quá 100 ký tự");
        }
        if (request.getDescription() != null && request.getDescription().trim().length() > 255) {
            throw new ValidationException("Mô tả không được vượt quá 255 ký tự");
        }

        String fieldKey = request.getFieldKey();
        if (!StringUtils.hasText(fieldKey)) {
            fieldKey = generateFieldKey(trimmedName);
        } else {
            fieldKey = fieldKey.trim().toLowerCase();
            if (!fieldKey.matches("^[a-z0-9_]{2,50}$")) {
                throw new ValidationException("Mã trường (field key) phải từ 2-50 ký tự, chỉ gồm chữ thường, số hoặc dấu gạch dưới");
            }
        }

        if (customFieldRepository.existsByProjectIdAndFieldKey(projectId, fieldKey)) {
            throw new BusinessException(ErrorCode.CONFLICT, "Mã trường '" + fieldKey + "' đã tồn tại trong dự án");
        }
        boolean duplicateName = customFieldRepository.findByProjectIdOrderByPositionAscIdAsc(projectId).stream()
                .anyMatch(f -> f.getName() != null && f.getName().trim().equalsIgnoreCase(trimmedName));
        if (duplicateName) {
            throw new BusinessException(ErrorCode.CONFLICT, "Tên trường '" + trimmedName + "' đã tồn tại trong dự án");
        }

        String rawType = request.getType() != null ? request.getType().toUpperCase().trim() : "TEXT";
        boolean isRequired = request.getRequired() != null && request.getRequired();
        NormalizedFieldConfig config = validateAndNormalizeDefinition(
                rawType,
                request.getOptions(),
                request.getDefaultValue(),
                isRequired
        );

        ProjectCustomField field = new ProjectCustomField(
                project,
                trimmedName,
                fieldKey,
                rawType,
                request.getRequired() != null ? request.getRequired() : false,
                config.options(),
                config.defaultValue(),
                request.getDescription() != null ? request.getDescription().trim() : null,
                request.getPosition() != null ? request.getPosition() : 0
        );

        ProjectCustomField saved = customFieldRepository.save(field);
        auditService.log("CREATE_CUSTOM_FIELD", "PROJECT", projectId, projectId, null,
                "Tạo trường tùy chỉnh: " + saved.getName() + " (" + saved.getFieldKey() + ")");

        return CustomFieldDto.from(saved);
    }

    @Override
    @Transactional
    public CustomFieldDto updateCustomField(Long projectId, Long fieldId, UpdateCustomFieldRequest request, User currentUser) {
        projectSecurity.assertProjectWritable(projectId);

        ProjectCustomField field = customFieldRepository.findById(fieldId)
                .orElseThrow(() -> new ResourceNotFoundException("Custom field not found: " + fieldId));

        if (!field.getProject().getId().equals(projectId)) {
            throw new ValidationException("Field does not belong to project " + projectId);
        }

        if (!StringUtils.hasText(request.getName())) {
            throw new ValidationException("Tên trường không được để trống");
        }
        String trimmedName = request.getName().trim();
        if (trimmedName.length() > 100) {
            throw new ValidationException("Tên trường không được vượt quá 100 ký tự");
        }
        if (request.getDescription() != null && request.getDescription().trim().length() > 255) {
            throw new ValidationException("Mô tả không được vượt quá 255 ký tự");
        }

        boolean duplicateName = customFieldRepository.findByProjectIdOrderByPositionAscIdAsc(projectId).stream()
                .anyMatch(f -> !f.getId().equals(fieldId)
                        && f.getName() != null
                        && f.getName().trim().equalsIgnoreCase(trimmedName));
        if (duplicateName) {
            throw new BusinessException(ErrorCode.CONFLICT, "Tên trường '" + trimmedName + "' đã tồn tại trong dự án");
        }

        String targetType = request.getType() != null
                ? request.getType().toUpperCase().trim()
                : field.getType();
        boolean targetRequired = request.getRequired() != null ? request.getRequired() : Boolean.TRUE.equals(field.getRequired());
        NormalizedFieldConfig config = validateAndNormalizeDefinition(
                targetType,
                request.getOptions(),
                request.getDefaultValue(),
                targetRequired
        );

        field.setName(trimmedName);
        field.setType(targetType);
        if (request.getRequired() != null) {
            field.setRequired(request.getRequired());
        }
        field.setOptions(config.options());
        field.setDefaultValue(config.defaultValue());
        field.setDescription(request.getDescription() != null ? request.getDescription().trim() : null);
        if (request.getPosition() != null) {
            field.setPosition(request.getPosition());
        }

        ProjectCustomField saved = customFieldRepository.save(field);
        auditService.log("UPDATE_CUSTOM_FIELD", "PROJECT", projectId, projectId, null,
                "Cập nhật trường tùy chỉnh: " + saved.getName() + " (" + saved.getFieldKey() + ")");

        return CustomFieldDto.from(saved);
    }

    @Override
    @Transactional
    public void deleteCustomField(Long projectId, Long fieldId, User currentUser) {
        projectSecurity.assertProjectWritable(projectId);

        ProjectCustomField field = customFieldRepository.findById(fieldId)
                .orElseThrow(() -> new ResourceNotFoundException("Custom field not found: " + fieldId));

        if (!field.getProject().getId().equals(projectId)) {
            throw new ValidationException("Field does not belong to project " + projectId);
        }

        customFieldRepository.delete(field);
        auditService.log("DELETE_CUSTOM_FIELD", "PROJECT", projectId, projectId, null,
                "Xoá trường tùy chỉnh: " + field.getName() + " (" + field.getFieldKey() + ")");
    }

    @Override
    @Transactional(readOnly = true)
    public List<CustomFieldValueDto> getIssueCustomFields(Long issueId, Long projectId) {
        List<ProjectCustomField> definitions = customFieldRepository.findByProjectIdOrderByPositionAscIdAsc(projectId);
        if (definitions.isEmpty()) {
            return Collections.emptyList();
        }

        List<IssueCustomFieldValue> values = customFieldValueRepository.findByIssueId(issueId);
        Map<Long, String> valueMap = values.stream()
                .collect(Collectors.toMap(v -> v.getField().getId(), IssueCustomFieldValue::getFieldValue, (v1, v2) -> v1));

        List<CustomFieldValueDto> result = new ArrayList<>();
        for (ProjectCustomField def : definitions) {
            String val = valueMap.get(def.getId());
            result.add(new CustomFieldValueDto(
                    def.getId(),
                    def.getFieldKey(),
                    def.getName(),
                    def.getType(),
                    def.getRequired(),
                    def.getOptions(),
                    val
            ));
        }
        return result;
    }

    @Override
    @Transactional
    public void validateAndSaveIssueCustomFields(Issue issue, Map<String, String> values) {
        validateAndSaveIssueCustomFields(issue, values, false);
    }

    @Override
    @Transactional
    public void validateAndSaveIssueCustomFields(Issue issue, Map<String, String> values, boolean requireAllRequiredFields) {
        if (issue == null || issue.getProject() == null) return;
        Long projectId = issue.getProject().getId();
        List<ProjectCustomField> definitions = customFieldRepository.findByProjectIdOrderByPositionAscIdAsc(projectId);
        if (definitions.isEmpty()) return;

        Map<String, String> safeValues = values != null ? values : Collections.emptyMap();

        for (ProjectCustomField def : definitions) {
            boolean hasKeyInPayload = safeValues.containsKey(def.getFieldKey())
                    || safeValues.containsKey(String.valueOf(def.getId()));
            String submittedVal = safeValues.get(def.getFieldKey());
            if (submittedVal == null) {
                submittedVal = safeValues.get(String.valueOf(def.getId()));
            }
            if (requireAllRequiredFields && !hasKeyInPayload && StringUtils.hasText(def.getDefaultValue())) {
                submittedVal = def.getDefaultValue();
            }

            // Validation rules:
            // - On create (requireAllRequiredFields=true), every required field must have a non-empty value.
            // - On partial update (requireAllRequiredFields=false), only reject if the caller explicitly submitted
            //   an empty value for a required field (clearing it), so editing one field is never deadlocked by
            //   another empty required field on a legacy issue or quick-created subtask.
            if (Boolean.TRUE.equals(def.getRequired()) && !StringUtils.hasText(submittedVal)) {
                if (requireAllRequiredFields || hasKeyInPayload) {
                    throw new ValidationException("Trường '" + def.getName() + "' là bắt buộc");
                }
            }

            if (StringUtils.hasText(submittedVal)) {
                String trimmed = submittedVal.trim();
                // Validate data type
                if ("NUMBER".equalsIgnoreCase(def.getType())) {
                    try {
                        double num = Double.parseDouble(trimmed);
                        if (StringUtils.hasText(def.getOptions())) {
                            Double min = parseBound(def.getOptions(), "min");
                            Double max = parseBound(def.getOptions(), "max");
                            if (min != null && num < min) {
                                throw new ValidationException("Giá trị của trường '" + def.getName() + "' không được nhỏ hơn " + min);
                            }
                            if (max != null && num > max) {
                                throw new ValidationException("Giá trị của trường '" + def.getName() + "' không được lớn hơn " + max);
                            }
                        }
                    } catch (NumberFormatException e) {
                        throw new ValidationException("Trường '" + def.getName() + "' phải là giá trị số hợp lệ");
                    }
                } else if ("DATE".equalsIgnoreCase(def.getType())) {
                    try {
                        LocalDate.parse(trimmed);
                    } catch (Exception e) {
                        throw new ValidationException("Trường '" + def.getName() + "' phải có định dạng ngày hợp lệ (YYYY-MM-DD)");
                    }
                } else if (("DROPDOWN".equalsIgnoreCase(def.getType()) || "SELECT".equalsIgnoreCase(def.getType())) && StringUtils.hasText(def.getOptions())) {
                    List<String> options = Arrays.stream(def.getOptions().split(","))
                            .map(String::trim)
                            .filter(StringUtils::hasText)
                            .collect(Collectors.toList());
                    if (!options.isEmpty() && !options.contains(trimmed)) {
                        throw new ValidationException("Giá trị '" + trimmed + "' không nằm trong danh sách lựa chọn của trường " + def.getName());
                    }
                } else if ("CHECKBOX".equalsIgnoreCase(def.getType())) {
                    if (!"true".equalsIgnoreCase(trimmed) && !"false".equalsIgnoreCase(trimmed) && !"1".equals(trimmed) && !"0".equals(trimmed)) {
                        throw new ValidationException("Trường '" + def.getName() + "' phải là giá trị đúng/sai (true/false)");
                    }
                    if (Boolean.TRUE.equals(def.getRequired())
                            && (requireAllRequiredFields || hasKeyInPayload)
                            && !"true".equalsIgnoreCase(trimmed)
                            && !"1".equals(trimmed)) {
                        throw new ValidationException("Trường '" + def.getName() + "' là bắt buộc");
                    }
                }

                // Upsert safely even if legacy rows lack the unique constraint
                List<IssueCustomFieldValue> existingList = customFieldValueRepository.findAllByIssueIdAndFieldIdOrderByIdAsc(issue.getId(), def.getId());
                if (!existingList.isEmpty()) {
                    IssueCustomFieldValue existing = existingList.get(0);
                    existing.setFieldValue(trimmed);
                    customFieldValueRepository.save(existing);
                    if (existingList.size() > 1) {
                        customFieldValueRepository.deleteAll(existingList.subList(1, existingList.size()));
                    }
                } else {
                    customFieldValueRepository.save(new IssueCustomFieldValue(issue, def, trimmed));
                }
            } else if (safeValues.containsKey(def.getFieldKey()) || safeValues.containsKey(String.valueOf(def.getId()))) {
                // Explicit null or empty -> clear value
                List<IssueCustomFieldValue> existingList = customFieldValueRepository.findAllByIssueIdAndFieldIdOrderByIdAsc(issue.getId(), def.getId());
                if (!existingList.isEmpty()) {
                    customFieldValueRepository.deleteAll(existingList);
                }
            }
        }
    }

    private record NormalizedFieldConfig(String options, String defaultValue) {}

    private NormalizedFieldConfig validateAndNormalizeDefinition(String rawType, String rawOptions, String rawDefaultValue, boolean isRequired) {
        Set<String> validTypes = Set.of("TEXT", "NUMBER", "DATE", "DROPDOWN", "SELECT", "CHECKBOX");
        if (!validTypes.contains(rawType)) {
            throw new ValidationException("Kiểu dữ liệu trường tùy chỉnh không hợp lệ: " + rawType + ". Các kiểu hỗ trợ: TEXT, NUMBER, DATE, DROPDOWN, CHECKBOX");
        }

        String normalizedOptions = null;
        List<String> dropdownOptions = Collections.emptyList();
        Double min = null;
        Double max = null;

        if ("DROPDOWN".equals(rawType) || "SELECT".equals(rawType)) {
            if (StringUtils.hasText(rawOptions)) {
                dropdownOptions = Arrays.stream(rawOptions.split(","))
                        .map(String::trim)
                        .filter(StringUtils::hasText)
                        .collect(Collectors.toList());
            }
            if (dropdownOptions.isEmpty()) {
                throw new ValidationException("Trường danh sách chọn (Dropdown) phải có ít nhất 1 lựa chọn hợp lệ");
            }
            Set<String> seenLower = new HashSet<>();
            for (String opt : dropdownOptions) {
                if (!seenLower.add(opt.toLowerCase())) {
                    throw new ValidationException("Danh sách lựa chọn không được chứa giá trị trùng lặp: " + opt);
                }
            }
            normalizedOptions = String.join(", ", dropdownOptions);
        } else if ("NUMBER".equals(rawType)) {
            if (StringUtils.hasText(rawOptions)) {
                List<String> boundParts = new ArrayList<>();
                for (String part : rawOptions.split("[,;]")) {
                    String[] kv = part.split("[=:]");
                    if (kv.length == 2) {
                        String k = kv[0].trim().toLowerCase();
                        String v = kv[1].trim();
                        if (("min".equals(k) || "max".equals(k)) && StringUtils.hasText(v)) {
                            try {
                                double parsed = Double.parseDouble(v);
                                if ("min".equals(k)) min = parsed;
                                else max = parsed;
                                boundParts.add(k + "=" + v);
                            } catch (NumberFormatException e) {
                                throw new ValidationException("Giá trị Min/Max của trường Số phải là số hợp lệ");
                            }
                        }
                    }
                }
                if (min != null && max != null && min > max) {
                    throw new ValidationException("Giá trị tối thiểu (Min) không được lớn hơn giá trị tối đa (Max)");
                }
                if (!boundParts.isEmpty()) {
                    normalizedOptions = String.join(",", boundParts);
                }
            }
        }

        String normalizedDefault = null;
        if (StringUtils.hasText(rawDefaultValue)) {
            String trimmedDefault = rawDefaultValue.trim();
            if ("DROPDOWN".equals(rawType) || "SELECT".equals(rawType)) {
                if (!dropdownOptions.contains(trimmedDefault)) {
                    throw new ValidationException("Giá trị mặc định '" + trimmedDefault + "' phải nằm trong danh sách các lựa chọn");
                }
                normalizedDefault = trimmedDefault;
            } else if ("NUMBER".equals(rawType)) {
                try {
                    double num = Double.parseDouble(trimmedDefault);
                    if (min != null && num < min) {
                        throw new ValidationException("Giá trị mặc định không được nhỏ hơn giá trị tối thiểu (" + min + ")");
                    }
                    if (max != null && num > max) {
                        throw new ValidationException("Giá trị mặc định không được lớn hơn giá trị tối đa (" + max + ")");
                    }
                    normalizedDefault = trimmedDefault;
                } catch (NumberFormatException e) {
                    throw new ValidationException("Giá trị mặc định của trường Số phải là giá trị số hợp lệ");
                }
            } else if ("DATE".equals(rawType)) {
                try {
                    LocalDate.parse(trimmedDefault);
                    normalizedDefault = trimmedDefault;
                } catch (Exception e) {
                    throw new ValidationException("Giá trị mặc định của trường Ngày tháng phải có định dạng hợp lệ (YYYY-MM-DD)");
                }
            } else if ("CHECKBOX".equals(rawType)) {
                if ("true".equalsIgnoreCase(trimmedDefault) || "1".equals(trimmedDefault)) {
                    normalizedDefault = "true";
                } else if ("false".equalsIgnoreCase(trimmedDefault) || "0".equals(trimmedDefault)) {
                    if (isRequired) {
                        throw new ValidationException("Trường Hộp kiểm bắt buộc không thể có giá trị mặc định là false");
                    }
                    normalizedDefault = "false";
                } else {
                    throw new ValidationException("Giá trị mặc định của trường Hộp kiểm phải là true hoặc false");
                }
            } else {
                normalizedDefault = trimmedDefault;
            }
        }

        return new NormalizedFieldConfig(normalizedOptions, normalizedDefault);
    }

    private Double parseBound(String options, String key) {
        if (!StringUtils.hasText(options)) return null;
        for (String part : options.split("[,;]")) {
            String[] kv = part.split("[=:]");
            if (kv.length == 2 && kv[0].trim().equalsIgnoreCase(key)) {
                try {
                    return Double.parseDouble(kv[1].trim());
                } catch (NumberFormatException ignored) {}
            }
        }
        return null;
    }

    private String generateFieldKey(String name) {
        if (!StringUtils.hasText(name)) {
            return "field_" + System.currentTimeMillis() % 10000;
        }
        String normalized = name.replace('đ', 'd').replace('Đ', 'd');
        String slug = java.text.Normalizer.normalize(normalized, java.text.Normalizer.Form.NFD)
                .replaceAll("\\p{InCombiningDiacriticalMarks}+", "")
                .toLowerCase()
                .replaceAll("[^a-z0-9_]+", "_")
                .replaceAll("_+", "_")
                .replaceAll("(^_)|(_$)", "");
        if (slug.length() < 2) {
            slug = slug + "_field";
        }
        if (slug.length() > 50) {
            slug = slug.substring(0, 50);
        }
        return slug;
    }
}
