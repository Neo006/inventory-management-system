import { Request, Response } from 'express';
import type { IdParams } from '../../utils/schemas';
import type {
  CreateProductInput,
  ListProductsQuery,
  UpdateProductInput,
} from './products.schema';
import {
  createProductService,
  deleteProductService,
  getProductByIdService,
  getProductsService,
  updateProductService,
} from './products.service';

const productId = (res: Response): string => (res.locals['params'] as IdParams).id;

export async function getProductsController(_req: Request, res: Response): Promise<void> {
  const data = await getProductsService(res.locals['query'] as ListProductsQuery);
  res.json({ success: true, data });
}

export async function getProductByIdController(_req: Request, res: Response): Promise<void> {
  const data = await getProductByIdService(productId(res));
  res.json({ success: true, data });
}

export async function createProductController(req: Request, res: Response): Promise<void> {
  const data = await createProductService(req.body as CreateProductInput);
  res.status(201).json({ success: true, data });
}

export async function updateProductController(req: Request, res: Response): Promise<void> {
  const data = await updateProductService(productId(res), req.body as UpdateProductInput);
  res.json({ success: true, data });
}

export async function deleteProductController(_req: Request, res: Response): Promise<void> {
  const data = await deleteProductService(productId(res));
  res.json({ success: true, data });
}
