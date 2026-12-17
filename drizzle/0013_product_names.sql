CREATE TABLE mall_product_names (
  kind TEXT NOT NULL,
  principal TEXT NOT NULL,
  original TEXT NOT NULL,
  lang TEXT NOT NULL,
  label TEXT NOT NULL,
  PRIMARY KEY(kind, principal, original, lang)
);
