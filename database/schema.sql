-- Schema tương thích MySQL 8.0+ / MariaDB 10.6+ (CloudPanel)
-- Import trực tiếp file này trong phpMyAdmin của CloudPanel.

CREATE TABLE IF NOT EXISTS admin_users (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  email VARCHAR(191) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(120) NOT NULL DEFAULT 'Quản trị viên',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS categories (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  type ENUM('income', 'expense') NOT NULL,
  color VARCHAR(20) NOT NULL DEFAULT '#0F172A',
  sort_order INT NOT NULL DEFAULT 0,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS transactions (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  type ENUM('income', 'expense') NOT NULL,
  amount BIGINT NOT NULL,
  category_id VARCHAR(64) NOT NULL,
  category_name VARCHAR(100) NOT NULL,
  title VARCHAR(180) NOT NULL,
  note TEXT,
  tx_date DATE NOT NULL,
  payment_method VARCHAR(60) NOT NULL DEFAULT 'Chuyển khoản',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_transactions_date (tx_date),
  INDEX idx_transactions_type (type),
  INDEX idx_transactions_category (category_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tasks (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  description TEXT,
  priority ENUM('low', 'medium', 'high') NOT NULL DEFAULT 'medium',
  status ENUM('todo', 'in_progress', 'done') NOT NULL DEFAULT 'todo',
  due_date DATE NULL,
  due_time VARCHAR(10) NULL,
  remind_minutes INT NOT NULL DEFAULT 30,
  remind_sent TINYINT(1) NOT NULL DEFAULT 0,
  category_label VARCHAR(80) NOT NULL DEFAULT 'Công việc',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_tasks_status (status),
  INDEX idx_tasks_due (due_date, due_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notification_settings (
  id TINYINT NOT NULL PRIMARY KEY,
  daily_enabled TINYINT(1) NOT NULL DEFAULT 1,
  daily_time VARCHAR(10) NOT NULL DEFAULT '20:30',
  expense_reminder_enabled TINYINT(1) NOT NULL DEFAULT 1,
  task_reminder_minutes INT NOT NULL DEFAULT 30,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notification_logs (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  type VARCHAR(40) NOT NULL DEFAULT 'reminder',
  related_id VARCHAR(64) NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notification_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dữ liệu mặc định cho danh mục Thu / Chi nhà chùa
INSERT IGNORE INTO categories (id, name, type, color, sort_order, is_default) VALUES
  ('cat_inc_tam_bao', 'Cúng dường Tam Bảo', 'income', '#047857', 1, 1),
  ('cat_inc_cong_duc', 'Hòm công đức', 'income', '#059669', 2, 1),
  ('cat_inc_le', 'Cúng lễ & Trai tăng', 'income', '#0D9488', 3, 1),
  ('cat_inc_xay_dung', 'Xây dựng & Trùng tu', 'income', '#15803D', 4, 1),
  ('cat_inc_tu_thien', 'Quỹ từ thiện & Cơm chay', 'income', '#0F766E', 5, 1),
  ('cat_inc_other', 'Thu khác', 'income', '#475569', 6, 1),
  ('cat_exp_huong_hoa', 'Hương đèn & Hoa quả', 'expense', '#B45309', 1, 1),
  ('cat_exp_bep_chay', 'Chợ & Thực phẩm chay', 'expense', '#BE123C', 2, 1),
  ('cat_exp_dien_nuoc', 'Điện, nước & Sinh hoạt', 'expense', '#334155', 3, 1),
  ('cat_exp_sua_chua', 'Sửa chữa & Vệ sinh chùa', 'expense', '#475569', 4, 1),
  ('cat_exp_tu_thien', 'Từ thiện & Phát quà', 'expense', '#9F1239', 5, 1),
  ('cat_exp_other', 'Chi khác', 'expense', '#64748B', 6, 1);

INSERT IGNORE INTO notification_settings (id, daily_enabled, daily_time, expense_reminder_enabled, task_reminder_minutes)
VALUES (1, 1, '20:00', 1, 30);
