import { Router, Request, Response } from 'express';
import pool from '../db';
import { asyncHandler } from '../errors';
import { parsePayment, parsePaymentUpdate, validateId } from '../validation';

const router = Router();
router.param('id', validateId);

router.get('/', asyncHandler(async (_req: Request, res: Response) => {
  const result = await pool.query(
    'SELECT * FROM payments ORDER BY date DESC, created_at DESC'
  );
  res.json(result.rows);
}));

router.post('/', asyncHandler(async (req: Request, res: Response) => {
  const { amountCents, date, paidBy, paidTo } = parsePayment(req.body);

  const result = await pool.query(
    `INSERT INTO payments (amount_cents, paid_by, paid_to, date)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [amountCents, paidBy, paidTo, date]
  );
  res.status(201).json(result.rows[0]);
}));

router.put('/:id', asyncHandler(async (req: Request, res: Response) => {
  const { amountCents, date } = parsePaymentUpdate(req.body);

  const result = await pool.query(
    `UPDATE payments
     SET amount_cents = $1, date = $2
     WHERE id = $3
     RETURNING *`,
    [amountCents, date, req.params.id]
  );
  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  res.json(result.rows[0]);
}));

router.delete('/:id', asyncHandler(async (req: Request, res: Response) => {
  await pool.query('DELETE FROM payments WHERE id = $1', [req.params.id]);
  res.status(204).end();
}));

export default router;
