ALTER TABLE logistics_quotations
  ADD CONSTRAINT logistics_quotations_order_customer_fkey
  FOREIGN KEY (order_id, customer_id)
  REFERENCES marketplace_orders (id, customer_id)
  ON DELETE RESTRICT;

ALTER TABLE logistics_quotations
  ADD CONSTRAINT logistics_quotations_consumed_order_required
  CHECK (status <> 'CONSUMED' OR order_id IS NOT NULL);
