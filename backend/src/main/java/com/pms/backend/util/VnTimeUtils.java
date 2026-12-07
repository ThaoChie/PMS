package com.pms.backend.util;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;

/**
 * Utility for converting between Vietnam business dates (UTC+7 / Asia/Ho_Chi_Minh)
 * and system-default {@link LocalDateTime} values persisted by JPA/Hibernate.
 */
public final class VnTimeUtils {

    public static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private VnTimeUtils() {
    }

    public static LocalDate todayVn() {
        return LocalDate.now(VN_ZONE);
    }

    public static LocalDateTime vnStartOfDayInSystemZone(LocalDate vnDate) {
        if (vnDate == null) {
            return null;
        }
        return vnDate.atStartOfDay(VN_ZONE)
                .withZoneSameInstant(ZoneId.systemDefault())
                .toLocalDateTime();
    }

    public static LocalDateTime vnEndOfDayInSystemZone(LocalDate vnDate) {
        if (vnDate == null) {
            return null;
        }
        return vnDate.atTime(LocalTime.MAX)
                .atZone(VN_ZONE)
                .withZoneSameInstant(ZoneId.systemDefault())
                .toLocalDateTime();
    }

    public static LocalDate toVnLocalDate(LocalDateTime systemDateTime) {
        if (systemDateTime == null) {
            return null;
        }
        return systemDateTime.atZone(ZoneId.systemDefault())
                .withZoneSameInstant(VN_ZONE)
                .toLocalDate();
    }

    public static String formatVnDateTime(LocalDateTime systemDateTime, DateTimeFormatter formatter) {
        if (systemDateTime == null) {
            return "";
        }
        return systemDateTime.atZone(ZoneId.systemDefault())
                .withZoneSameInstant(VN_ZONE)
                .format(formatter);
    }

    public static String nowVnFormatted(DateTimeFormatter formatter) {
        return ZonedDateTime.now(VN_ZONE).format(formatter);
    }
}
