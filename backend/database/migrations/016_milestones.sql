CREATE TABLE `milestones` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    project_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT NULL,
    sequence_number INT UNSIGNED NOT NULL,
    weight_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
    progress_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
    start_date DATE NULL,
    due_date DATE NULL,
    completed_at DATETIME(6) NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    row_version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    UNIQUE KEY (`public_id`),
    FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE RESTRICT,
    UNIQUE KEY (`project_id`, `sequence_number`),
    CHECK (weight_percent BETWEEN 0 AND 100),
    CHECK (progress_percent BETWEEN 0 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `milestone_dependencies` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    milestone_id BIGINT UNSIGNED NOT NULL,
    depends_on_id BIGINT UNSIGNED NOT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    FOREIGN KEY (`milestone_id`) REFERENCES `milestones` (`id`) ON DELETE CASCADE,
    FOREIGN KEY (`depends_on_id`) REFERENCES `milestones` (`id`) ON DELETE RESTRICT,
    UNIQUE KEY (`milestone_id`, `depends_on_id`),
    CHECK (milestone_id <> depends_on_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `milestone_approvals` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    milestone_id BIGINT UNSIGNED NOT NULL,
    client_id BIGINT UNSIGNED NULL,
    administrator_id BIGINT UNSIGNED NULL,
    decision VARCHAR(30) NOT NULL,
    comments TEXT NULL,
    decided_at DATETIME(6) NOT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    UNIQUE KEY (`public_id`),
    FOREIGN KEY (`milestone_id`) REFERENCES `milestones` (`id`) ON DELETE RESTRICT,
    FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`) ON DELETE RESTRICT,
    FOREIGN KEY (`administrator_id`) REFERENCES `administrators` (`id`) ON DELETE RESTRICT,
    CHECK ((client_id IS NULL) <> (administrator_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
