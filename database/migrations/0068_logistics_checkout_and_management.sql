ALTER TABLE api_providers
  ADD COLUMN metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(metadata) = 'object');

ALTER TABLE marketplace_orders
  ADD COLUMN delivery_fee_minor bigint NOT NULL DEFAULT 0
    CHECK (delivery_fee_minor >= 0),
  ADD CONSTRAINT marketplace_orders_total_breakdown_check
    CHECK (total_minor = subtotal_minor + delivery_fee_minor);

ALTER TABLE marketplace_seller_locations
  ADD CONSTRAINT marketplace_seller_locations_id_seller_uq
    UNIQUE (id, seller_id);

ALTER TABLE logistics_quotations
  ADD COLUMN seller_id uuid,
  ADD COLUMN seller_location_id uuid,
  ADD CONSTRAINT logistics_quotations_seller_fk
    FOREIGN KEY (seller_id)
    REFERENCES marketplace_sellers(id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT logistics_quotations_seller_location_fk
    FOREIGN KEY (seller_location_id, seller_id)
    REFERENCES marketplace_seller_locations(id, seller_id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT logistics_quotations_seller_location_pair_check
    CHECK (
      (seller_id IS NULL AND seller_location_id IS NULL)
      OR (seller_id IS NOT NULL AND seller_location_id IS NOT NULL)
    ),
  ADD CONSTRAINT logistics_quotations_checkout_reference_uq
    UNIQUE (
      id,
      order_id,
      seller_id,
      seller_location_id,
      provider_configuration_id,
      delivery_fee_minor,
      currency
    );

CREATE INDEX logistics_quotations_seller_status_expiry_idx
  ON logistics_quotations(seller_id, status, expires_at)
  WHERE seller_id IS NOT NULL;

CREATE TABLE marketplace_order_delivery_selections (
  order_id uuid NOT NULL,
  seller_id uuid NOT NULL
    REFERENCES marketplace_sellers(id) ON DELETE RESTRICT,
  quotation_id uuid NOT NULL UNIQUE,
  seller_location_id uuid NOT NULL,
  provider_configuration_id uuid NOT NULL
    REFERENCES provider_configurations(id) ON DELETE RESTRICT,
  delivery_fee_minor bigint NOT NULL CHECK (delivery_fee_minor >= 0),
  currency currency_code NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),

  PRIMARY KEY (order_id, seller_id),
  UNIQUE (
    order_id,
    seller_id,
    quotation_id,
    provider_configuration_id,
    delivery_fee_minor,
    currency
  ),
  FOREIGN KEY (order_id, currency)
    REFERENCES marketplace_orders(id, currency)
    ON DELETE RESTRICT,
  FOREIGN KEY (seller_location_id, seller_id)
    REFERENCES marketplace_seller_locations(id, seller_id)
    ON DELETE RESTRICT,
  FOREIGN KEY (
    quotation_id,
    order_id,
    seller_id,
    seller_location_id,
    provider_configuration_id,
    delivery_fee_minor,
    currency
  )
    REFERENCES logistics_quotations (
      id,
      order_id,
      seller_id,
      seller_location_id,
      provider_configuration_id,
      delivery_fee_minor,
      currency
    )
    ON DELETE RESTRICT
);

CREATE INDEX marketplace_order_delivery_selections_provider_idx
  ON marketplace_order_delivery_selections(provider_configuration_id, created_at DESC);

ALTER TABLE marketplace_fulfillments
  ADD COLUMN logistics_quotation_id uuid,
  ADD COLUMN delivery_fee_minor bigint NOT NULL DEFAULT 0
    CHECK (delivery_fee_minor >= 0),
  ADD COLUMN delivery_currency currency_code,
  ADD CONSTRAINT marketplace_fulfillments_delivery_quote_check
    CHECK (
      (logistics_quotation_id IS NULL
       AND delivery_fee_minor = 0
       AND delivery_currency IS NULL)
      OR
      (logistics_quotation_id IS NOT NULL
       AND provider_configuration_id IS NOT NULL
       AND delivery_currency IS NOT NULL)
    ),
  ADD CONSTRAINT marketplace_fulfillments_delivery_selection_fk
    FOREIGN KEY (
      order_id,
      seller_id,
      logistics_quotation_id,
      provider_configuration_id,
      delivery_fee_minor,
      delivery_currency
    )
    REFERENCES marketplace_order_delivery_selections (
      order_id,
      seller_id,
      quotation_id,
      provider_configuration_id,
      delivery_fee_minor,
      currency
    )
    ON DELETE RESTRICT;

CREATE TABLE logistics_provider_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL
    REFERENCES api_providers(id) ON DELETE RESTRICT,
  provider_configuration_id uuid
    REFERENCES provider_configurations(id) ON DELETE RESTRICT,
  event_type varchar(40) NOT NULL
    CHECK (event_type IN ('QUOTATION', 'SERVICEABILITY', 'BOOKING', 'TRACKING', 'CONNECTION_TEST')),
  outcome varchar(20) NOT NULL
    CHECK (outcome IN ('SUCCEEDED', 'UNAVAILABLE', 'FAILED', 'UNSUPPORTED')),
  error_code varchar(64)
    CHECK (error_code IS NULL OR error_code ~ '^[A-Z][A-Z0-9_]{0,63}$'),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX logistics_provider_events_provider_time_idx
  ON logistics_provider_events(provider_id, occurred_at DESC);

CREATE INDEX logistics_provider_events_outcome_time_idx
  ON logistics_provider_events(outcome, occurred_at DESC);
