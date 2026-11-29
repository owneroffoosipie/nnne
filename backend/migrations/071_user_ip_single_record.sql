-- Keep one IP row per user in user_ip_sessions (dedupe existing rows)

DELETE s1 FROM user_ip_sessions s1
INNER JOIN user_ip_sessions s2
  ON s1.user_id = s2.user_id AND s1.id < s2.id;

ALTER TABLE user_ip_sessions
  ADD UNIQUE KEY uq_user_ip_sessions_user (user_id);
