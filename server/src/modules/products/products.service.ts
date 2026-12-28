import type { EntityStatus } from '@prisma/client';
import { AppError } from '../../utils/appError';
import { isPrismaError } from '../../utils/database';
import { toPage } from '../../utils/pagination';
import {
  findProductByIdRepository,
  findProductsRepository,
  ProductWriter,
  softDeleteProductRepository,
  withProductTransactionRepository,
} from './products.repository';
import type {
  CreateProductInput,
  ListProductsQuery,
  UpdateProductInput,
} from './products.schema';
import type { DeletedProduct, ProductDetails, ProductList } from './products.types';

const productNotFound = () => new AppError(404, 'RESOURCE_NOT_FOUND', 'Product not found.');

/** The SKU is the only unique field a caller can set; names may repeat. */
function toWriteError(error: unknown): unknown {
  return isPrismaError(error, 'P2002')
    ? new AppError(409, 'DUPLICATE_RESOURCE', 'A product with this SKU already exists.', [
        { field: 'sku', message: 'This SKU is already taken.' },
      ])
    : error;
}

function assertAssignable(label: 'Category' | 'Supplier', status: EntityStatus | null): void {
  if (status === null) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', `${label} not found.`);
  }
  if (status !== 'ACTIVE') {
    throw new AppError(409, 'INVALID_OPERATION', `${label} is inactive and cannot be assigned.`);
  }
}

/** Checks the references being assigned. Always category first, then supplier. */
async function assertReferences(
  products: ProductWriter,
  categoryId: string | undefined,
  supplierId: string | null | undefined,
): Promise<void> {
  if (categoryId !== undefined) {
    assertAssignable('Category', await products.lockCategoryStatus(categoryId));
  }
  if (supplierId !== undefined && supplierId !== null) {
    assertAssignable('Supplier', await products.lockSupplierStatus(supplierId));
  }
}

/** The optional fields that were sent. An omitted one is left out, so it stays unchanged. */
function sentTranslations({
  nameHy,
  nameRu,
  description,
  descriptionHy,
  descriptionRu,
}: Pick<
  UpdateProductInput,
  'nameHy' | 'nameRu' | 'description' | 'descriptionHy' | 'descriptionRu'
>) {
  return {
    ...(nameHy !== undefined && { nameHy }),
    ...(nameRu !== undefined && { nameRu }),
    ...(description !== undefined && { description }),
    ...(descriptionHy !== undefined && { descriptionHy }),
    ...(descriptionRu !== undefined && { descriptionRu }),
  };
}

export async function getProductsService(query: ListProductsQuery): Promise<ProductList> {
  const { page, limit, sortBy, sortOrder, lang, ...filter } = query;
  const { items, totalItems } = await findProductsRepository(
    filter,
    { sortBy, sortOrder, lang },
    (page - 1) * limit,
    limit,
  );
  return toPage(items, totalItems, page, limit);
}

export async function getProductByIdService(id: string): Promise<ProductDetails> {
  const product = await findProductByIdRepository(id);
  if (!product) throw productNotFound();
  return product;
}

export async function createProductService(input: CreateProductInput): Promise<ProductDetails> {
  const { name, sku, categoryId, supplierId, costPrice, sellingPrice, minimumStock } = input;
  try {
    return await withProductTransactionRepository(async (products) => {
      await assertReferences(products, categoryId, supplierId);
      return products.create({
        name,
        sku,
        categoryId,
        costPrice,
        sellingPrice,
        ...sentTranslations(input),
        ...(supplierId !== undefined && { supplierId }),
        ...(minimumStock !== undefined && { minimumStock }),
      });
    });
  } catch (error) {
    throw toWriteError(error);
  }
}

export async function updateProductService(
  id: string,
  input: UpdateProductInput,
): Promise<ProductDetails> {
  const {
    name,
    sku,
    categoryId,
    supplierId,
    costPrice,
    sellingPrice,
    minimumStock,
    status,
  } = input;
  try {
    return await withProductTransactionRepository(async (products) => {
      const current = await products.lockProduct(id);
      if (!current || current.status === 'DELETED') throw productNotFound();

      // Only a change of reference is an assignment: a product keeps a category or
      // supplier that was deactivated after it was assigned.
      await assertReferences(
        products,
        categoryId === current.categoryId ? undefined : categoryId,
        supplierId === current.supplierId ? undefined : supplierId,
      );

      return products.update(id, {
        ...(name !== undefined && { name }),
        ...(sku !== undefined && { sku }),
        ...sentTranslations(input),
        ...(categoryId !== undefined && { categoryId }),
        ...(supplierId !== undefined && { supplierId }),
        ...(costPrice !== undefined && { costPrice }),
        ...(sellingPrice !== undefined && { sellingPrice }),
        ...(minimumStock !== undefined && { minimumStock }),
        ...(status !== undefined && { status }),
      });
    });
  } catch (error) {
    throw toWriteError(error);
  }
}

export async function deleteProductService(id: string): Promise<DeletedProduct> {
  try {
    return await softDeleteProductRepository(id);
  } catch (error) {
    throw isPrismaError(error, 'P2025') ? productNotFound() : error;
  }
}
