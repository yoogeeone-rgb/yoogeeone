CREATE TABLE archive_media (
  id text PRIMARY KEY,
  media_type text NOT NULL,
  byte_length integer NOT NULL
);

CREATE TABLE archive_media_chunks (
  media_id text NOT NULL REFERENCES archive_media(id) ON DELETE CASCADE,
  sequence integer NOT NULL,
  data blob NOT NULL,
  PRIMARY KEY (media_id, sequence)
);
