ALTER TABLE kyc_verifications
  ADD COLUMN IF NOT EXISTS reviewer_note text;

CREATE TABLE kyc_verification_details (
  verification_id uuid PRIMARY KEY
    REFERENCES kyc_verifications(id) ON DELETE CASCADE,
  legal_name varchar(200) NOT NULL,
  identity_document_type varchar(80) NOT NULL,
  address_line varchar(500) NOT NULL,
  city varchar(120) NOT NULL,
  state_province varchar(120) NOT NULL,
  postal_code varchar(30),
  country_code varchar(3) NOT NULL,
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE kyc_verification_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  verification_id uuid NOT NULL
    REFERENCES kyc_verifications(id) ON DELETE CASCADE,
  document_type varchar(40) NOT NULL CHECK (
    document_type IN (
      'IDENTITY_DOCUMENT',
      'ADDRESS_PROOF',
      'BUSINESS_PROOF',
      'CAC_CERTIFICATE'
    )
  ),
  original_filename varchar(255) NOT NULL,
  storage_key varchar(500) NOT NULL UNIQUE,
  mime_type varchar(100) NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  verification_status varchar(20) NOT NULL DEFAULT 'PENDING'
    CHECK (verification_status IN ('PENDING', 'ACCEPTED', 'REJECTED')),
  reviewer_note text,
  reviewed_by uuid REFERENCES users(id),
  reviewed_at timestamptz,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX kyc_verification_documents_verification_idx
  ON kyc_verification_documents(verification_id, uploaded_at DESC);
