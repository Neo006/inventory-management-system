import { AppError } from '../../utils/appError';
import { isPrismaError } from '../../utils/database';
import { toPage } from '../../utils/pagination';
import {
  createSupplierRepository,
  findSupplierByIdRepository,
  findSuppliersRepository,
  updateSupplierRepository,
  withSupplierRemovalRepository,
} from './suppliers.repository';
import type {
  CreateSupplierInput,
  ListSuppliersQuery,
  UpdateSupplierInput,
} from './suppliers.schema';
import type { SupplierDetails, SupplierList } from './suppliers.types';

const supplierNotFound = () => new AppError(404, 'RESOURCE_NOT_FOUND', 'Supplier not found.');

export async function getSuppliersService(query: ListSuppliersQuery): Promise<SupplierList> {
  const { page, limit, ...filter } = query;
  const { items, totalItems } = await findSuppliersRepository(filter, (page - 1) * limit, limit);
  return toPage(items, totalItems, page, limit);
}

export async function getSupplierByIdService(id: string): Promise<SupplierDetails> {
  const supplier = await findSupplierByIdRepository(id);
  if (!supplier) throw supplierNotFound();
  return supplier;
}

export function createSupplierService(input: CreateSupplierInput): Promise<SupplierDetails> {
  const { name, contactPerson, email, phone, address, description } = input;
  return createSupplierRepository({
    name,
    ...(contactPerson !== undefined && { contactPerson }),
    ...(email !== undefined && { email }),
    ...(phone !== undefined && { phone }),
    ...(address !== undefined && { address }),
    ...(description !== undefined && { description }),
  });
}

export async function updateSupplierService(
  id: string,
  input: UpdateSupplierInput,
): Promise<SupplierDetails> {
  const { name, contactPerson, email, phone, address, description, status } = input;
  try {
    return await updateSupplierRepository(id, {
      ...(name !== undefined && { name }),
      ...(contactPerson !== undefined && { contactPerson }),
      ...(email !== undefined && { email }),
      ...(phone !== undefined && { phone }),
      ...(address !== undefined && { address }),
      ...(description !== undefined && { description }),
      ...(status !== undefined && { status }),
    });
  } catch (error) {
    throw isPrismaError(error, 'P2025') ? supplierNotFound() : error;
  }
}

/**
 * Only a supplier that no product or stock movement refers to is deleted. They are counted
 * under lock rather than left to the foreign keys, whose error Prisma does not recognise
 * on PostgreSQL 18.
 */
export function deleteSupplierService(id: string): Promise<void> {
  return withSupplierRemovalRepository(async (suppliers) => {
    if (!(await suppliers.lock(id))) throw supplierNotFound();
    if (
      (await suppliers.countProducts(id)) > 0 ||
      (await suppliers.countStockMovements(id)) > 0
    ) {
      throw new AppError(
        409,
        'RESOURCE_IN_USE',
        'The supplier is referenced by products or stock movements and cannot be deleted.',
      );
    }
    await suppliers.delete(id);
  });
}
