-- ============================================================
-- Warranty Registration System – Database Initialization
-- ============================================================
-- Run this script to create the database, all tables, indexes,
-- and constraints.
-- ============================================================

-- Create and select the target database (name must match DATABASE_URL in .env)
CREATE DATABASE IF NOT EXISTS warranty_db
    DEFAULT CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;
USE warranty_db;

-- Admin users table
CREATE TABLE IF NOT EXISTS admin_users (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    username    VARCHAR(100)  NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    enabled     BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE INDEX uk_admin_username (username),
    INDEX idx_admin_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Form fields table
CREATE TABLE IF NOT EXISTS form_fields (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    field_key   VARCHAR(100)  NOT NULL,
    label       VARCHAR(255)  NOT NULL,
    field_type  VARCHAR(50)   NOT NULL,
    required    BOOLEAN       NOT NULL DEFAULT FALSE,
    enabled     BOOLEAN       NOT NULL DEFAULT TRUE,
    sort_order  INT           NOT NULL DEFAULT 0,
    placeholder VARCHAR(255)  NULL,
    help_text   VARCHAR(500)  NULL,
    created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE INDEX uk_field_key (field_key),
    INDEX idx_field_key (field_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Field options table
CREATE TABLE IF NOT EXISTS field_options (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    field_id     INT           NOT NULL,
    option_value VARCHAR(255)  NOT NULL,
    option_label VARCHAR(255)  NOT NULL,
    enabled      BOOLEAN       NOT NULL DEFAULT TRUE,
    sort_order   INT           NOT NULL DEFAULT 0,
    created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (field_id) REFERENCES form_fields(id) ON DELETE CASCADE,
    UNIQUE INDEX uk_field_option (field_id, option_value),
    INDEX idx_field_options_field_id (field_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Warranty registrations table
CREATE TABLE IF NOT EXISTS warranty_registrations (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    name           VARCHAR(255)  NULL,
    email          VARCHAR(255)  NULL,
    phone          VARCHAR(50)   NULL,
    platform_value VARCHAR(255)  NULL,
    product_value  VARCHAR(255)  NULL,
    sn_code        VARCHAR(255)  NULL,
    answers_json   TEXT          NULL,
    created_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE INDEX uk_sn_code (sn_code),
    INDEX idx_name (name),
    INDEX idx_email (email),
    INDEX idx_phone (phone),
    INDEX idx_platform_value (platform_value),
    INDEX idx_product_value (product_value),
    INDEX idx_sn_code (sn_code),
    INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
