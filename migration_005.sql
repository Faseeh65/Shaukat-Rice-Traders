CREATE TABLE team_login (
 staff TEXT PRIMARY KEY REFERENCES staff, code TEXT UNIQUE, code_until INTEGER NOT NULL DEFAULT 0,
 grant TEXT UNIQUE, grant_until INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX sale_status ON orders(placed);
PRAGMA user_version=5;
