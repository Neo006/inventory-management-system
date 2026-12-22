import { Request } from 'express';
import morgan from 'morgan';

// Path only: query strings and referrers can carry sensitive values. originalUrl keeps
// the router mount prefix, which req.path loses.
morgan.token('path', (req) => (req as Request).originalUrl.split('?')[0]);

export const accessLog = morgan(
  ':remote-addr [:date[iso]] ":method :path" :status :response-time ms',
);
