ALTER TABLE mall_session ADD COLUMN seen INTEGER;
--> statement-breakpoint
CREATE TABLE mall_print (id TEXT PRIMARY KEY, staff TEXT NOT NULL REFERENCES mall_staff(id), day TEXT NOT NULL, pages INTEGER NOT NULL, confirmed INTEGER, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX mall_print_day_staff ON mall_print(day,staff);
--> statement-breakpoint
CREATE INDEX mall_session_presence ON mall_session(kind,principal,seen);
--> statement-breakpoint
CREATE TABLE mall_brand (id INTEGER PRIMARY KEY CHECK(id=1), png TEXT NOT NULL);
