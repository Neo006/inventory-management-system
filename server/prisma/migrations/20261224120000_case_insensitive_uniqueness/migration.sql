-- Category names and product SKUs are unique regardless of letter case.
-- Prisma cannot express an index on an expression, so these exist only here.
-- Creating them fails, changing nothing, if the data already holds such duplicates.

-- CreateIndex
CREATE UNIQUE INDEX "categories_name_lower_key" ON "categories" (lower("name"));

-- CreateIndex
CREATE UNIQUE INDEX "products_sku_lower_key" ON "products" (lower("sku"));
