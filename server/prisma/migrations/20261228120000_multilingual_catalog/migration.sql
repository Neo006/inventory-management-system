-- English, Armenian and Russian names and descriptions for categories and products.
-- The existing columns hold the English values; the new ones are optional and start as NULL.

-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "description_hy" TEXT,
ADD COLUMN     "description_ru" TEXT,
ADD COLUMN     "name_hy" VARCHAR(150),
ADD COLUMN     "name_ru" VARCHAR(150);

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "description_hy" TEXT,
ADD COLUMN     "description_ru" TEXT,
ADD COLUMN     "name_hy" VARCHAR(200),
ADD COLUMN     "name_ru" VARCHAR(200);

-- Category names are unique, ignoring case, in each displayed language: the translation,
-- or the English name when there is none. Prisma cannot express an index on an expression,
-- so these exist only here. English is covered by "categories_name_lower_key".
-- Product names need not be unique.

-- CreateIndex
CREATE UNIQUE INDEX "categories_name_hy_lower_key" ON "categories" (lower(COALESCE("name_hy", "name")));

-- CreateIndex
CREATE UNIQUE INDEX "categories_name_ru_lower_key" ON "categories" (lower(COALESCE("name_ru", "name")));
