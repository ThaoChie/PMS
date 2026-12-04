package com.pms.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public class CreateCustomFieldRequest {
    @NotBlank(message = "Tên trường không được để trống")
    @Size(max = 100, message = "Tên trường không được vượt quá 100 ký tự")
    private String name;

    @Pattern(regexp = "^[a-zA-Z0-9_]{2,50}$", message = "Mã trường (field key) phải từ 2-50 ký tự, chỉ gồm chữ, số hoặc dấu gạch dưới")
    private String fieldKey;

    private String type = "TEXT";
    private Boolean required = false;
    private String options;
    private String defaultValue;

    @Size(max = 255, message = "Mô tả không được vượt quá 255 ký tự")
    private String description;
    private Integer position = 0;

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getFieldKey() { return fieldKey; }
    public void setFieldKey(String fieldKey) { this.fieldKey = fieldKey; }

    public String getType() { return type; }
    public void setType(String type) { this.type = type; }

    public Boolean getRequired() { return required; }
    public void setRequired(Boolean required) { this.required = required; }

    public String getOptions() { return options; }
    public void setOptions(String options) { this.options = options; }

    public String getDefaultValue() { return defaultValue; }
    public void setDefaultValue(String defaultValue) { this.defaultValue = defaultValue; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public Integer getPosition() { return position; }
    public void setPosition(Integer position) { this.position = position; }
}
