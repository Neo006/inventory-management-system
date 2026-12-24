import { EntityStatus, Prisma } from '@prisma/client';
import prisma from '../../lib/prisma';
import { escapeLike } from '../../utils/database';
import type { SupplierDetails } from './suppliers.types';

const SUPPLIER_DETAILS = {
  id: true,
  name: true,
  contactPerson: true,
  email: true,
  phone: true,
  address: true,
  description: true,
  status: true,
  _count: { select: { products: { where: { status: { not: 'DELETED' } } } } },
} satisfies Prisma.SupplierSelect;

type SupplierRow = Prisma.SupplierGetPayload<{ select: typeof SUPPLIER_DETAILS }>;

function toDetails({ _count, ...supplier }: SupplierRow): SupplierDetails {
  return { ...supplier, productCount: _count.products };
}

export interface SupplierFilter {
  search?: string | undefined;
  status?: EntityStatus | undefined;
}

/** One page of matching suppliers, newest first, with the total number of matches. */
export async function findSuppliersRepository(
  { search, status }: SupplierFilter,
  skip: number,
  take: number,
): Promise<{ items: SupplierDetails[]; totalItems: number }> {
  const where: Prisma.SupplierWhereInput = {
    ...(status && { status }),
    ...(search && { name: { contains: escapeLike(search), mode: 'insensitive' } }),
  };
  const [rows, totalItems] = await prisma.$transaction([
    prisma.supplier.findMany({
      where,
      skip,
      take,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: SUPPLIER_DETAILS,
    }),
    prisma.supplier.count({ where }),
  ]);
  return { items: rows.map(toDetails), totalItems };
}

export async function findSupplierByIdRepository(id: string): Promise<SupplierDetails | null> {
  const row = await prisma.supplier.findUnique({ where: { id }, select: SUPPLIER_DETAILS });
  return row && toDetails(row);
}

export async function createSupplierRepository(
  data: Prisma.SupplierCreateInput,
): Promise<SupplierDetails> {
  return toDetails(await prisma.supplier.create({ data, select: SUPPLIER_DETAILS }));
}

export async function updateSupplierRepository(
  id: string,
  data: Prisma.SupplierUpdateInput,
): Promise<SupplierDetails> {
  return toDetails(
    await prisma.supplier.update({ where: { id }, data, select: SUPPLIER_DETAILS }),
  );
}

/** Supplier deletion, valid only inside the transaction that holds the lock. */
export interface SupplierRemover {
  /** Locks the supplier until commit, so that nothing new can refer to it. */
  lock(id: string): Promise<boolean>;
  /** Counts every product that refers to it, soft-deleted ones included. */
  countProducts(id: string): Promise<number>;
  countStockMovements(id: string): Promise<number>;
  delete(id: string): Promise<void>;
}

function supplierRemover(tx: Prisma.TransactionClient): SupplierRemover {
  return {
    lock: async (id) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM suppliers WHERE id = ${id}::uuid FOR UPDATE`;
      return rows.length > 0;
    },
    countProducts: (id) => tx.product.count({ where: { supplierId: id } }),
    countStockMovements: (id) => tx.stockMovement.count({ where: { supplierId: id } }),
    delete: async (id) => {
      await tx.supplier.delete({ where: { id }, select: { id: true } });
    },
  };
}

export function withSupplierRemovalRepository<T>(
  work: (suppliers: SupplierRemover) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    (tx) => work(supplierRemover(tx)),
    // A count made after the lock wait then sees what committed during it.
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );
}
