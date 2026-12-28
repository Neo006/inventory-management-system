import type { StockMovementType } from '@prisma/client';
import type { Page } from '../../utils/pagination';
import type { TranslatedNames } from '../products/products.types';

export interface DashboardOverview {
  totalProducts: number;
  totalCategories: number;
  totalSuppliers: number;
  totalStockQuantity: number;
  lowStockProducts: number;
  outOfStockProducts: number;
  /** A decimal string with two decimals. */
  totalInventoryCostValue: string;
}

export interface StockLevelProduct extends TranslatedNames {
  id: string;
  sku: string;
  quantity: number;
  minimumStock: number;
}

export type StockLevelProductList = Page<StockLevelProduct>;

export interface RecentMovement {
  id: string;
  product: TranslatedNames & { id: string; sku: string };
  type: StockMovementType;
  quantity: number;
  reason: string;
  createdAt: Date;
  user: { id: string; firstName: string; lastName: string };
}

export interface StockTotals {
  stockIn: number;
  stockOut: number;
}

export interface StockStatistics extends StockTotals {
  period: { from: string; to: string };
}
