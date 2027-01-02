-- data is the finished game as the phone sent it, or NULL once it is deleted.
-- The ID stays, so an old copy on another device can't bring the game back.
CREATE TABLE games (
  id TEXT PRIMARY KEY,
  data TEXT
) STRICT;

CREATE TABLE streak (
  only_row INTEGER PRIMARY KEY CHECK (only_row = 1),
  count INTEGER NOT NULL,
  last TEXT NOT NULL
) STRICT;
INSERT INTO streak VALUES (1, 0, '');
