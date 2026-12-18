CREATE TABLE logistics_quotations (
  id uuid PRIMARY KEY,
  customer_id uuid NOT NULL
    REFERENCES users(id) ON DELETE RESTRICT,
  order_id uuid
    REFERENCES marketplace_orders(id) ON DELETE RESTRICT,
  provider_id uuid NOT NULL
    REFERENCES api_providers(id) ON DELETE RESTRICT,
  provider_configuration_id uuid NOT NULL
    REFERENCES provider_configurations(id) ON DELETE RESTRICT,
  origin_snapshot jsonb NOT NULL
    CHECK (jsonb_typeof(origin_snapshot) = 'object'),
  destination_snapshot jsonb NOT NULL
    CHECK (jsonb_typeof(destination_snapshot) = 'object'),
  packages_snapshot jsonb NOT NULL
    CHECK (jsonb_typeof(packages_snapshot) = 'array'),
  requirements_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(requirements_snapshot) = 'object'),
  delivery_fee_minor bigint NOT NULL CHECK (delivery_fee_minor >= 0),
  currency currency_code NOT NULL CHECK (currency IN ('NGN', 'USD')),
  service_type varchar(100),
  provider_quotation_reference text NOT NULL,
  provider_expiry_provided boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  simulated boolean NOT NULL,
  status varchar(12) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'CONSUMED', 'EXPIRED', 'INVALID', 'CANCELLED')),
  consumed_at timestamptz,
  consumed_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  public_metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(public_metadata) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    expires_at > created_at
    AND expires_at <= created_at + interval '5 minutes'
  ),
  CHECK (
    (
      status = 'CONSUMED'
      AND consumed_at IS NOT NULL
      AND consumed_by IS NOT NULL
    )
    OR (
      status <> 'CONSUMED'
      AND consumed_at IS NULL
      AND consumed_by IS NULL
    )
  )
);

CREATE INDEX logistics_quotations_customer_status_expiry_idx
  ON logistics_quotations(customer_id, status, expires_at);

CREATE INDEX logistics_quotations_order_idx
  ON logistics_quotations(order_id)
  WHERE order_id IS NOT NULL;

CREATE INDEX logistics_quotations_provider_configuration_idx
  ON logistics_quotations(provider_configuration_id, created_at DESC);
