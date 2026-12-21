-- DealMind database setup for MySQL 8+
-- Run once:  mysql -u root -p < schema.sql

CREATE DATABASE IF NOT EXISTS dealmind CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE dealmind;

-- One row per account. Passwords are stored only as bcrypt hashes, never as plain text.
CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100)  NOT NULL,
  email         VARCHAR(190)  NOT NULL UNIQUE,
  phone         VARCHAR(20)   NULL,
  password_hash VARCHAR(100)  NOT NULL,
  created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at TIMESTAMP     NULL
);

-- Every signup and login attempt, so you can see activity in your database.
CREATE TABLE IF NOT EXISTS login_events (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NULL,
  email      VARCHAR(190) NOT NULL,
  event      ENUM('signup','login_ok','login_failed','logout') NOT NULL,
  ip         VARCHAR(45)  NULL,
  user_agent VARCHAR(255) NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id),
  INDEX (email),
  CONSTRAINT fk_events_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- Optional: a separate MySQL user for the app instead of root (change the password!)
-- CREATE USER 'dealmind_app'@'localhost' IDENTIFIED BY 'change-this-password';
-- GRANT SELECT, INSERT, UPDATE ON dealmind.* TO 'dealmind_app'@'localhost';
