CREATE TABLE mall_browser_pass (digest TEXT PRIMARY KEY, session_digest TEXT NOT NULL, sealed TEXT NOT NULL, expires INTEGER NOT NULL, device TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX mall_browser_pass_expiry ON mall_browser_pass(expires);
