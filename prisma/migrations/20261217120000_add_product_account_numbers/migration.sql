BEGIN;

CREATE SEQUENCE "CustomerAccountNumber_seq";
ALTER TABLE "Product" ADD COLUMN "code" TEXT NOT NULL DEFAULT '';
ALTER TABLE "CustomerAccount" ADD COLUMN "accountNumber" TEXT NOT NULL DEFAULT '';

-- Generate readable codes from the product name. Resolve identical names
-- deterministically while holding a lock for each base code.
CREATE FUNCTION glv_product_code(product_name text) RETURNS text
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  base text;
  word text;
  candidate text;
  suffix integer := 1;
BEGIN
  SELECT token INTO word FROM regexp_split_to_table(upper(product_name), '[^A-Z0-9]+')
    WITH ORDINALITY AS words(token, position)
    WHERE token ~ '[A-Z]' AND token <> 'GLV' ORDER BY position DESC LIMIT 1;
  base := left(regexp_replace(coalesce(word, 'PRODUCT'), '[^A-Z]', '', 'g'), 3) ||
    left(regexp_replace(product_name, '[^0-9]', '', 'g'), 5);
  IF length(base) < 2 THEN base := base || 'X'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('glv-product-code:' || base));
  candidate := base;
  WHILE EXISTS (SELECT 1 FROM "Product" WHERE "code" = candidate) LOOP
    suffix := suffix + 1;
    candidate := base || '-' || suffix;
  END LOOP;
  RETURN candidate;
END;
$$;

DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT id, name FROM "Product" ORDER BY id LOOP
    UPDATE "Product" SET "code" = glv_product_code(p.name) WHERE id = p.id;
  END LOOP;
END;
$$;
CREATE UNIQUE INDEX "Product_code_key" ON "Product"("code");
ALTER TABLE "Product" ADD CONSTRAINT "Product_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9-]{1,17}$');

CREATE FUNCTION glv_product_code_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.code IS NULL OR NEW.code = '' THEN NEW.code := glv_product_code(NEW.name); END IF;
  ELSIF NEW.code IS DISTINCT FROM OLD.code THEN
    RAISE EXCEPTION 'Product codes cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER glv_product_code_guard BEFORE INSERT OR UPDATE OF code ON "Product"
FOR EACH ROW EXECUTE FUNCTION glv_product_code_guard();

CREATE FUNCTION glv_format_account_number(product_code text, account_year text, serial text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT 'GLV/ACC/' || product_code || '/' || account_year || '/' ||
    lpad(serial, greatest(6, length(serial)), '0')
$$;

DO $$
DECLARE account_row record;
BEGIN
  FOR account_row IN
    SELECT a.id, a."createdAt", p.code FROM "CustomerAccount" a
    JOIN "Product" p ON p.id = a."productId" ORDER BY a."createdAt", a.id
  LOOP
    UPDATE "CustomerAccount" SET "accountNumber" =
      glv_format_account_number(account_row.code, to_char(account_row."createdAt", 'YY'), nextval('"CustomerAccountNumber_seq"')::text)
    WHERE id = account_row.id;
  END LOOP;
END;
$$;
CREATE UNIQUE INDEX "CustomerAccount_accountNumber_key" ON "CustomerAccount"("accountNumber");

CREATE TABLE "AccountNumberAlias" (
  "number" TEXT PRIMARY KEY,
  "accountId" TEXT NOT NULL REFERENCES "CustomerAccount"(id) ON DELETE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AccountNumberAlias_accountId_idx" ON "AccountNumberAlias"("accountId");
ALTER TABLE "AccountNumberAlias" ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION glv_account_number_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE product_code text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT code INTO STRICT product_code FROM "Product" WHERE id = NEW."productId";
    NEW."accountNumber" := glv_format_account_number(product_code, to_char(NEW."createdAt", 'YY'),
      nextval('"CustomerAccountNumber_seq"')::text);
  ELSIF NEW."productId" IS DISTINCT FROM OLD."productId" THEN
    SELECT code INTO STRICT product_code FROM "Product" WHERE id = NEW."productId";
    NEW."accountNumber" := glv_format_account_number(product_code,
      split_part(OLD."accountNumber", '/', 4), split_part(OLD."accountNumber", '/', 5));
    INSERT INTO "AccountNumberAlias" ("number", "accountId") VALUES (OLD."accountNumber", OLD.id)
      ON CONFLICT ("number") DO NOTHING;
    DELETE FROM "AccountNumberAlias" WHERE "number" = NEW."accountNumber" AND "accountId" = OLD.id;
  ELSIF NEW."accountNumber" IS DISTINCT FROM OLD."accountNumber" THEN
    RAISE EXCEPTION 'Account numbers cannot be changed directly';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER glv_account_number_guard BEFORE INSERT OR UPDATE OF "productId", "accountNumber" ON "CustomerAccount"
FOR EACH ROW EXECUTE FUNCTION glv_account_number_guard();

COMMIT;
