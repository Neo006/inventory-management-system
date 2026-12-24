import { Request, Response } from 'express';
import type { IdParams } from '../../utils/schemas';
import type {
  CreateCategoryInput,
  ListCategoriesQuery,
  UpdateCategoryInput,
} from './categories.schema';
import {
  createCategoryService,
  deleteCategoryService,
  getCategoriesService,
  getCategoryByIdService,
  updateCategoryService,
} from './categories.service';

const categoryId = (res: Response): string => (res.locals['params'] as IdParams).id;

export async function getCategoriesController(_req: Request, res: Response): Promise<void> {
  const data = await getCategoriesService(res.locals['query'] as ListCategoriesQuery);
  res.json({ success: true, data });
}

export async function getCategoryByIdController(_req: Request, res: Response): Promise<void> {
  const data = await getCategoryByIdService(categoryId(res));
  res.json({ success: true, data });
}

export async function createCategoryController(req: Request, res: Response): Promise<void> {
  const data = await createCategoryService(req.body as CreateCategoryInput);
  res.status(201).json({ success: true, data });
}

export async function updateCategoryController(req: Request, res: Response): Promise<void> {
  const data = await updateCategoryService(categoryId(res), req.body as UpdateCategoryInput);
  res.json({ success: true, data });
}

export async function deleteCategoryController(_req: Request, res: Response): Promise<void> {
  await deleteCategoryService(categoryId(res));
  res.json({ success: true, data: { message: 'Category deleted successfully.' } });
}
