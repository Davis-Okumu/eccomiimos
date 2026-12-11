CREATE TABLE `report_definitions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    code VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name VARCHAR(200) NOT NULL,
    description TEXT NULL,
    report_type VARCHAR(50) NOT NULL,
    parameter_schema JSON NULL,
    is_active TINYINT UNSIGNED NOT NULL DEFAULT 1,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    UNIQUE KEY (`public_id`),
    UNIQUE KEY (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `report_runs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    report_definition_id BIGINT UNSIGNED NOT NULL,
    requested_by_admin_id BIGINT UNSIGNED NULL,
    output_media_id BIGINT UNSIGNED NULL,
    parameters_json JSON NULL,
    output_format VARCHAR(30) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    started_at DATETIME(6) NULL,
    completed_at DATETIME(6) NULL,
    expires_at DATETIME(6) NULL,
    failure_code VARCHAR(100) NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    UNIQUE KEY (`public_id`),
    FOREIGN KEY (`report_definition_id`) REFERENCES `report_definitions` (`id`) ON DELETE RESTRICT,
    FOREIGN KEY (`requested_by_admin_id`) REFERENCES `administrators` (`id`) ON DELETE SET NULL,
    FOREIGN KEY (`output_media_id`) REFERENCES `media` (`id`) ON DELETE SET NULL,
    KEY (`status`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `scheduled_reports` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    report_definition_id BIGINT UNSIGNED NOT NULL,
    administrator_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(200) NOT NULL,
    schedule_expression VARCHAR(100) NOT NULL,
    timezone VARCHAR(64) NOT NULL,
    parameters_json JSON NULL,
    next_run_at DATETIME(6) NULL,
    last_run_at DATETIME(6) NULL,
    is_active TINYINT UNSIGNED NOT NULL DEFAULT 1,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    UNIQUE KEY (`public_id`),
    FOREIGN KEY (`report_definition_id`) REFERENCES `report_definitions` (`id`) ON DELETE RESTRICT,
    FOREIGN KEY (`administrator_id`) REFERENCES `administrators` (`id`) ON DELETE RESTRICT,
    KEY (`is_active`, `next_run_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `dashboard_metric_snapshots` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    metric_key VARCHAR(150) NOT NULL,
    metric_date DATE NOT NULL,
    dimension_key VARCHAR(150) NOT NULL,
    metric_value DECIMAL(24,6) NOT NULL,
    metadata_json JSON NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    UNIQUE KEY (`metric_key`, `metric_date`, `dimension_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
