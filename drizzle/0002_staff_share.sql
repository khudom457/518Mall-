ALTER TABLE mall_staff ADD COLUMN share_key TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX mall_staff_share_key ON mall_staff(share_key);
