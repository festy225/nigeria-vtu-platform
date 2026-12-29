-- CHIMZO customer order actions and configurable delivery/return policy.

CREATE TABLE marketplace_order_policy_settings (
    id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
    complaint_window_hours integer NOT NULL DEFAULT 24
        CHECK (complaint_window_hours BETWEEN 1 AND 720),
    return_dispatch_working_days integer NOT NULL DEFAULT 7
        CHECK (return_dispatch_working_days BETWEEN 1 AND 60),
    updated_by_user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO marketplace_order_policy_settings (id)
VALUES (true);

ALTER TABLE marketplace_fulfillments
    ADD COLUMN customer_delivered_at timestamptz,
    ADD COLUMN customer_complaint_deadline_at timestamptz;

-- Preserve the earliest recorded provider delivery event for existing shipments.
WITH first_delivery AS (
    SELECT fulfillment_id, MIN(occurred_at) AS delivered_at
    FROM marketplace_fulfillment_tracking_events
    WHERE status = 'DELIVERED'
    GROUP BY fulfillment_id
)
UPDATE marketplace_fulfillments fulfillment
SET customer_delivered_at = delivery.delivered_at,
    customer_complaint_deadline_at = delivery.delivered_at + interval '24 hours'
FROM first_delivery delivery
WHERE fulfillment.id = delivery.fulfillment_id;

CREATE TABLE marketplace_customer_fulfillment_receipts (
    fulfillment_id uuid PRIMARY KEY,
    order_id uuid NOT NULL,
    customer_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    confirmed_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fk_customer_fulfillment_receipt_fulfillment
        FOREIGN KEY (fulfillment_id, order_id)
        REFERENCES marketplace_fulfillments(id, order_id)
        ON DELETE RESTRICT
);

CREATE TABLE marketplace_customer_fulfillment_cases (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fulfillment_id uuid NOT NULL,
    order_id uuid NOT NULL,
    customer_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    reason varchar(32) NOT NULL
        CHECK (reason IN (
            'NOT_AS_DESCRIBED',
            'DAMAGED',
            'MISSING_ITEMS',
            'WRONG_ITEM',
            'OTHER'
        )),
    description varchar(2000) NOT NULL
        CHECK (length(trim(description)) BETWEEN 1 AND 2000),
    return_requested boolean NOT NULL DEFAULT false,
    status varchar(32) NOT NULL DEFAULT 'SUBMITTED'
        CHECK (status IN (
            'SUBMITTED',
            'UNDER_REVIEW',
            'RETURN_AUTHORIZED',
            'RESOLVED',
            'REJECTED',
            'CLOSED'
        )),
    submitted_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    return_authorized_at timestamptz,
    return_dispatch_deadline_at timestamptz,
    CONSTRAINT fk_customer_fulfillment_case_fulfillment
        FOREIGN KEY (fulfillment_id, order_id)
        REFERENCES marketplace_fulfillments(id, order_id)
        ON DELETE RESTRICT,
    CONSTRAINT chk_customer_fulfillment_case_return_deadline
        CHECK (
            (return_authorized_at IS NULL AND return_dispatch_deadline_at IS NULL)
            OR
            (return_authorized_at IS NOT NULL AND return_dispatch_deadline_at IS NOT NULL)
        )
);

-- One active customer case per shipment; resolved/rejected/closed cases
-- remain in the history and do not prevent a later case.
CREATE UNIQUE INDEX uq_marketplace_customer_fulfillment_open_case
    ON marketplace_customer_fulfillment_cases (fulfillment_id)
    WHERE status IN ('SUBMITTED', 'UNDER_REVIEW', 'RETURN_AUTHORIZED');

CREATE INDEX idx_marketplace_customer_fulfillment_cases_customer
    ON marketplace_customer_fulfillment_cases (customer_id, submitted_at DESC);

CREATE TABLE marketplace_customer_fulfillment_case_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id uuid NOT NULL
        REFERENCES marketplace_customer_fulfillment_cases(id) ON DELETE RESTRICT,
    from_status varchar(32),
    to_status varchar(32) NOT NULL
        CHECK (to_status IN (
            'SUBMITTED',
            'UNDER_REVIEW',
            'RETURN_AUTHORIZED',
            'RESOLVED',
            'REJECTED',
            'CLOSED'
        )),
    changed_by_user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
    note varchar(1000),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_marketplace_customer_fulfillment_case_history
    ON marketplace_customer_fulfillment_case_history (case_id, created_at);
