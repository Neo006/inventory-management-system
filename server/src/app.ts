import express, { Application, Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { accessLog } from './middleware/accessLog';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { requireJson } from './middleware/requireJson';

export function createApp(): Application {
  const app = express();

  // First, so that CORS preflights are logged too.
  app.use(accessLog);
  app.use(helmet());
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

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}