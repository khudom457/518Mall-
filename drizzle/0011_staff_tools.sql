CREATE TABLE mall_staff_tools(id INTEGER PRIMARY KEY CHECK(id=1), record INTEGER NOT NULL DEFAULT 0, voice INTEGER NOT NULL DEFAULT 0, telegram INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
INSERT INTO mall_staff_tools(id) VALUES(1);
