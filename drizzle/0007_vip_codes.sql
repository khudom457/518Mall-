ALTER TABLE mall_staff ADD COLUMN access_code TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX mall_vip_code ON mall_staff(access_code);
