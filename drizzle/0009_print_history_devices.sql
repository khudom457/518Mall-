ALTER TABLE mall_staff ADD COLUMN paired INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE mall_session ADD COLUMN device TEXT;
--> statement-breakpoint
CREATE TABLE mall_admin_print(id TEXT PRIMARY KEY, staff TEXT NOT NULL, day TEXT NOT NULL, pages INTEGER NOT NULL, created INTEGER NOT NULL, confirmed INTEGER);
--> statement-breakpoint
CREATE INDEX mall_print_history ON mall_print(created DESC,id DESC);
--> statement-breakpoint
CREATE INDEX mall_admin_print_history ON mall_admin_print(created DESC,id DESC);
