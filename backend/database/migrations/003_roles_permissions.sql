CREATE TABLE `roles` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    role_scope ENUM('admin','client') NOT NULL,
    code VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name VARCHAR(150) NOT NULL,
    description TEXT NULL,
    is_system TINYINT UNSIGNED NOT NULL DEFAULT 0,
    is_active TINYINT UNSIGNED NOT NULL DEFAULT 1,
    created_by_admin_id BIGINT UNSIGNED NULL,
    updated_by_admin_id BIGINT UNSIGNED NULL,
    archived_at DATETIME(6) NULL,
    row_version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    UNIQUE KEY (`public_id`),
    UNIQUE KEY (`role_scope`, `code`),
    UNIQUE KEY (`id`, `role_scope`),
    FOREIGN KEY (`created_by_admin_id`) REFERENCES `administrators` (`id`) ON DELETE SET NULL,
    FOREIGN KEY (`updated_by_admin_id`) REFERENCES `administrators` (`id`) ON DELETE SET NULL,
    CHECK (is_system IN (0,1) AND is_active IN (0,1)),
    CHECK (archived_at IS NULL OR is_active = 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `permissions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    permission_scope ENUM('admin','client') NOT NULL,
    code VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    resource VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    `action` VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    access_scope ENUM('own','assigned','all') NOT NULL,
    name VARCHAR(150) NOT NULL,
    description TEXT NULL,
    is_system TINYINT UNSIGNED NOT NULL DEFAULT 1,
    is_active TINYINT UNSIGNED NOT NULL DEFAULT 1,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    UNIQUE KEY (`public_id`),
    UNIQUE KEY (`permission_scope`, `code`),
    UNIQUE KEY (`id`, `permission_scope`),
    UNIQUE KEY (`permission_scope`, `resource`, `action`, `access_scope`),
    CHECK (permission_scope <> 'client' OR access_scope = 'own')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `role_permissions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    role_id BIGINT UNSIGNED NOT NULL,
    permission_id BIGINT UNSIGNED NOT NULL,
    assignment_scope ENUM('admin','client') NOT NULL,
    granted_by_admin_id BIGINT UNSIGNED NULL,
    granted_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    UNIQUE KEY (`role_id`, `permission_id`),
    FOREIGN KEY (role_id, assignment_scope) REFERENCES roles (id, role_scope) ON DELETE CASCADE,
    FOREIGN KEY (permission_id, assignment_scope) REFERENCES permissions (id, permission_scope) ON DELETE RESTRICT,
    FOREIGN KEY (`granted_by_admin_id`) REFERENCES `administrators` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `administrator_roles` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    administrator_id BIGINT UNSIGNED NOT NULL,
    role_id BIGINT UNSIGNED NOT NULL,
    assignment_scope ENUM('admin','client') NOT NULL DEFAULT 'admin',
    assigned_by_admin_id BIGINT UNSIGNED NULL,
    assigned_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    expires_at DATETIME(6) NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    UNIQUE KEY (`administrator_id`, `role_id`),
    FOREIGN KEY (`administrator_id`) REFERENCES `administrators` (`id`) ON DELETE CASCADE,
    FOREIGN KEY (role_id, assignment_scope) REFERENCES roles (id, role_scope) ON DELETE RESTRICT,
    FOREIGN KEY (`assigned_by_admin_id`) REFERENCES `administrators` (`id`) ON DELETE SET NULL,
    CHECK (assignment_scope = 'admin'),
    CHECK (expires_at IS NULL OR expires_at > assigned_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `role_assignment_history` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    account_scope ENUM('admin','client') NOT NULL,
    account_id BIGINT UNSIGNED NOT NULL,
    role_id BIGINT UNSIGNED NOT NULL,
    role_code VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    change_type VARCHAR(30) NOT NULL,
    performed_by_admin_id BIGINT UNSIGNED NULL,
    previous_expiry DATETIME(6) NULL,
    new_expiry DATETIME(6) NULL,
    reason VARCHAR(500) NULL,
    request_id CHAR(36) NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    UNIQUE KEY (`public_id`),
    KEY (`account_scope`, `account_id`, `created_at`),
    FOREIGN KEY (`performed_by_admin_id`) REFERENCES `administrators` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `role_permission_history` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    assignment_scope ENUM('admin','client') NOT NULL,
    role_id BIGINT UNSIGNED NOT NULL,
    permission_id BIGINT UNSIGNED NOT NULL,
    role_code VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    permission_code VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    change_type VARCHAR(30) NOT NULL,
    performed_by_admin_id BIGINT UNSIGNED NULL,
    reason VARCHAR(500) NULL,
    request_id CHAR(36) NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    UNIQUE KEY (`public_id`),
    KEY (`role_id`, `created_at`),
    FOREIGN KEY (`performed_by_admin_id`) REFERENCES `administrators` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
