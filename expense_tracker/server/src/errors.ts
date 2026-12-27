import { Request, Response, NextFunction, RequestHandler, ErrorRequestHandler } from 'express';

/** An error whose message is safe to show to the user. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Express 4 ignores rejected promises, which would otherwise crash the process. */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  // Errors raised by Express itself, such as malformed JSON
  const status = err?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    const messages: Record<number, string> = { 404: 'Not found', 413: 'That file is too large' };
    res.status(status).json({ error: messages[status] ?? 'Invalid request' });
    return;
  }
  console.error(`${req.method} ${req.path} failed:`, err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
};
