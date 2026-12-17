ALTER TABLE mall_staff ADD COLUMN slug TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX mall_staff_slug ON mall_staff(slug);
