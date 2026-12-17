CREATE TABLE mall_admin (email TEXT PRIMARY KEY, verifier TEXT, salt TEXT, invite TEXT UNIQUE, expires INTEGER, owner INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE mall_staff (id TEXT PRIMARY KEY, name TEXT NOT NULL, digest TEXT UNIQUE NOT NULL, enabled INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE TABLE mall_session (digest TEXT PRIMARY KEY, principal TEXT NOT NULL, kind TEXT NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE mall_copy (lang TEXT NOT NULL, original TEXT NOT NULL, replacement TEXT NOT NULL, PRIMARY KEY(lang,original));
--> statement-breakpoint
CREATE TABLE mall_login_limit (key TEXT PRIMARY KEY, window INTEGER NOT NULL, tries INTEGER NOT NULL);
