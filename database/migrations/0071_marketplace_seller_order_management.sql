CREATE TABLE marketplace_seller_order_statuses (
    order_id uuid NOT NULL
        REFERENCES marketplace_orders(id) ON DELETE RESTRICT,
    seller_id uuid NOT NULL REFERENCES marketplace_sellers(id) ON DELETE RESTRICT,
    status varchar(32) NOT NULL DEFAULT 'PENDING_ACCEPTANCE'
        CHECK (status IN (
            'PENDING_ACCEPTANCE',
            'ACCEPTED',
            'PROCESSING',
            'READY_FOR_FULFILLMENT'
        )),
    updated_by uuid REFERENCES users(id) ON DELETE RESTRICT,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (order_id, seller_id)
);

CREATE TABLE marketplace_seller_order_status_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL,
    seller_id uuid NOT NULL REFERENCES marketplace_sellers(id) ON DELETE RESTRICT,
    from_status varchar(32) NOT NULL,
    to_status varchar(32) NOT NULL
        CHECK (to_status IN (
            'ACCEPTED',
            'PROCESSING',
            'READY_FOR_FULFILLMENT'
        )),
    changed_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    note varchar(500),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fk_marketplace_seller_order_status_history_status
        FOREIGN KEY (order_id, seller_id)
        REFERENCES marketplace_seller_order_statuses(order_id, seller_id)
        ON DELETE RESTRICT
);

CREATE INDEX idx_marketplace_seller_order_status_history_order
    ON marketplace_seller_order_status_history(order_id, seller_id, created_at);