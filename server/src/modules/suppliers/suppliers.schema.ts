import { EntityStatus } from '@prisma/client';
import { z } from 'zod';
import { listQueryShape, optionalText, requiredText } from '../../utils/schemas';

const name = requiredText(200);

// The limits are those of the columns. All of these may be null or blank, meaning none.
const details = {
  contactPerson: optionalText(150).optional(),
  email: optionalText(255)
    .refine((value) => value === null || z.email().safeParse(value).success, 'Invalid email')
    .optional(),
  phone: optionalText(50).optional(),
  address: optionalText().optional(),
  description: optionalText().optional(),
};

export const listSuppliersQuerySchema = z.strictObject({
  ...listQueryShape,
  status: z.enum(EntityStatus).optional(),
});

export const createSupplierSchema = z.strictObject({ name, ...details });

export const updateSupplierSchema = z
  .strictObject({
    name: name.optional(),
    ...details,
    status: z.enum(EntityStatus).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export type ListSuppliersQuery = z.infer<typeof listSuppliersQuerySchema>;
export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;
