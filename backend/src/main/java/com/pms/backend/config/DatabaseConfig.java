package com.pms.backend.config;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.util.StringUtils;

import javax.sql.DataSource;
import java.io.File;
import java.net.URI;
import java.nio.file.Files;
import java.util.List;

@Configuration
public class DatabaseConfig {

    private static final Logger log = LoggerFactory.getLogger(DatabaseConfig.class);

    @Value("${spring.datasource.url:}")
    private String datasourceUrl;

    @Value("${DATABASE_URL:}")
    private String databaseUrl;

    @Value("${spring.profiles.active:}")
    private String activeProfile;

    @Value("${spring.datasource.username:}")
    private String username;

    @Value("${spring.datasource.password:}")
    private String password;

    private String resolveDatabaseUrl() {
        if ("true".equalsIgnoreCase(System.getenv("USE_LOCAL_DB")) || "true".equalsIgnoreCase(System.getProperty("use.local.db"))) {
            log.info("USE_LOCAL_DB is set, connecting to local PostgreSQL at localhost:5432/pms");
            return "jdbc:postgresql://localhost:5432/pms";
        }

        // 1. Check system environment variables explicitly (standard for cloud platforms like Render / Railway / Neon)
        String envDbUrl = System.getenv("DATABASE_URL");
        if (StringUtils.hasText(envDbUrl)) {
            return envDbUrl.trim();
        }

        String envSpringDs = System.getenv("SPRING_DATASOURCE_URL");
        if (StringUtils.hasText(envSpringDs)) {
            return envSpringDs.trim();
        }

        // 2. Check injected properties if non-default
        if (StringUtils.hasText(databaseUrl) && !databaseUrl.contains("localhost:5432/pms")) {
            return databaseUrl.trim();
        }
        if (StringUtils.hasText(datasourceUrl) && !datasourceUrl.contains("localhost:5432/pms")) {
            return datasourceUrl.trim();
        }

        // 3. Search .env.local and .env in current and parent directories (pulled by neon deploy)
        for (String filename : List.of(".env.local", ".env", "../.env.local", "../.env")) {
            File f = new File(filename);
            if (f.exists() && f.isFile()) {
                try {
                    List<String> lines = Files.readAllLines(f.toPath());
                    for (String line : lines) {
                        line = line.trim();
                        if (line.startsWith("DATABASE_URL=")) {
                            String val = line.substring("DATABASE_URL=".length()).trim();
                            if ((val.startsWith("\"") && val.endsWith("\"")) || (val.startsWith("'") && val.endsWith("'"))) {
                                val = val.substring(1, val.length() - 1);
                            }
                            if (StringUtils.hasText(val)) {
                                log.info("Loaded DATABASE_URL from {}", f.getAbsolutePath());
                                return val;
                            }
                        }
                    }
                } catch (Exception e) {
                    log.warn("Could not read {}: {}", f.getAbsolutePath(), e.getMessage());
                }
            }
        }

        // 4. Fallback to default
        return StringUtils.hasText(datasourceUrl) ? datasourceUrl : "jdbc:postgresql://localhost:5432/pms";
    }

    @Bean
    @Primary
    public DataSource dataSource() {
        String rawUrl = resolveDatabaseUrl();
        String effectiveUrl = rawUrl.trim();
        String effectiveUser = username;
        String effectivePassword = password;

        if (effectiveUrl.startsWith("postgres://") || effectiveUrl.startsWith("postgresql://")) {
            try {
                URI uri = new URI(effectiveUrl.replace("postgres://", "postgresql://"));
                String userInfo = uri.getUserInfo();
                if (userInfo != null && userInfo.contains(":")) {
                    String[] parts = userInfo.split(":", 2);
                    effectiveUser = parts[0];
                    effectivePassword = parts[1];
                }

                int port = uri.getPort() == -1 ? 5432 : uri.getPort();
                String path = uri.getPath() != null ? uri.getPath() : "/pms";
                String query = uri.getQuery();

                StringBuilder jdbc = new StringBuilder("jdbc:postgresql://")
                        .append(uri.getHost())
                        .append(":")
                        .append(port)
                        .append(path);

                if (StringUtils.hasText(query)) {
                    jdbc.append("?").append(query);
                } else if (!uri.getHost().contains("localhost") && !uri.getHost().contains("127.0.0.1") && !uri.getHost().startsWith("dpg-")) {
                    jdbc.append("?sslmode=require");
                }
                effectiveUrl = jdbc.toString();
                log.info("Configured DataSource JDBC URL: jdbc:postgresql://{}:{}{}", uri.getHost(), port, path);
            } catch (Exception e) {
                log.warn("Could not parse URI, prepending 'jdbc:' prefix: {}", e.getMessage());
                if (!effectiveUrl.startsWith("jdbc:")) {
                    effectiveUrl = "jdbc:" + effectiveUrl;
                }
            }
        } else {
            log.info("Using configured JDBC URL: {}", effectiveUrl.replaceAll("(?<=://)[^@]+@", "***@"));
        }

        HikariConfig config = new HikariConfig();
        config.setJdbcUrl(effectiveUrl);
        if (StringUtils.hasText(effectiveUser)) {
            config.setUsername(effectiveUser);
        }
        if (StringUtils.hasText(effectivePassword)) {
            config.setPassword(effectivePassword);
        }
        config.setDriverClassName("org.postgresql.Driver");

        // Optimal pool sizing and keepalive for cloud/serverless Postgres (Neon / Railway / Render)
        config.setMaximumPoolSize(15);
        config.setMinimumIdle(2);
        config.setIdleTimeout(180000);
        // Phải nhỏ hơn idle-suspend timeout (~5 phút) của Neon Serverless Postgres
        config.setMaxLifetime(240000);
        // Chủ động kiểm tra/làm mới connection nhàn rỗi trước khi bị proxy/cloud đóng ngầm
        config.setKeepaliveTime(60000);
        config.setValidationTimeout(5000);
        // Tăng timeout kết nối lên 30s để hỗ trợ Neon Serverless Postgres thức dậy từ trạng thái ngủ (Cold Start)
        config.setConnectionTimeout(30000);
        // -1: Hikari không làm sập ứng dụng (crash loop) khi Neon DB đang khởi động chậm
        config.setInitializationFailTimeout(-1);

        // Enforce socket timeouts and TCP keepalive to prevent dead/hung connections
        config.addDataSourceProperty("tcpKeepAlive", "true");
        config.addDataSourceProperty("socketTimeout", "45");
        config.addDataSourceProperty("connectTimeout", "20");
        config.addDataSourceProperty("loginTimeout", "20");

        return new HikariDataSource(config);
    }

    @Bean
    public org.springframework.boot.autoconfigure.flyway.FlywayMigrationStrategy flywayMigrationStrategy() {
        return flyway -> {
            try {
                log.info("Repairing Flyway metadata before migration...");
                flyway.repair();
            } catch (Exception e) {
                log.warn("Flyway repair warning: {}", e.getMessage());
            }
            try {
                log.info("Running Flyway migrations...");
                flyway.migrate();
            } catch (Exception e) {
                log.warn("Flyway migration encountered an issue: {}. Attempting second repair and retry...", e.getMessage());
                try {
                    flyway.repair();
                    flyway.migrate();
                } catch (Exception ex) {
                    log.error("Flyway repair and retry failed: {}", ex.getMessage(), ex);
                    throw ex;
                }
            }
        };
    }
}
