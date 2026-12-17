-- The UK Malifaux painting challenge: each entrant pledges an SS amount to
-- paint per month, and we record their pledge and total SS painted per year.
-- Entered by hand from the organisers' spreadsheet.

CREATE TABLE painting_challenge (
  year integer NOT NULL,
  player_id integer NOT NULL REFERENCES player(id) ON DELETE CASCADE,
  -- Totem 1, Minion 6, Enforcer 11, Henchman 16, Master 21.
  pledge_ss integer NOT NULL CHECK (pledge_ss IN (1, 6, 11, 16, 21)),
  painted_ss integer NOT NULL DEFAULT 0 CHECK (painted_ss >= 0),
  updated_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (year, player_id)
);

CREATE INDEX idx_painting_challenge_player ON painting_challenge (player_id);
