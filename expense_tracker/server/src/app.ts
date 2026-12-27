import express from 'express';
import path from 'path';
import transactionsRouter from './routes/transactions';
import paymentsRouter from './routes/payments';
import balanceRouter from './routes/balance';
import configRouter from './routes/config';
import recurringRouter from './routes/recurring';
import importsRouter from './routes/imports';
import { requireAuth, sessionRouter } from './auth';
import { HttpError, errorHandler } from './errors';

const app = express();

// Railway terminates HTTPS in front of the app; this makes req.ip and req.secure accurate.
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

// Bank exports are bigger than the default limit. Only signed-in requests may send that much.
app.use('/api/imports', requireAuth, express.json({ limit: '2mb' }));
app.use(express.json());

// API routes. Everything below requireAuth needs a session.
app.use('/api/session', sessionRouter);
app.use('/api', requireAuth);
app.use('/api/transactions', transactionsRouter);
app.use('/api/payments', paymentsRouter);
app.use('/api/balance', balanceRouter);
app.use('/api/config', configRouter);
app.use('/api/recurring', recurringRouter);
app.use('/api/imports', importsRouter);
app.use('/api', () => {
  throw new HttpError(404, 'Not found');
});

// Serve static client files in production
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
app.use(express.static(clientDist));
app.get('*', (_req, res) => {
  res.sendFile(path.join(clientDist, 'index.html'));
});

app.use(errorHandler);

export default app;
