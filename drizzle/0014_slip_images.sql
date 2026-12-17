CREATE TABLE mall_slip_image (
 print_id TEXT NOT NULL REFERENCES mall_print(id) ON DELETE CASCADE,
 page INTEGER NOT NULL,
 jpeg TEXT NOT NULL,
 PRIMARY KEY(print_id,page)
);
