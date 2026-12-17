CREATE TABLE mall_vip_notice (staff TEXT PRIMARY KEY REFERENCES mall_staff(id), message TEXT NOT NULL, audio TEXT NOT NULL, revision TEXT NOT NULL);
