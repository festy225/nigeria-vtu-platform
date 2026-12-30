import type { CurrencyCode } from '@nigeria-vtu-platform/shared';

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3001/api/v1').replace(/\/$/, '').endsWith('/api/v1')
  ? (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3001/api/v1').replace(/\/$/, '')
  : `${(process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3001').replace(/\/$/, '')}/api/v1`;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly errors?: string[]
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface AuthUser {
  id: string;
  email?: string | null;
  phone?: string | null;
  roles: string[];
}

export interface VerificationResponse {
  purpose: 'EMAIL_VERIFICATION' | 'PHONE_VERIFICATION';
  token?: string;
}

export interface AuthSessionResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
  verification?: VerificationResponse[];
}

export type AuthStorage = {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
};

export interface WalletApiRecord {
  id: string;
  currency: 'NGN' | 'USD';
  status: string;
  available_minor: number | string;
  held_minor: number | string;
}

export interface WalletStatementRecord {
  reference: string;
  operation: string;
  currency: 'NGN' | 'USD';
  entry_type: 'DEBIT' | 'CREDIT';
  amount_minor: number | string;
  description: string | null;
  created_at: string;
}

export type SellerType =
  | 'RETAILER'
  | 'WHOLESALER'
  | 'DISTRIBUTOR';

export type SellerApplicationType = 'RETAILER';
export type SellerBusinessRegistrationStatus = 'REGISTERED' | 'UNREGISTERED' | 'IN_PROGRESS';
export type SellerApplicationDocumentType =
  | 'IDENTITY_DOCUMENT'
  | 'CAC_CERTIFICATE'
  | 'BUSINESS_PROOF'
  | 'ADDRESS_PROOF';

export interface SellerApplicationPayload {
  sellerType?: SellerApplicationType;
  businessName?: string;
  storeName?: string;
  storeSlug?: string;
  businessDescription?: string;
  businessRegistrationStatus?: SellerBusinessRegistrationStatus;
  cacRegistrationNumber?: string;
  businessEmail?: string;
  businessPhone?: string;
  businessAddress?: string;
  productsServicesDescription?: string;
  productCategories?: string[];
}

export interface SellerApplicationDocument {
  id: string;
  seller_id: string;
  document_type: SellerApplicationDocumentType;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  verification_status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  reviewer_note: string | null;
  reviewed_at: string | null;
  uploaded_at: string;
}

export interface SellerApplication {
  id: string;
  user_id: string;
  seller_type: SellerType;
  business_name: string;
  store_name: string;
  store_slug: string;
  onboarding_status:
    | 'DRAFT'
    | 'SUBMITTED'
    | 'UNDER_REVIEW'
    | 'MORE_INFORMATION_REQUIRED'
    | 'APPROVED'
    | 'SUSPENDED'
    | 'REJECTED';
  kyc_status:
    | 'PENDING'
    | 'IN_REVIEW'
    | 'VERIFIED'
    | 'REJECTED';
  risk_status:
    | 'NORMAL'
    | 'WATCH'
    | 'HIGH'
    | 'RESTRICTED';
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  business_description?: string | null;
  business_registration_status?: SellerBusinessRegistrationStatus | null;
  cac_registration_number?: string | null;
  business_email?: string | null;
  business_phone?: string | null;
  business_address?: string | null;
  products_services_description?: string | null;
  product_categories?: string[];
  documents?: SellerApplicationDocument[];
}
export type SellerApplicationReviewDecision =
  | 'START_REVIEW'
  | 'APPROVE'
  | 'REJECT'
  | 'MORE_INFORMATION_REQUIRED';

export interface SellerApplicationReviewResult {
  id: string;
  user_id: string;
  onboarding_status: SellerApplication['onboarding_status'];
  reviewed_by: string;
  reviewed_at: string;
}

export interface SellerMembershipProgram {
  id: string;
  programCode?: string;
  program_code?: string;
  displayName?: string;
  display_name?: string;
  description?: string | null;
  monthlyPriceMinor?: number | string;
  monthly_price_minor?: number | string;
  annualPriceMinor?: number | string;
  annual_price_minor?: number | string;
  currency: string;
  termsVersion?: string;
  terms_version?: string;
  termsAndConditions?: string | null;
  terms_and_conditions?: string | null;
}

export interface TestSimulatorStatus {
  enabled: boolean;
  production: boolean;
}

export interface AdminPendingSellerMembershipPayment {
  id: string;
  reference: string;
  user_id: string;
  amount_minor: number | string;
  currency: string;
  state: string;
  provider_status: string | null;
  created_at: string;
  program_code: string;
}

export interface AdminKycVerification {
  id: string;
  seller_id: string;
  status: string;
  submitted_at: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
  business_name: string;
  onboarding_status: string;
  kyc_status: string;
}

export type SellerKycStatus =
  | 'PENDING'
  | 'IN_REVIEW'
  | 'VERIFIED'
  | 'REJECTED'
  | 'MORE_INFORMATION_REQUIRED';

export interface SellerKycVerification {
  id: string;
  status: SellerKycStatus;
  submittedAt: string | null;
  verifiedAt: string | null;
  reviewerNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SellerKycDetailsPayload {
  legalName: string;
  identityDocumentType: string;
  addressLine: string;
  city: string;
  stateProvince: string;
  postalCode?: string;
  countryCode: string;
}

export interface SellerKycDetails {
  legal_name: string;
  identity_document_type: string;
  address_line: string;
  city: string;
  state_province: string;
  postal_code: string | null;
  country_code: string;
  submitted_at: string | null;
}

export type SellerKycDocumentType = SellerApplicationDocumentType;

export interface SellerKycDocument {
  id: string;
  document_type: SellerKycDocumentType;
  original_filename: string;
  mime_type: string;
  size_bytes: number | string;
  verification_status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  reviewer_note: string | null;
  reviewed_at: string | null;
  uploaded_at: string;
}

export interface AdminKycApplication {
  id: string;
  seller_id: string;
  status: SellerKycStatus;
  submitted_at: string | null;
  verified_at: string | null;
  reviewer_note: string | null;
  created_at: string;
  updated_at: string;
  business_name: string;
  business_registration_status: SellerBusinessRegistrationStatus | null;
  legal_name: string | null;
  identity_document_type: string | null;
  address_line: string | null;
  city: string | null;
  state_province: string | null;
  postal_code: string | null;
  country_code: string | null;
  details_submitted_at: string | null;
}

export interface AdminKycAuditEvent {
  id: string;
  actor_id: string | null;
  action: string;
  previous_status: string | null;
  next_status: string | null;
  created_at: string;
}

export interface SellerMembershipPaymentIntent {
  payment: {
    id: string;
    reference: string;
    state: string;
    purpose?: string;
    amountMinor: number;
    currency: string;
    membershipProgramId?: string;
    billingPeriod?: string;
  };
  provider?: { name?: string; reference?: string; status?: string };
  checkout?: { url?: string };
}

export interface SellerMembershipPaymentStatus {
  payment: {
    id: string;
    reference: string;
    state: string;
    purpose?: string;
    amountMinor: number;
    currency: string;
    membershipProgramId?: string | null;
    billingPeriod?: string | null;
    createdAt?: string;
  };
  provider?: { name?: string; reference?: string; status?: string };
}
export interface SellerFulfillment {
  id: string;
  order_id: string;
  seller_id: string;
  status: string;
  provider_configuration_id?: string | null;
  logistics_quotation_id?: string | null;
  delivery_fee_minor?: number | string;
  delivery_currency?: CurrencyCode | null;
  provider_name?: string | null;
  tracking_reference?: string | null;
  origin_snapshot?: Record<string, unknown> | null;
  destination_snapshot?: Record<string, unknown> | null;
  selected_office_id?: string | null;
  selected_office_snapshot?: Record<string, unknown> | null;
  created_at?: string;
  updated_at?: string;
}

export interface MarketplaceCustomerAddress {
  id: string;
  label?: string | null;
  recipientName: string;
  recipientPhone: string;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  stateProvince?: string | null;
  postalCode?: string | null;
  countryCode: string;
  isDefault?: boolean;
}

export interface MarketplaceSellerLocation {
  id: string;
  location_name: string;
  address_line1: string;
  city: string;
  country_code: string;
  enabled?: boolean;
  is_default?: boolean;
}

export interface LogisticsOffice {
  providerOfficeId: string;
  name: string;
  address: string;
  distanceKm?: number;
  phone?: string;
  pickupAvailable: boolean;
  deliveryAvailable: boolean;
}

export interface LogisticsTrackingEvent {
  providerEventId?: string;
  status: string;
  providerStatus?: string;
  description?: string;
  location?: string;
  occurredAt: string;
}

export interface ProductAttributeSelectionSnapshot {
  attributeId: string;
  attributeCode: string;
  attributeName: string;
  values: Array<{
    valueId: string;
    valueCode: string;
    value: string;
  }>;
}

export interface SellerOrderItem {
  id: string;
  productId: string;
  variantId: string | null;
  productName: string;
  productDescription: string;
  sellerName: string;
  sku: string | null;
  variantDescription: unknown;
  productAttributeSelections: ProductAttributeSelectionSnapshot[];
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  currency: CurrencyCode;
}

export interface SellerOrder {
  id: string;
  orderNumber: string;
  status: string;
  sellerStatus: string;
  currency: CurrencyCode;
  subtotalMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  itemCount: number;
  sellerTotalMinor: number;
  sellerDeliveryFeeMinor: number;
  createdAt: string;
  updatedAt: string;
}

export interface SellerOrderDetail extends SellerOrder {
  items: SellerOrderItem[];
}

export interface MarketplaceCatalogVariant {
  id: string;
  sku: string;
  priceMinor: number;
  currency: CurrencyCode;
  availableQuantity: number;
  imageUrl: string | null;
  attributeValues: Array<{
    attributeId: string;
    attributeCode: string;
    attributeName: string;
    valueId: string;
    valueCode: string;
    value: string;
  }>;
}

export interface MarketplaceProduct {
  id: string;
  categoryId: string;
  categoryName: string;
  sellerName: string;
  name: string;
  description: string;
  imageUrl: string | null;
  hasVariants: boolean;
  priceMinor: number | null;
  currency: CurrencyCode | null;
}

export interface SellerProduct {
  id: string;
  seller_id: string;
  category_id: string;
  category_name?: string;
  name: string;
  description: string;
  image_url: string | null;
  price_minor: string | number | null;
  currency: CurrencyCode | null;
  status: string;
  review_note?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  enabled: boolean;
  on_hand_quantity?: number | string | null;
  reserved_quantity?: number | string | null;
  variant_count?: number;
  variant_price_ranges?: Array<{
    currency: CurrencyCode;
    minPriceMinor: number | string;
    maxPriceMinor: number | string;
  }> | null;
  created_at: string;
  updated_at: string;
}

export interface AdminMarketplaceProduct extends SellerProduct {
  category_name: string;
  parent_category_name: string | null;
  submitted_at: string | null;
  seller_business_name: string;
  seller_store_name: string;
  seller_store_slug: string;
  seller_onboarding_status: string;
  seller_kyc_status: string;
  seller_risk_status: string;
  attributes: Array<{ name: string; values: string[] }>;
  variants: Array<{
    sku: string;
    priceMinor: string;
    currency: CurrencyCode;
    enabled: boolean;
    onHandQuantity: number;
    attributeValues: Array<{ attributeName: string; value: string }>;
  }>;
}

export interface AdminMarketplaceProductsPage {
  items: AdminMarketplaceProduct[];
  total: number;
  page: number;
  limit: number;
}

export interface MarketplaceProductCategory {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  description?: string | null;
  enabled?: boolean;
  sort_order?: number;
}

export interface CreateSellerProductPayload {
  categoryId: string;
  name: string;
  description: string;
  priceMinor: number;
  currency: CurrencyCode;
  imageUrl?: string | null;
}

export type UpdateSellerProductPayload = Partial<CreateSellerProductPayload>;

export interface MarketplaceProductAttribute {
  id: string;
  category_id: string;
  code: string;
  name: string;
  description: string | null;
  attribute_type: 'SELECT' | 'MULTI_SELECT' | 'TEXT' | 'NUMBER' | 'BOOLEAN';
  required: boolean;
  required_locked: boolean;
  variant_defining: boolean;
  enabled: boolean;
  sort_order: number;
}

export interface MarketplaceProductAttributeValue {
  id: string;
  attribute_id: string;
  code: string;
  value: string;
  enabled: boolean;
  sort_order: number;
}

export interface SellerProductAttributeAssignment {
  attributeId: string;
  code: string;
  name: string;
  attributeType: string;
  required: boolean;
  requiredLocked: boolean;
  variantDefining: boolean;
  customerSelectable: boolean;
  customerSelectionRequired: boolean;
  textValue?: string | null;
  values: Array<{
    id: string;
    code: string;
    value: string;
  }>;
}

export interface SellerProductVariantAttributeValue {
  attributeId: string;
  attributeCode: string;
  attributeName: string;
  valueId: string;
  valueCode: string;
  value: string;
}

export interface SellerProductVariant {
  id: string;
  productId: string;
  sku: string;
  priceMinor: number;
  currency: CurrencyCode;
  enabled: boolean;
  imageMediaId: string | null;
  createdAt: string;
  updatedAt: string;
  attributeValues: SellerProductVariantAttributeValue[];
}

export interface SellerProductInventory {
  id: string | null;
  productId: string;
  variantId: string | null;
  onHandQuantity: number;
  reservedQuantity: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface SellerProductMedia {
  id: string;
  productId: string;
  mediaType: 'IMAGE' | 'VIDEO';
  mimeType: string;
  fileSize: number | string;
  displayOrder: number;
  altText: string | null;
  createdAt: string;
  url: string;
}
export interface MarketplaceProductDetail extends MarketplaceProduct {
  variants: MarketplaceCatalogVariant[];
  attributes: SellerProductAttributeAssignment[];
}

export interface MarketplaceCart {
  id: string | null;
  pendingOrderId?: string | null;
  pendingOrder?: {
    id: string;
    orderNumber: string;
    status: string;
    currency: CurrencyCode;
    deliveryFeeMinor: number;
    totalMinor: number;
    paymentStatus: string | null;
  } | null;
  items: MarketplaceCartItem[];
  totals: Array<{
    currency: CurrencyCode;
    subtotalMinor: number;
    totalMinor: number;
  }>;
}

export interface MarketplaceDeliveryQuotation {
  quotationId: string;
  providerName: string;
  deliveryFeeMinor: number;
  currency: CurrencyCode;
  estimatedDeliveryDurationMinutes?: number | null;
  estimatedDeliveryDate?: string | null;
  serviceType: string;
  expiresAt: string;
  simulated: boolean;
  metadata: Record<string, unknown>;
}

export interface MarketplaceDeliveryShipment {
  sellerId: string;
  sellerName: string;
  pickupLocationName: string | null;
  status: 'QUOTED' | 'UNAVAILABLE' | 'NOT_CONFIGURED' | 'NOT_CONNECTED';
  unavailableProviders: Array<{
    providerName?: string;
    status: string;
    reason: string;
  }>;
  quotations: MarketplaceDeliveryQuotation[];
}

export interface MarketplaceDeliveryQuotationResponse {
  shipments: MarketplaceDeliveryShipment[];
}

export interface MarketplaceCheckoutOrder {
  id: string;
  orderNumber: string;
  status: string;
  currency: CurrencyCode;
  subtotalMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  payment: {
    status: 'NOT_INITIATED';
  };
}

export interface MarketplaceCustomerOrder {
  id: string;
  orderNumber: string;
  status: string;
  currency: CurrencyCode;
  subtotalMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  createdAt: string;
  items: MarketplaceCustomerOrderItem[];
  fulfillments: MarketplaceCustomerOrderFulfillment[];
  payment: {
    id: string;
    reference: string | null;
    state: string | null;
    providerStatus: string | null;
    providerName: string | null;
    providerReference: string | null;
  } | null;
}

export interface MarketplaceCustomerOrderItem {
  productId: string;
  productName: string;
  sellerName: string;
  variantAttributes: Array<{
    attributeName: string;
    value: string;
  }>;
  productAttributeSelections: ProductAttributeSelectionSnapshot[];
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  currency: CurrencyCode;
  imageUrl: string | null;
}

export interface MarketplaceCustomerFulfillmentCase {
  id: string;
  reason: string;
  description: string;
  returnRequested: boolean;
  status: string;
  submittedAt: string;
  returnAuthorizedAt: string | null;
  returnDispatchDeadlineAt: string | null;
}

export interface MarketplaceCustomerOrderFulfillment {
  id: string;
  sellerId: string;
  status: string;
  deliveredAt: string | null;
  complaintDeadlineAt: string | null;
  receiptConfirmedAt: string | null;
  customerCase: MarketplaceCustomerFulfillmentCase | null;
  trackingReference: string | null;
  providerName?: string | null;
  deliveryFeeMinor?: number | null;
  currency?: CurrencyCode | null;
  events?: Array<{
    status: string;
    providerStatus: string | null;
    description: string | null;
    location: string | null;
    occurredAt: string;
  }>;
}

export interface MarketplaceCustomerOrderDetail extends MarketplaceCustomerOrder {
  updatedAt: string;
  deliveryAddress: Record<string, unknown> | null;
  statusHistory: Array<{
    status: string;
    changedAt: string;
  }>;
}

export interface MarketplaceOrderPaymentStatus {
  order: {
    id: string;
    orderNumber: string;
    status: string;
    currency: CurrencyCode;
    totalMinor: number;
    createdAt: string;
  };
  payment: MarketplaceCustomerOrder['payment'];
}

export interface MarketplacePaymentIntent {
  payment: {
    id: string;
    reference: string;
    userId: string;
    purpose: string;
    amountMinor: number;
    currency: CurrencyCode;
    state: string;
  };
  provider?: {
    name: string;
    reference: string;
    status: string;
  };
  checkout?: {
    url: string;
  };
}

export interface MarketplaceCartItem {
  id: string;
  productId: string;
  productName: string;
  sellerName: string;
  variantId: string | null;
  sku: string | null;
  variantAttributes: MarketplaceCatalogVariant['attributeValues'];
  quantity: number;
  availableQuantity: number | null;
  unitPriceMinor: number | null;
  lineTotalMinor: number | null;
  currency: CurrencyCode | null;
  imageUrl: string | null;
  isAvailable: boolean;
  unavailableReason: string | null;
  productAttributeSelections: Array<{
    attributeId: string;
    attributeCode: string;
    attributeName: string;
    values: Array<{
      valueId: string;
      valueCode: string;
      value: string;
    }>;
  }>;
}
export interface AdminUserRecord {
  id: string;
  email: string;
  phone: string | null;
  status: string;
  roles: string[];
  created_at: string;
  updated_at: string;
}

export interface AdminUserList {
  items: AdminUserRecord[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
export interface AdminProviderSecretStatus {
  hasApiSecret: boolean;
  hasWebhookSecret: boolean;
}

export interface UpdateAdminProviderSecretsPayload {
  apiSecret?: string;
  webhookSecret?: string;
}

export interface AdminProviderRecord {
  id: string;
  adapterKey: string | null;
  name: string;
  status: string;
  baseUrl: string | null;
  capabilities: Record<string, unknown>;
  metadata: Record<string, unknown>;
  integrationStatus: 'NOT_APPLICABLE' | 'NOT_CONFIGURED' | 'NOT_CONNECTED';
  createdAt: string;
  updatedAt: string;
}

export interface AdminProviderConfiguration {
  id: string;
  providerId: string;
  serviceId: string | null;
  priority: number;
  isPrimary: boolean;
  isBackup: boolean;
  enabled: boolean;
  secretRef: string;
  config: Record<string, unknown>;
  updatedAt: string;
}

export interface AdminProviderHealth {
  id: string;
  providerId: string;
  serviceId?: string | null;
  status: string;
  successRate?: number | string | null;
  timeoutRate?: number | string | null;
  averageLatencyMs?: number | null;
  checkedAt?: string | null;
}

export interface AdminLogisticsOperationsOverview {
  providers: Array<{
    id: string;
    name: string;
    status: string;
    adapterKey: string | null;
    metadata: Record<string, unknown>;
    integrationStatus: 'NOT_CONFIGURED' | 'NOT_CONNECTED';
    enabledConfigurations: number;
    quotationCount: number;
    fulfillmentCount: number;
    succeededEvents: number;
    failedEvents: number;
  }>;
  recentEvents: Array<{
    id: string;
    providerId: string;
    providerName: string;
    eventType: string;
    outcome: string;
    errorCode: string | null;
    occurredAt: string;
  }>;
}
type ApiEnvelope<T> = {
  success: boolean;
  data?: T;
  message?: string;
  errors?: string[];
};

function apiErrorMessage(
  body: ApiEnvelope<unknown>,
  fallback: string,
): string {
  return body.errors?.length
    ? body.errors.join('; ')
    : body.message ?? fallback;
}

export function readAuthStorage(): AuthStorage | null {
  if (typeof window === 'undefined') return null;
  const accessToken = window.sessionStorage.getItem('vtu_access_token');
  const refreshToken = window.sessionStorage.getItem('vtu_refresh_token');
  const rawUser = window.sessionStorage.getItem('vtu_user');
  if (!accessToken || !refreshToken || !rawUser) return null;
  try {
    return { accessToken, refreshToken, user: JSON.parse(rawUser) as AuthUser };
  } catch {
    clearAuthStorage();
    return null;
  }
}

export function writeAuthStorage(session: AuthSessionResponse): void {
  window.sessionStorage.setItem('vtu_access_token', session.accessToken);
  window.sessionStorage.setItem('vtu_refresh_token', session.refreshToken);
  window.sessionStorage.setItem('vtu_user', JSON.stringify(session.user));
}

export function clearAuthStorage(): void {
  window.sessionStorage.removeItem('vtu_access_token');
  window.sessionStorage.removeItem('vtu_refresh_token');
  window.sessionStorage.removeItem('vtu_user');
}

export async function fetchJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const accessToken = typeof window !== 'undefined' ? window.sessionStorage.getItem('vtu_access_token') : null;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(init.headers ?? {})
    }
  });
  const body = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!response.ok) {
    throw new ApiError(
      response.status,
      apiErrorMessage(body, 'Request failed'),
      body.errors,
    );
  }
  return (body.data === undefined ? body : body.data) as T;
}

export async function authenticatedFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  try {
    return await fetchJson<T>(path, init);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      const session = readAuthStorage();
      if (session?.refreshToken) {
        let refreshed: AuthSessionResponse;
        try {
          refreshed = await api.refresh(session.refreshToken);
        } catch {
          clearAuthStorage();
          throw error;
        }
        writeAuthStorage(refreshed);
        try {
          return await fetchJson<T>(path, init);
        } catch (retryError) {
          if (retryError instanceof ApiError && retryError.status === 401) {
            clearAuthStorage();
          }
          throw retryError;
        }
      }
    }
    throw error;
  }
}

async function fetchBlob(path: string): Promise<Blob> {
  const accessToken = typeof window !== 'undefined'
    ? window.sessionStorage.getItem('vtu_access_token')
    : null;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    headers: {
      Accept: '*/*',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as ApiEnvelope<unknown>;
    throw new ApiError(
      response.status,
      apiErrorMessage(body, 'Document download failed'),
      body.errors,
    );
  }
  return response.blob();
}

async function authenticatedBlobFetch(path: string): Promise<Blob> {
  try {
    return await fetchBlob(path);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      const session = readAuthStorage();
      if (session?.refreshToken) {
        try {
          const refreshed = await api.refresh(session.refreshToken);
          writeAuthStorage(refreshed);
          return await fetchBlob(path);
        } catch {
          clearAuthStorage();
        }
      }
    }
    throw error;
  }
}

function isApiRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isCurrencyCode(value: unknown): value is CurrencyCode {
  return value === 'NGN' || value === 'USD';
}

function normalizeMarketplaceCart(response: unknown): MarketplaceCart {
  if (!isApiRecord(response) || !Array.isArray(response.items)) {
    throw new ApiError(
      502,
      'The marketplace returned an invalid cart response. Refresh the cart and try again.',
    );
  }

  const items = response.items.map((value): MarketplaceCartItem => {
    if (
      !isApiRecord(value) ||
      typeof value.id !== 'string' ||
      typeof value.productId !== 'string' ||
      typeof value.productName !== 'string' ||
      !Number.isSafeInteger(value.quantity) ||
      Number(value.quantity) < 1
    ) {
      throw new ApiError(
        502,
        'The marketplace returned incomplete cart items. Refresh the cart and try again.',
      );
    }

    const variantAttributes = Array.isArray(value.variantAttributes)
      ? value.variantAttributes.flatMap((attribute) => {
          if (
            !isApiRecord(attribute) ||
            typeof attribute.attributeId !== 'string' ||
            typeof attribute.attributeCode !== 'string' ||
            typeof attribute.attributeName !== 'string' ||
            typeof attribute.valueId !== 'string' ||
            typeof attribute.valueCode !== 'string' ||
            typeof attribute.value !== 'string'
          ) {
            return [];
          }
          return [{
            attributeId: attribute.attributeId,
            attributeCode: attribute.attributeCode,
            attributeName: attribute.attributeName,
            valueId: attribute.valueId,
            valueCode: attribute.valueCode,
            value: attribute.value,
          }];
        })
      : [];
    const productAttributeSelections = Array.isArray(value.productAttributeSelections)
      ? value.productAttributeSelections.flatMap((selection) => {
          if (
            !isApiRecord(selection) ||
            typeof selection.attributeId !== 'string' ||
            typeof selection.attributeCode !== 'string' ||
            typeof selection.attributeName !== 'string' ||
            !Array.isArray(selection.values)
          ) {
            return [];
          }

          const values = selection.values.flatMap((selectedValue) => {
            if (
              !isApiRecord(selectedValue) ||
              typeof selectedValue.valueId !== 'string' ||
              typeof selectedValue.valueCode !== 'string' ||
              typeof selectedValue.value !== 'string'
            ) {
              return [];
            }

            return [{
              valueId: selectedValue.valueId,
              valueCode: selectedValue.valueCode,
              value: selectedValue.value,
            }];
          });

          return [{
            attributeId: selection.attributeId,
            attributeCode: selection.attributeCode,
            attributeName: selection.attributeName,
            values,
          }];
        })
      : [];

    const unitPriceMinor = isNonNegativeSafeInteger(value.unitPriceMinor)
      ? value.unitPriceMinor
      : null;
    const currency = isCurrencyCode(value.currency) ? value.currency : null;
    const priceIsValid = unitPriceMinor !== null && currency !== null;
    const isAvailable =
      typeof value.isAvailable === 'boolean'
        ? value.isAvailable
        : priceIsValid;

    return {
      id: value.id,
      productId: value.productId,
      productName: value.productName,
      sellerName:
        typeof value.sellerName === 'string'
          ? value.sellerName
          : 'Marketplace seller',
      variantId: typeof value.variantId === 'string' ? value.variantId : null,
      sku: typeof value.sku === 'string' ? value.sku : null,
      variantAttributes,
      productAttributeSelections,
      quantity: Number(value.quantity),
      availableQuantity:
        value.availableQuantity === null ||
        value.availableQuantity === undefined
          ? null
          : isNonNegativeSafeInteger(value.availableQuantity)
            ? value.availableQuantity
            : null,
      unitPriceMinor: priceIsValid ? unitPriceMinor : null,
      lineTotalMinor: isNonNegativeSafeInteger(value.lineTotalMinor)
        ? value.lineTotalMinor
        : null,
      currency: priceIsValid ? currency : null,
      imageUrl: typeof value.imageUrl === 'string' ? value.imageUrl : null,
      isAvailable,
      unavailableReason:
        typeof value.unavailableReason === 'string'
          ? value.unavailableReason
          : isAvailable
            ? null
            : 'Current product availability could not be confirmed.',
    };
  });

  let totals: MarketplaceCart['totals'] = [];
  if (response.totals !== undefined && response.totals !== null) {
    if (!Array.isArray(response.totals)) {
      throw new ApiError(
        502,
        'The marketplace returned invalid cart totals. Refresh the cart and try again.',
      );
    }
    totals = response.totals.map((value) => {
      if (
        !isApiRecord(value) ||
        !isCurrencyCode(value.currency) ||
        !isNonNegativeSafeInteger(value.subtotalMinor) ||
        !isNonNegativeSafeInteger(value.totalMinor)
      ) {
        throw new ApiError(
          502,
          'The marketplace returned invalid cart totals. Refresh the cart and try again.',
        );
      }
      return {
        currency: value.currency,
        subtotalMinor: value.subtotalMinor,
        totalMinor: value.totalMinor,
      };
    });
  }

  let pendingOrder: MarketplaceCart['pendingOrder'] = null;
  if (response.pendingOrder !== undefined && response.pendingOrder !== null) {
    const value = response.pendingOrder;
    if (
      !isApiRecord(value) ||
      typeof value.id !== 'string' ||
      typeof value.orderNumber !== 'string' ||
      typeof value.status !== 'string' ||
      !isCurrencyCode(value.currency) ||
      !isNonNegativeSafeInteger(value.deliveryFeeMinor) ||
      !isNonNegativeSafeInteger(value.totalMinor) ||
      (value.paymentStatus !== null &&
        typeof value.paymentStatus !== 'string')
    ) {
      throw new ApiError(
        502,
        'The marketplace returned an invalid pending order. Refresh the cart and try again.',
      );
    }
    pendingOrder = {
      id: value.id,
      orderNumber: value.orderNumber,
      status: value.status,
      currency: value.currency,
      deliveryFeeMinor: value.deliveryFeeMinor,
      totalMinor: value.totalMinor,
      paymentStatus: value.paymentStatus,
    };
  }

  return {
    id: typeof response.id === 'string' ? response.id : null,
    pendingOrderId:
      typeof response.pendingOrderId === 'string'
        ? response.pendingOrderId
        : null,
    pendingOrder,
    items,
    totals,
  };
}

async function fetchMarketplaceCart(
  path: string,
  init?: RequestInit,
): Promise<MarketplaceCart> {
  return normalizeMarketplaceCart(
    await authenticatedFetch<unknown>(path, init),
  );
}

export const api = {
  login: (payload: { identifier: string; password: string }) =>
    fetchJson<AuthSessionResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
passwordResetRequest: (identifier: string) =>
  fetchJson<{
    accepted: boolean;
    token?: string;
  }>('/auth/password-reset/request', {
    method: 'POST',
    body: JSON.stringify({ identifier }),
  }),

passwordResetConfirm: (token: string, password: string) =>
  fetchJson<{ reset: boolean }>('/auth/password-reset/confirm', {
    method: 'POST',
    body: JSON.stringify({ token, password }),
  }),
  register: (payload: {
  name: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
}) =>
    fetchJson<AuthSessionResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifyEmail: (token: string) =>
    fetchJson<{ verified: boolean; type: 'email' }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  verifyPhone: (token: string) =>
    fetchJson<{ verified: boolean; type: 'phone' }>('/auth/verify-phone', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  resendVerification: (identifier: string) =>
    fetchJson<{
      accepted: boolean;
      verification?: VerificationResponse;
    }>('/auth/verification/resend', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    }),

  me: async (): Promise<AuthUser> =>
    (await authenticatedFetch<{ user: AuthUser }>('/auth/me')).user,

  refresh: (refreshToken: string) =>
    fetchJson<AuthSessionResponse>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    }),

  logout: (refreshToken?: string) =>
    fetchJson<{ loggedOut: boolean }>('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    }),

  wallets: () =>
    authenticatedFetch<WalletApiRecord[]>('/wallets'),

  walletStatement: (currency?: 'NGN' | 'USD') =>
    authenticatedFetch<WalletStatementRecord[]>(
      `/wallets/statement${
        currency ? `?currency=${encodeURIComponent(currency)}` : ''
      }`,
    ),

  getAdminUsers: (params: { page: number; limit: number; search?: string }) => {
    const query = new URLSearchParams({
      page: String(params.page),
      limit: String(params.limit),
    });
    if (params.search?.trim()) query.set("search", params.search.trim());
    return authenticatedFetch<AdminUserList>("/users?" + query.toString());
  },
  getAdminProviderSecretStatus: (providerId: string) =>
    authenticatedFetch<AdminProviderSecretStatus>(
      "/admin/providers/" + encodeURIComponent(providerId) + "/secrets/status",
      { cache: "no-store" },
    ),

  updateAdminProviderSecrets: (
    providerId: string,
    payload: UpdateAdminProviderSecretsPayload,
  ) =>
    authenticatedFetch<AdminProviderSecretStatus>(
      "/admin/providers/" + encodeURIComponent(providerId) + "/secrets",
      {
        method: "PUT",
        body: JSON.stringify(payload),
      },
    ),

  getAdminProviders: () =>
    authenticatedFetch<AdminProviderRecord[]>("/admin/providers"),
  updateAdminProvider: (
    providerId: string,
    payload: {
      name?: string;
      status?: string;
      baseUrl?: string | null;
      capabilities?: Record<string, unknown>;
      metadata?: Record<string, unknown>;
    },
  ) =>
    authenticatedFetch<AdminProviderRecord>(
      `/admin/providers/${encodeURIComponent(providerId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),
  testAdminLogisticsProviderConnection: (providerId: string) =>
    authenticatedFetch<{ status: 'CONNECTED' | 'NOT_CONNECTED' | 'NOT_CONFIGURED' }>(
      `/admin/providers/${encodeURIComponent(providerId)}/test-connection`,
      { method: 'POST', body: JSON.stringify({}) },
    ),
  getAdminLogisticsOperationsOverview: () =>
    authenticatedFetch<AdminLogisticsOperationsOverview>(
      '/admin/providers/logistics/overview',
    ),

  createAdminProvider: (payload: {
    name: string;
    adapterKey: string;
    baseUrl?: string;
    capabilities?: Record<string, unknown>;
  }) => authenticatedFetch<AdminProviderRecord>("/admin/providers", {
    method: "POST",
    body: JSON.stringify(payload),
  }),

  getAdminProviderConfigurations: (providerId: string) =>
    authenticatedFetch<AdminProviderConfiguration[]>(
      "/admin/providers/" + encodeURIComponent(providerId) + "/configurations"
    ),

  getAdminProviderHealth: (providerId: string) =>
    authenticatedFetch<AdminProviderHealth[]>(
      "/admin/providers/" + encodeURIComponent(providerId) + "/health"
    ),

  createAdminProviderConfiguration: (payload: {
    providerId: string;
    serviceId?: string;
    priority: number;
    isPrimary: boolean;
    isBackup: boolean;
    enabled: boolean;
    secretRef: string;
    config?: Record<string, unknown>;
  }) => authenticatedFetch<AdminProviderConfiguration>("/admin/providers/configurations", {
    method: "POST",
    body: JSON.stringify(payload),
  }),
  updateAdminProviderConfiguration: (
    id: string,
    payload: {
      priority: number;
      isPrimary: boolean;
      isBackup: boolean;
      enabled: boolean;
      secretRef: string;
      config?: Record<string, unknown>;
    },
  ) =>
    authenticatedFetch<AdminProviderConfiguration>(
      "/admin/providers/configurations/" + encodeURIComponent(id),
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
    ),

  createSellerApplication: (payload: SellerApplicationPayload) =>
    authenticatedFetch<SellerApplication>('/sellers/application', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSellerApplication: (payload: SellerApplicationPayload) =>
    authenticatedFetch<SellerApplication>('/sellers/application', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  submitSellerApplication: () =>
    authenticatedFetch<SellerApplication>('/sellers/application/submit', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getSellerApplication: () =>
    authenticatedFetch<SellerApplication>('/sellers/application'),

  initiateSellerKyc: () =>
    authenticatedFetch<SellerKycVerification>('/sellers/kyc/application', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getSellerKycStatus: () =>
    authenticatedFetch<SellerKycVerification>('/sellers/kyc/application'),

  getSellerKycDetails: () =>
    authenticatedFetch<SellerKycDetails>('/sellers/kyc/details'),

  saveSellerKycDetails: (payload: SellerKycDetailsPayload) =>
    authenticatedFetch<SellerKycDetails>('/sellers/kyc/details', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitSellerKycForReview: () =>
    authenticatedFetch<SellerKycVerification>(
      '/sellers/kyc/application/submit',
      { method: 'POST', body: JSON.stringify({}) },
    ),

  getSellerKycDocuments: () =>
    authenticatedFetch<SellerKycDocument[]>(
      '/sellers/kyc/application/documents',
    ),

  uploadSellerKycDocument: (
    documentType: SellerKycDocumentType,
    file: File,
  ) => {
    const form = new FormData();
    form.append('file', file);
    form.append('documentType', documentType);
    return authenticatedFetch<SellerKycDocument>(
      '/sellers/kyc/application/documents',
      { method: 'POST', body: form },
    );
  },

  getAdminKycApplications: () =>
    authenticatedFetch<AdminKycApplication[]>('/admin/kyc'),

  getAdminKycDocuments: (verificationId: string) =>
    authenticatedFetch<SellerKycDocument[]>(
      `/admin/kyc/${encodeURIComponent(verificationId)}/documents`,
    ),

  downloadAdminKycDocument: (verificationId: string, documentId: string) =>
    authenticatedBlobFetch(
      `/admin/kyc/${encodeURIComponent(verificationId)}/documents/${encodeURIComponent(documentId)}/download`,
    ),

  reviewAdminKycDocument: (
    verificationId: string,
    documentId: string,
    payload: { decision: 'ACCEPTED' | 'REJECTED'; note?: string },
  ) =>
    authenticatedFetch<SellerKycDocument>(
      `/admin/kyc/${encodeURIComponent(verificationId)}/documents/${encodeURIComponent(documentId)}/review`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),

  updateAdminKycStatus: (
    verificationId: string,
    payload: {
      status: 'IN_REVIEW' | 'VERIFIED' | 'REJECTED' | 'MORE_INFORMATION_REQUIRED';
      note?: string;
    },
  ) =>
    authenticatedFetch<SellerKycVerification>(
      `/admin/kyc/${encodeURIComponent(verificationId)}/status`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),

  getAdminKycAudit: (verificationId: string) =>
    authenticatedFetch<AdminKycAuditEvent[]>(
      `/admin/kyc/${encodeURIComponent(verificationId)}/audit`,
    ),

  getSellerApplicationDocuments: () =>
    authenticatedFetch<SellerApplicationDocument[]>(
      '/sellers/application/documents',
    ),

  uploadSellerApplicationDocument: (
    documentType: SellerApplicationDocumentType,
    file: File,
  ) => {
    const form = new FormData();
    form.append('file', file);
    form.append('documentType', documentType);
    return authenticatedFetch<SellerApplicationDocument>(
      '/sellers/application/documents',
      { method: 'POST', body: form },
    );
  },

  getAdminSellerApplication: (applicationId: string) =>
    authenticatedFetch<SellerApplication>(
      `/sellers/applications/${encodeURIComponent(applicationId)}`,
    ),

  downloadSellerApplicationDocument: (applicationId: string, documentId: string) =>
    authenticatedBlobFetch(
      `/sellers/applications/${encodeURIComponent(applicationId)}/documents/${encodeURIComponent(documentId)}/download`,
    ),

  reviewSellerApplicationDocument: (
    applicationId: string,
    documentId: string,
    payload: { decision: 'ACCEPTED' | 'REJECTED'; note?: string },
  ) =>
    authenticatedFetch<SellerApplicationDocument>(
      `/sellers/applications/${encodeURIComponent(applicationId)}/documents/${encodeURIComponent(documentId)}/review`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),

  getSellerApplications: () =>
    authenticatedFetch<SellerApplication[]>('/sellers/applications'),

  reviewSellerApplication: (
    applicationId: string,
    payload: {
      decision: SellerApplicationReviewDecision;
      reviewNote?: string;
    },
  ) =>
    authenticatedFetch<SellerApplicationReviewResult>(
      `/sellers/applications/${encodeURIComponent(applicationId)}/review`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    ),

  getSellerOrders: () =>
    authenticatedFetch<SellerOrder[]>('/sellers/orders'),
  getSellerProducts: () =>
    authenticatedFetch<SellerProduct[]>('/sellers/products'),
  createSellerProduct: (payload: CreateSellerProductPayload) =>
    authenticatedFetch<SellerProduct>('/sellers/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getSellerProduct: (productId: string) =>
    authenticatedFetch<SellerProduct>(
      `/sellers/products/${encodeURIComponent(productId)}`,
    ),
  updateSellerProduct: (
    productId: string,
    payload: UpdateSellerProductPayload,
  ) =>
    authenticatedFetch<SellerProduct>(
      `/sellers/products/${encodeURIComponent(productId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),
  submitSellerProductForReview: (productId: string) =>
    authenticatedFetch<{ id: string; status: string; enabled: boolean }>(
      `/sellers/products/${encodeURIComponent(productId)}/submit`,
      { method: 'POST', body: JSON.stringify({}) },
    ),
  getAdminMarketplaceProducts: (params: {
    page: number;
    limit: number;
    status:
      | 'ALL'
      | 'PENDING'
      | 'VERIFIED'
      | 'REJECTED'
      | 'DRAFT'
      | 'SUBMITTED'
      | 'UNDER_REVIEW'
      | 'APPROVED'
      | 'LIVE'
      | 'SUSPENDED';
    search?: string;
    categoryId?: string;
  }) => {
    const query = new URLSearchParams({
      page: String(params.page),
      limit: String(params.limit),
      status: params.status,
    });
    if (params.search) query.set('search', params.search);
    if (params.categoryId) query.set('categoryId', params.categoryId);
    return authenticatedFetch<AdminMarketplaceProductsPage>(
      `/sellers/admin/products?${query.toString()}`,
    );
  },
  moderateMarketplaceProduct: (
    productId: string,
    payload: { decision: 'APPROVE' | 'REJECT' | 'PUBLISH'; reviewNote?: string },
  ) =>
    authenticatedFetch<{ id: string; status: string; enabled: boolean }>(
      `/sellers/products/${encodeURIComponent(productId)}/moderation`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),
  getAdminMarketplaceProductMedia: (productId: string) =>
    authenticatedFetch<SellerProductMedia[]>(
      `/sellers/admin/products/${encodeURIComponent(productId)}/media`,
    ),
  getAdminMarketplaceProductMediaBlob: (productId: string, mediaId: string) =>
    authenticatedBlobFetch(
      `/sellers/admin/products/${encodeURIComponent(productId)}/media/${encodeURIComponent(mediaId)}`,
    ),
  getSellerProductAttributes: (productId: string) =>
    authenticatedFetch<SellerProductAttributeAssignment[]>(
      `/sellers/products/${encodeURIComponent(productId)}/attributes`,
    ),
  replaceSellerProductAttributes: (
    productId: string,
    attributes: Array<{
      attributeId: string;
      required?: boolean;
      valueIds?: string[];
      value?: string;
      customerSelectable?: boolean;
      customerSelectionRequired?: boolean;
    }>,
  ) =>
    authenticatedFetch<SellerProductAttributeAssignment[]>(
      `/sellers/products/${encodeURIComponent(productId)}/attributes`,
      { method: 'PUT', body: JSON.stringify({ attributes }) },
    ),
  getSellerProductVariants: (productId: string) =>
    authenticatedFetch<SellerProductVariant[]>(
      `/sellers/products/${encodeURIComponent(productId)}/variants`,
    ),
  createSellerProductVariant: (
    productId: string,
    payload: {
      sku: string;
      priceMinor: number;
      currency: CurrencyCode;
      attributeValues: Array<{ attributeId: string; valueId: string }>;
      imageMediaId?: string | null;
    },
  ) =>
    authenticatedFetch<SellerProductVariant>(
      `/sellers/products/${encodeURIComponent(productId)}/variants`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  updateSellerProductVariant: (
    productId: string,
    variantId: string,
    payload: {
      sku?: string;
      priceMinor?: number;
      currency?: CurrencyCode;
      enabled?: boolean;
      imageMediaId?: string | null;
      attributeValues?: Array<{ attributeId: string; valueId: string }>;
    },
  ) =>
    authenticatedFetch<SellerProductVariant>(
      `/sellers/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),
  deleteSellerProductVariant: (productId: string, variantId: string) =>
    authenticatedFetch<{ disabled: boolean }>(
      `/sellers/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}`,
      { method: 'DELETE' },
    ),
  getSellerProductInventory: (productId: string) =>
    authenticatedFetch<SellerProductInventory>(
      `/sellers/products/${encodeURIComponent(productId)}/inventory`,
    ),
  setSellerProductInventory: (productId: string, onHandQuantity: number) =>
    authenticatedFetch<SellerProductInventory>(
      `/sellers/products/${encodeURIComponent(productId)}/inventory`,
      { method: 'PUT', body: JSON.stringify({ onHandQuantity }) },
    ),
  getSellerVariantInventory: (productId: string, variantId: string) =>
    authenticatedFetch<SellerProductInventory>(
      `/sellers/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/inventory`,
    ),
  setSellerVariantInventory: (
    productId: string,
    variantId: string,
    onHandQuantity: number,
  ) =>
    authenticatedFetch<SellerProductInventory>(
      `/sellers/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/inventory`,
      { method: 'PUT', body: JSON.stringify({ onHandQuantity }) },
    ),

  getSellerProductMedia: (productId: string) =>
    authenticatedFetch<SellerProductMedia[]>(
      `/sellers/products/${encodeURIComponent(productId)}/media`,
    ),

  uploadSellerProductMedia: (productId: string, files: File[]) => {
    const form = new FormData();
    files.forEach((file) => form.append('files', file));
    return authenticatedFetch<SellerProductMedia[]>(
      `/sellers/products/${encodeURIComponent(productId)}/media`,
      { method: 'POST', body: form },
    );
  },

  deleteSellerProductMedia: (productId: string, mediaId: string) =>
    authenticatedFetch<{ deleted: boolean; id: string }>(
      `/sellers/products/${encodeURIComponent(productId)}/media/${encodeURIComponent(mediaId)}`,
      { method: 'DELETE' },
    ),

  getSellerOrder: (orderId: string) =>
    authenticatedFetch<SellerOrderDetail>(
      `/sellers/orders/${encodeURIComponent(orderId)}`,
    ),
  updateSellerOrderStatus: (
    orderId: string,
    status: 'ACCEPTED' | 'PROCESSING' | 'READY_FOR_FULFILLMENT',
    note?: string,
  ) =>
    authenticatedFetch<{
      orderId: string;
      status: string;
      previousStatus: string;
    }>(`/sellers/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    }),
  getSellerFulfillment: (orderId: string) =>
    authenticatedFetch<SellerFulfillment>(
      `/marketplace/fulfillment/${encodeURIComponent(orderId)}`,
    ),
  getMarketplaceCustomerAddresses: () =>
    authenticatedFetch<MarketplaceCustomerAddress[]>(
      '/marketplace/customer-addresses',
    ),
  createMarketplaceCustomerAddress: (input: {
    label?: string;
    recipientName: string;
    recipientPhone: string;
    addressLine1: string;
    addressLine2?: string;
    city: string;
    stateProvince?: string;
    postalCode?: string;
    countryCode: string;
    isDefault?: boolean;
  }) =>
    authenticatedFetch<MarketplaceCustomerAddress>(
      '/marketplace/customer-addresses',
      { method: 'POST', body: JSON.stringify(input) },
    ),
  updateMarketplaceCustomerAddress: (
    addressId: string,
    input: Partial<{
      label: string;
      recipientName: string;
      recipientPhone: string;
      addressLine1: string;
      addressLine2: string;
      city: string;
      stateProvince: string;
      postalCode: string;
      countryCode: string;
      isDefault: boolean;
    }>,
  ) =>
    authenticatedFetch<MarketplaceCustomerAddress>(
      `/marketplace/customer-addresses/${encodeURIComponent(addressId)}`,
      { method: 'PATCH', body: JSON.stringify(input) },
    ),
  disableMarketplaceCustomerAddress: (addressId: string) =>
    authenticatedFetch<{ disabled: boolean; address: MarketplaceCustomerAddress }>(
      `/marketplace/customer-addresses/${encodeURIComponent(addressId)}`,
      { method: 'DELETE' },
    ),
  getMarketplaceSellerLocations: () =>
    authenticatedFetch<MarketplaceSellerLocation[]>('/sellers/locations'),
  checkFulfillmentServiceability: (orderId: string) =>
    authenticatedFetch<Record<string, unknown>>(
      '/marketplace/fulfillment/serviceability',
      { method: 'POST', body: JSON.stringify({ orderId }) },
    ),
  createSellerFulfillment: (input: { orderId: string }) =>
    authenticatedFetch<SellerFulfillment>('/marketplace/fulfillment', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getFulfillmentOffices: (orderId: string, radiusKm = 25) =>
    authenticatedFetch<LogisticsOffice[]>(
      `/marketplace/fulfillment/${encodeURIComponent(orderId)}/offices?radiusKm=${encodeURIComponent(String(radiusKm))}`,
    ),
  selectFulfillmentOffice: (orderId: string, providerOfficeId: string) =>
    authenticatedFetch<SellerFulfillment>(
      `/marketplace/fulfillment/${encodeURIComponent(orderId)}/office`,
      { method: 'POST', body: JSON.stringify({ providerOfficeId }) },
    ),
  bookSellerFulfillment: (orderId: string) =>
    authenticatedFetch<SellerFulfillment>(
      `/marketplace/fulfillment/${encodeURIComponent(orderId)}/book`,
      { method: 'POST', body: JSON.stringify({}) },
    ),
  getFulfillmentTracking: (orderId: string) =>
    authenticatedFetch<LogisticsTrackingEvent[]>(
      `/marketplace/fulfillment/${encodeURIComponent(orderId)}/tracking`,
    ),
  marketplaceProducts: (params?: { categoryId?: string }) => {
    const query = new URLSearchParams();
    if (params?.categoryId) query.set('categoryId', params.categoryId);
    const search = query.toString();
    return fetchJson<MarketplaceProduct[]>(
      `/marketplace/products${search ? `?${search}` : ''}`,
    );
  },
  marketplaceCategories: () =>
    fetchJson<MarketplaceProductCategory[]>('/marketplace/categories'),
  marketplaceCategoryAttributes: (categoryId: string) =>
    fetchJson<MarketplaceProductAttribute[]>(
      `/marketplace/categories/${encodeURIComponent(categoryId)}/attributes`,
    ),
  marketplaceAttributeValues: (attributeId: string) =>
    fetchJson<MarketplaceProductAttributeValue[]>(
      `/marketplace/attributes/${encodeURIComponent(attributeId)}/values`,
    ),
  adminMarketplaceCategories: () =>
    authenticatedFetch<MarketplaceProductCategory[]>('/admin/marketplace/categories'),
  createMarketplaceCategory: (payload: {
    slug: string;
    name: string;
    description?: string | null;
    parentId?: string;
    sortOrder?: number;
  }) =>
    authenticatedFetch<MarketplaceProductCategory>(
      '/admin/marketplace/categories',
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  updateMarketplaceCategory: (
    categoryId: string,
    payload: Partial<{
      slug: string;
      name: string;
      description: string | null;
      parentId: string | null;
      sortOrder: number;
      enabled: boolean;
    }>,
  ) =>
    authenticatedFetch<MarketplaceProductCategory>(
      `/admin/marketplace/categories/${encodeURIComponent(categoryId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),
  adminMarketplaceCategoryAttributes: (categoryId: string) =>
    authenticatedFetch<MarketplaceProductAttribute[]>(
      `/admin/marketplace/categories/${encodeURIComponent(categoryId)}/attributes`,
    ),
  createMarketplaceAttribute: (
    categoryId: string,
    payload: {
      code: string;
      name: string;
      description?: string | null;
      attributeType: MarketplaceProductAttribute['attribute_type'];
      required?: boolean;
      requiredLocked?: boolean;
      variantDefining?: boolean;
      sortOrder?: number;
    },
  ) =>
    authenticatedFetch<MarketplaceProductAttribute>(
      `/admin/marketplace/categories/${encodeURIComponent(categoryId)}/attributes`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  updateMarketplaceAttribute: (
    attributeId: string,
    payload: Partial<{
      code: string;
      name: string;
      description: string | null;
      attributeType: MarketplaceProductAttribute['attribute_type'];
      required: boolean;
      requiredLocked: boolean;
      variantDefining: boolean;
      enabled: boolean;
      sortOrder: number;
    }>,
  ) =>
    authenticatedFetch<MarketplaceProductAttribute>(
      `/admin/marketplace/attributes/${encodeURIComponent(attributeId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),
  adminMarketplaceAttributeValues: (attributeId: string) =>
    authenticatedFetch<MarketplaceProductAttributeValue[]>(
      `/admin/marketplace/attributes/${encodeURIComponent(attributeId)}/values`,
    ),
  createMarketplaceAttributeValue: (
    attributeId: string,
    payload: { code: string; value: string; sortOrder?: number },
  ) =>
    authenticatedFetch<MarketplaceProductAttributeValue>(
      `/admin/marketplace/attributes/${encodeURIComponent(attributeId)}/values`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  updateMarketplaceAttributeValue: (
    valueId: string,
    payload: Partial<{
      code: string;
      value: string;
      enabled: boolean;
      sortOrder: number;
    }>,
  ) =>
    authenticatedFetch<MarketplaceProductAttributeValue>(
      `/admin/marketplace/attribute-values/${encodeURIComponent(valueId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),

  marketplaceProduct: (productId: string) =>
    fetchJson<MarketplaceProductDetail>(
      `/marketplace/products/${encodeURIComponent(productId)}`,
    ),

  getSellerMembershipPrograms: () =>
    authenticatedFetch<SellerMembershipProgram[]>('/membership/programs'),

  getSellerApplicationEligibility: () =>
    authenticatedFetch<{ eligible: boolean }>(
      '/sellers/application/eligibility',
    ),

  acceptSellerMembershipTerms: (membershipProgramId: string) =>
    authenticatedFetch<unknown>('/membership/terms-acceptances', {
      method: 'POST',
      body: JSON.stringify({ membershipProgramId }),
    }),

  createSellerMembershipPayment: (payload: {
    membershipProgramId: string;
    billingPeriod: 'MONTHLY' | 'ANNUAL';
    idempotencyKey: string;
  }) =>
    authenticatedFetch<SellerMembershipPaymentIntent>('/payments/membership', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSellerMembershipPaymentStatus: (paymentId: string) =>
    authenticatedFetch<SellerMembershipPaymentStatus>(
      `/payments/membership/${encodeURIComponent(paymentId)}/status`,
    ),
  activateWholesalerUpgrade: () =>
    authenticatedFetch<{ active: boolean; sellerType: 'WHOLESALER' | 'DISTRIBUTOR' }>(
      '/sellers/upgrade/wholesaler/activate',
      { method: 'POST', body: JSON.stringify({}) },
    ),
  activateDistributorUpgrade: () =>
    authenticatedFetch<{ active: boolean; sellerType: 'DISTRIBUTOR' }>(
      '/sellers/upgrade/distributor/activate',
      { method: 'POST', body: JSON.stringify({}) },
    ),
  activateSellerMembership: () =>
    authenticatedFetch<{ active: boolean; sellerType: 'SELLER' }>(
      '/sellers/membership/seller/activate',
      { method: 'POST', body: JSON.stringify({}) },
    ),
  marketplaceCart: () =>
    fetchMarketplaceCart('/marketplace/cart'),

  checkoutMarketplaceCart: (input: {
    customerAddressId: string;
    quotationSelections: Array<{ sellerId: string; quotationId: string }>;
  }) =>
    authenticatedFetch<MarketplaceCheckoutOrder>(
      '/marketplace/cart/checkout',
      { method: 'POST', body: JSON.stringify(input) },
    ),
  getMarketplaceDeliveryQuotations: (customerAddressId: string) =>
    authenticatedFetch<MarketplaceDeliveryQuotationResponse>(
      '/marketplace/cart/delivery-quotations',
      {
        method: 'POST',
        body: JSON.stringify({ customerAddressId }),
      },
    ),

  getMarketplaceCustomerOrders: () =>
    authenticatedFetch<MarketplaceCustomerOrder[]>('/marketplace/cart/orders'),

  getMarketplaceCustomerOrderDetails: (orderId: string) =>
    authenticatedFetch<MarketplaceCustomerOrderDetail>(
      `/marketplace/cart/orders/${encodeURIComponent(orderId)}`,
    ),

  confirmMarketplaceCustomerFulfillmentReceipt: (
    orderId: string,
    fulfillmentId: string,
  ) =>
    authenticatedFetch<{
      fulfillmentId: string;
      confirmedAt: string;
    }>(
      `/marketplace/cart/orders/${encodeURIComponent(orderId)}/fulfillments/${encodeURIComponent(fulfillmentId)}/confirm-receipt`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  createMarketplaceCustomerFulfillmentCase: (
    orderId: string,
    fulfillmentId: string,
    input: {
      reason: 'NOT_AS_DESCRIBED' | 'DAMAGED' | 'MISSING_ITEMS' | 'WRONG_ITEM' | 'OTHER';
      description: string;
      returnRequested: boolean;
    },
  ) =>
    authenticatedFetch<MarketplaceCustomerFulfillmentCase>(
      `/marketplace/cart/orders/${encodeURIComponent(orderId)}/fulfillments/${encodeURIComponent(fulfillmentId)}/cases`,
      { method: 'POST', body: JSON.stringify(input) },
    ),

  getMarketplaceOrderPaymentStatus: (orderId: string) =>
    authenticatedFetch<MarketplaceOrderPaymentStatus>(
      `/payments/marketplace-orders/${encodeURIComponent(orderId)}/status`,
    ),

  verifyMarketplaceOrderPayment: (orderId: string) =>
    authenticatedFetch<MarketplaceOrderPaymentStatus>(
      `/payments/marketplace-orders/${encodeURIComponent(orderId)}/verify`,
    ),

  createMarketplacePaymentIntent: (orderId: string) =>
    authenticatedFetch<MarketplacePaymentIntent>(
      `/payments/marketplace-orders/${encodeURIComponent(orderId)}`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  addMarketplaceCartItem: (payload: {
    productId: string;
    variantId?: string;
    quantity: number;
    productAttributeSelections?: Array<{
      attributeId: string;
      valueIds: string[];
    }>;
  }) =>
    fetchMarketplaceCart('/marketplace/cart/items', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMarketplaceCartItem: (itemId: string, quantity: number) =>
    fetchMarketplaceCart(
      `/marketplace/cart/items/${encodeURIComponent(itemId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ quantity }),
      },
    ),

  removeMarketplaceCartItem: (itemId: string) =>
    authenticatedFetch<{ removed: boolean; itemId: string }>(
      `/marketplace/cart/items/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' },
    ),

  clearMarketplaceCart: () =>
    authenticatedFetch<{ cleared: boolean }>('/marketplace/cart/items', {
      method: 'DELETE',
    }),
  getTestPaymentSimulatorStatus: () =>
    authenticatedFetch<TestSimulatorStatus>('/payments/admin/testing/status'),

  getPendingSellerMembershipPayments: () =>
    authenticatedFetch<AdminPendingSellerMembershipPayment[]>(
      '/payments/admin/testing/pending-seller-memberships',
    ),

  simulateSellerMembershipPayment: (paymentId: string) =>
    authenticatedFetch<{
      status: string;
      paymentReference: string;
      simulated: boolean;
      alreadyProcessed: boolean;
    }>(`/payments/membership/${encodeURIComponent(paymentId)}/test-confirm`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getAdminKycSimulatorStatus: () =>
    authenticatedFetch<TestSimulatorStatus>('/admin/testing/kyc/status'),

  getAdminKycVerifications: () =>
    authenticatedFetch<AdminKycVerification[]>('/admin/testing/kyc'),

  simulateAdminKycVerification: (
    verificationId: string,
    status: 'VERIFIED' | 'REJECTED' | 'MORE_INFORMATION_REQUIRED',
  ) =>
    authenticatedFetch<unknown>(
      `/admin/testing/kyc/${encodeURIComponent(verificationId)}/simulate`,
      {
        method: 'POST',
        body: JSON.stringify({ status }),
      },
    ),

};
