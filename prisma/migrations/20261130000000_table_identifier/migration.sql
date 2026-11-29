BEGIN;
ALTER TABLE "DiningTable" ALTER COLUMN "number" TYPE TEXT USING "number"::TEXT;
CREATE UNIQUE INDEX "DiningTable_restaurantId_identifier_ci_key"
  ON "DiningTable" ("restaurantId", lower("number"));
COMMIT;
