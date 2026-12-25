import express, { Application, Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { accessLog } from './middleware/accessLog';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { requireJson } from './middleware/requireJson';
import { createAuthRouter } from './modules/auth/auth.routes';
import { createCategoriesRouter } from './modules/categories/categories.routes';
import { createDashboardRouter } from './modules/dashboard/dashboard.routes';
import { createProductsRouter } from './modules/products/products.routes';
import { createStockHistoryRouter } from './modules/stock-history/stock-history.routes';
import { createStockRouter } from './modules/stock/stock.routes';
import { createSuppliersRouter } from './modules/suppliers/suppliers.routes';
import { createUsersRouter } from './modules/users/users.routes';

export function createApp(): Application {
  const app = express();

  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  // First, so that CORS preflights are logged too.
  app.use(accessLog);
  app.use(helmet());
  // These responses carry tokens, personal data or live stock levels. Set early, so that errors raised
  // while reading the request have it too.
  const uncached = ['/api/v1/auth', '/api/v1/users', '/api/v1/suppliers', '/api/v1/stock', '/api/v1/dashboard'];
  app.use(uncached, (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(cors({
    origin: env.CLIENT_URL,
    credentials: true,
  }));
  app.use(compression());
  app.use(cookieParser());
  app.use(requireJson);
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ success: true, data: { status: 'ok' } });
  });

  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1/users', createUsersRouter());
  app.use('/api/v1/categories', createCategoriesRouter());
  app.use('/api/v1/products', createProductsRouter());
  app.use('/api/v1/suppliers', createSuppliersRouter());
  // Before the stock router, so that a history read is authenticated only once.
  app.use('/api/v1/stock/history', createStockHistoryRouter());
  app.use('/api/v1/stock', createStockRouter());
  app.use('/api/v1/dashboard', createDashboardRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}