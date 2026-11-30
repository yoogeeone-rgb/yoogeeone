CREATE TABLE `archive_state` (
  `id` integer PRIMARY KEY NOT NULL CHECK (`id` = 1),
  `version` integer NOT NULL,
  `state` text NOT NULL
);
