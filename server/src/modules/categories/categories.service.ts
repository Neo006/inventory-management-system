import { AppError } from '../../utils/appError';
import { isPrismaError } from '../../utils/database';
import { toPage } from '../../utils/pagination';
import {
  createCategoryRepository,
  findCategoriesRepository,
  findCategoryByIdRepository,
  updateCategoryRepository,
  withCategoryRemovalRepository,
} from './categories.repository';
import type {
  CreateCategoryInput,
  ListCategoriesQuery,
  UpdateCategoryInput,
} from './categories.schema';
import type { CategoryDetails, CategoryList } from './categories.types';

const categoryNotFound = () => new AppError(404, 'RESOURCE_NOT_FOUND', 'Category not found.');

/** The name is the only unique field a caller can set. */
function toWriteError(error: unknown): unknown {
  if (isPrismaError(error, 'P2002')) {
    return new AppError(409, 'DUPLICATE_RESOURCE', 'A category with this name already exists.');
  }
  return isPrismaError(error, 'P2025') ? categoryNotFound() : error;
}

export async function getCategoriesService(query: ListCategoriesQuery): Promise<CategoryList> {
  const { page, limit, ...filter } = query;
  const { items, totalItems } = await findCategoriesRepository(filter, (page - 1) * limit, limit);
  return toPage(items, totalItems, page, limit);
}

export async function getCategoryByIdService(id: string): Promise<CategoryDetails> {
  const category = await findCategoryByIdRepository(id);
  if (!category) throw categoryNotFound();
  return category;
}

export async function createCategoryService(input: CreateCategoryInput): Promise<CategoryDetails> {
  const { name, description } = input;
  try {
    return await createCategoryRepository({
      name,
      ...(description !== undefined && { description }),
    });
  } catch (error) {
    throw toWriteError(error);
  }
}

export async function updateCategoryService(
  id: string,
  input: UpdateCategoryInput,
): Promise<CategoryDetails> {
  const { name, description, status } = input;
  try {
    return await updateCategoryRepository(id, {
      ...(name !== undefined && { name }),
      ...(description !== undefined && { description }),
      ...(status !== undefined && { status }),
    });
  } catch (error) {
    throw toWriteError(error);
  }
}

/**
 * Only a category that no product refers to is deleted. The products are counted under
 * lock rather than left to the foreign key, whose error Prisma does not recognise on
 * PostgreSQL 18.
 */
export function deleteCategoryService(id: string): Promise<void> {
  return withCategoryRemovalRepository(async (categories) => {
    if (!(await categories.lock(id))) throw categoryNotFound();
    if ((await categories.countProducts(id)) > 0) {
      throw new AppError(
        409,
        'RESOURCE_IN_USE',
        'The category is referenced by products and cannot be deleted.',
      );
    }
    await categories.delete(id);
  });
}
