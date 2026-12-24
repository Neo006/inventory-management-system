import { Request, Response } from 'express';
import type { IdParams } from '../../utils/schemas';
import type {
  CreateSupplierInput,
  ListSuppliersQuery,
  UpdateSupplierInput,
} from './suppliers.schema';
import {
  createSupplierService,
  deleteSupplierService,
  getSuppliersService,
  getSupplierByIdService,
  updateSupplierService,
} from './suppliers.service';

const supplierId = (res: Response): string => (res.locals['params'] as IdParams).id;

export async function getSuppliersController(_req: Request, res: Response): Promise<void> {
  const data = await getSuppliersService(res.locals['query'] as ListSuppliersQuery);
  res.json({ success: true, data });
}

export async function getSupplierByIdController(_req: Request, res: Response): Promise<void> {
  const data = await getSupplierByIdService(supplierId(res));
  res.json({ success: true, data });
}

export async function createSupplierController(req: Request, res: Response): Promise<void> {
  const data = await createSupplierService(req.body as CreateSupplierInput);
  res.status(201).json({ success: true, data });
}

export async function updateSupplierController(req: Request, res: Response): Promise<void> {
  const data = await updateSupplierService(supplierId(res), req.body as UpdateSupplierInput);
  res.json({ success: true, data });
}

export async function deleteSupplierController(_req: Request, res: Response): Promise<void> {
  await deleteSupplierService(supplierId(res));
  res.json({ success: true, data: { message: 'Supplier deleted successfully.' } });
}
