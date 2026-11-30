CREATE TABLE archive_login_attempts (
  client text PRIMARY KEY,
  window_start integer NOT NULL,
  attempts integer NOT NULL
);
