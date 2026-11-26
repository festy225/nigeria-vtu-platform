ALTER TABLE marketplace_products
  ADD COLUMN review_note text,
  ADD COLUMN reviewed_by uuid REFERENCES users(id),
  ADD COLUMN reviewed_at timestamptz;

CREATE INDEX marketplace_products_verification_queue_idx
  ON marketplace_products(status, created_at DESC)
  WHERE status IN ('SUBMITTED', 'UNDER_REVIEW', 'REJECTED');

UPDATE marketplace_products
SET status = 'SUBMITTED',
    enabled = false,
    updated_at = now()
WHERE status IN ('APPROVED', 'LIVE');
