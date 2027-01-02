-- data is the finished game as the phone sent it, or NULL once it is deleted.
-- The ID stays, so an old copy on another device can't bring the game back.
CREATE TABLE games (
  id TEXT PRIMARY KEY,
  data JSONB
);

CREATE TABLE streak (
  only_row BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (only_row),
  count INTEGER NOT NULL,
  last TEXT NOT NULL
);
INSERT INTO streak (count, last) VALUES (0, '');
