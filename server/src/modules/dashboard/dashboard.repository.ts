import { Prisma } from '@prisma/client';
import prisma from '../../lib/prisma';
import { displayedProductName } from '../../utils/database';
import type { Lang } from '../../utils/schemas';
import type {
  DashboardOverview,
  RecentMovement,
  StockLevelProduct,
  StockTotals,
} from './dashboard.types';

// Raw SQL where quantity is compared with minimum_stock or multiplied by cost_price: Prisma
// cannot express either across the two tables.
const PRODUCT_BALANCES = Prisma.sql`
  FROM products p JOIN inventory_balances b ON b.product_id = p.id
  WHERE p.status = 'ACTIVE'`;
const LOW_STOCK = Prisma.sql`b.quantity > 0 AND b.quantity <= p.minimum_stock`;

interface OverviewRow {
  totalProducts: bigint;
  totalCategories: bigint;
  totalSuppliers: bigint;
  totalStockQuantity: bigint;
  lowStockProducts: bigint;
  outOfStockProducts: bigint;
  totalInventoryCostValue: string;
}

/** A single statement, so that all the figures describe the same moment. */
export async function getOverviewRepository(): Promise<DashboardOverview> {
  const rows = await prisma.$queryRaw<OverviewRow[]>`
    SELECT
      COUNT(*) AS "totalProducts",
      (SELECT COUNT(*) FROM categories WHERE status = 'ACTIVE') AS "totalCategories",
      (SELECT COUNT(*) FROM suppliers WHERE status = 'ACTIVE') AS "totalSuppliers",
      COALESCE(SUM(b.quantity), 0) AS "totalStockQuantity",
      COUNT(*) FILTER (WHERE ${LOW_STOCK}) AS "lowStockProducts",
      COUNT(*) FILTER (WHERE b.quantity = 0) AS "outOfStockProducts",
      COALESCE(SUM(p.cost_price * b.quantity), 0)::text AS "totalInventoryCostValue"
    ${PRODUCT_BALANCES}`;
  // An aggregate without GROUP BY always returns one row.
  const row = rows[0]!;
  return {
    totalProducts: Number(row.totalProducts),
    totalCategories: Number(row.totalCategories),
    totalSuppliers: Number(row.totalSuppliers),
    totalStockQuantity: Number(row.totalStockQuantity),
    lowStockProducts: Number(row.lowStockProducts),
    outOfStockProducts: Number(row.outOfStockProducts),
    totalInventoryCostValue: new Prisma.Decimal(row.totalInventoryCostValue).toFixed(2),
  };
}

/** One page of active products meeting a condition on their stock, with the match count. */
async function findStockLevelProducts(
  condition: Prisma.Sql,
  order: Prisma.Sql,
  skip: number,
  take: number,
): Promise<{ items: StockLevelProduct[]; totalItems: number }> {
  const [items, counts] = await prisma.$transaction([
    prisma.$queryRaw<StockLevelProduct[]>`
      SELECT p.id, p.name, p.name_hy AS "nameHy", p.name_ru AS "nameRu", p.sku, b.quantity,
        p.minimum_stock AS "minimumStock"
      ${PRODUCT_BALANCES} AND ${condition}
      ORDER BY ${order}
      LIMIT ${take} OFFSET ${skip}`,
    prisma.$queryRaw<{ total: bigint }[]>`
      SELECT COUNT(*) AS total ${PRODUCT_BALANCES} AND ${condition}`,
  ]);
  return { items, totalItems: Number(counts[0]!.total) };
}

export function findLowStockProductsRepository(
  lang: Lang,
  skip: number,
  take: number,
): Promise<{ items: StockLevelProduct[]; totalItems: number }> {
  const order = Prisma.sql`b.quantity, ${displayedProductName[lang]}, p.id`;
  return findStockLevelProducts(LOW_STOCK, order, skip, take);
}

export function findOutOfStockProductsRepository(
  lang: Lang,
  skip: number,
  take: number,
): Promise<{ items: StockLevelProduct[]; totalItems: number }> {
  // The id keeps pages stable between equal names.
  const order = Prisma.sql`${displayedProductName[lang]}, p.id`;
  return findStockLevelProducts(Prisma.sql`b.quantity = 0`, order, skip, take);
}

export function findRecentMovementsRepository(take: number): Promise<RecentMovement[]> {
  return prisma.stockMovement.findMany({
    take,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    // Named fields only: the performer's email, role and password hash must not be read.
    select: {
      id: true,
      product: { select: { id: true, name: true, nameHy: true, nameRu: true, sku: true } },
      type: true,
      quantity: true,
      reason: true,
      createdAt: true,
      user: { select: { id: true, firstName: true, lastName: true } },
    },
  });
}

/** Units moved in each direction. The end of the range, if any, is exclusive. */
export async function sumMovementQuantitiesRepository(
  createdFrom: Date,
  createdBefore: Date | undefined,
): Promise<StockTotals> {
  const groups = await prisma.stockMovement.groupBy({
    by: ['type'],
    where: { createdAt: { gte: createdFrom, ...(createdBefore && { lt: createdBefore }) } },
    _sum: { quantity: true },
  });
  const total = (type: 'IN' | 'OUT'): number =>
    Number(groups.find((group) => group.type === type)?._sum.quantity ?? 0);
  return { stockIn: total('IN'), stockOut: total('OUT') };
}
