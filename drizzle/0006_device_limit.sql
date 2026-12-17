ALTER TABLE mall_staff ADD COLUMN device_limit INTEGER CHECK(device_limit >= 1);
--> statement-breakpoint
CREATE INDEX mall_session_slots ON mall_session(principal,kind,expires);
