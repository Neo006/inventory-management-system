import { AppError } from '../../utils/appError';
import { isPrismaError } from '../../utils/database';
import { toPage } from '../../utils/pagination';
import {
  createCategoryRepository,
  findCategoriesRepository,
  findCategoryByIdRepository,
  findTakenCategoryNameRepository,
  updateCategoryRepository,
  withCategoryRemovalRepository,
} from './categories.repository';
import type {
  CreateCategoryInput,
  ListCategoriesQuery,
  UpdateCategoryInput,
} from './categories.schema';
import type { CategoryDetails, CategoryList, CategoryNames } from './categories.types';

const categoryNotFound = () => new AppError(404, 'RESOURCE_NOT_FOUND', 'Category not found.');

/**
 * Names are the only unique fields a caller can set. The database does not say reliably
 * which of its expression indexes refused a write, so the taken name is looked up.
 */
async function duplicateName(
  names: CategoryNames,
  excludeId: string | null,
): Promise<AppError> {
  // The other category may be gone by now; the English name is then reported.
  const field = (await findTakenCategoryNameRepository(names, excludeId)) ?? 'name';
  return new AppError(409, 'DUPLICATE_RESOURCE', 'A category with this name already exists.', [
    { field, message: 'This name is already taken.' },
  ]);
}

/** The optional fields that were sent. An omitted one is left out, so it stays unchanged. */
function sentTranslations({
  nameHy,
  nameRu,
  description,
  descriptionHy,
  descriptionRu,
}: Omit<UpdateCategoryInput, 'name' | 'status'>) {
  return {
    ...(nameHy !== undefined && { nameHy }),
    ...(nameRu !== undefined && { nameRu }),
    ...(description !== undefined && { description }),
    ...(descriptionHy !== undefined && { descriptionHy }),
    ...(descriptionRu !== undefined && { descriptionRu }),
  };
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
  const { name, nameHy = null, nameRu = null } = input;
  try {
    return await createCategoryRepository({ name, ...sentTranslations(input) });
  } catch (error) {
    if (!isPrismaError(error, 'P2002')) throw error;
    throw await duplicateName({ name, nameHy, nameRu }, null);
  }
}

export async function updateCategoryService(
  id: string,
  input: UpdateCategoryInput,
): Promise<CategoryDetails> {
  const { name, status } = input;
  try {
    return await updateCategoryRepository(id, {
      ...(name !== undefined && { name }),
      ...sentTranslations(input),
      ...(status !== undefined && { status }),
    });
  } catch (error) {
    if (isPrismaError(error, 'P2025')) throw categoryNotFound();
    if (!isPrismaError(error, 'P2002')) throw error;
    // The names the category would have had, as the update changes only what it sends.
    const current = await getCategoryByIdService(id);
    const names = { ...current, ...sentTranslations(input), name: name ?? current.name };
    throw await duplicateName(names, id);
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
