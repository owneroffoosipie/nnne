-- Creator-owned Sales/RM follow-up calendar and immutable activity history.

CREATE TABLE IF NOT EXISTS staff_follow_ups (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  creator_id INT UNSIGNED NOT NULL,
  scheduled_date DATE NOT NULL,
  scheduled_time TIME NULL,
  summary VARCHAR(500) NOT NULL,
  status ENUM('pending', 'completed', 'cancelled') NOT NULL DEFAULT 'pending',
  completed_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_staff_followups_creator_date (creator_id, scheduled_date, status),
  KEY idx_staff_followups_creator_status_date (creator_id, status, scheduled_date),
  KEY idx_staff_followups_user_creator_date (user_id, creator_id, scheduled_date),
  CONSTRAINT fk_staff_followups_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_followups_creator FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS staff_follow_up_activity (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  follow_up_id BIGINT UNSIGNED NOT NULL,
  actor_id INT UNSIGNED NOT NULL,
  action ENUM('created', 'note', 'completed', 'rescheduled', 'reopened', 'cancelled') NOT NULL,
  note TEXT NULL,
  from_scheduled_date DATE NULL,
  from_scheduled_time TIME NULL,
  to_scheduled_date DATE NULL,
  to_scheduled_time TIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_staff_followup_activity_followup (follow_up_id, created_at),
  CONSTRAINT fk_staff_followup_activity_followup
    FOREIGN KEY (follow_up_id) REFERENCES staff_follow_ups(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_followup_activity_actor
    FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
