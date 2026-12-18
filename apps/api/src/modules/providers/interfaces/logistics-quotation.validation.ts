import {
  BadGatewayException,
  BadRequestException,
} from '@nestjs/common';
import type { CurrencyCode } from '@nigeria-vtu-platform/shared';
import type {
  LogisticsLocation,
  LogisticsQuotationExpiry,
  LogisticsQuotationRequest,
  LogisticsQuotationResponse,
  LogisticsServiceRequirements,
} from './logistics-provider.interface';

const SUPPORTED_CURRENCY_CODES: readonly CurrencyCode[] = ['NGN', 'USD'];

export function validateLogisticsQuotationRequest(
  request: LogisticsQuotationRequest,
): void {
  if (!request || typeof request !== 'object') {
    throw new BadRequestException('A logistics quotation request is required');
  }

  validateLocation(request.origin, 'origin');
  validateLocation(request.destination, 'destination');

  if (
    !isCurrencyCode(request.currency)
  ) {
    throw new BadRequestException(
      'Quotation currency is not supported',
    );
  }

  if (!Array.isArray(request.packages) || request.packages.length === 0) {
    throw new BadRequestException(
      'At least one package is required for a logistics quotation',
    );
  }

  for (const item of request.packages) {
    if (
      !item ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity <= 0
    ) {
      throw new BadRequestException(
        'Package quantity must be a positive safe integer',
      );
    }

    for (const dimension of [
      item.weightKg,
      item.lengthCm,
      item.widthCm,
      item.heightCm,
    ]) {
      if (
        dimension != null &&
        (!Number.isFinite(dimension) || dimension <= 0)
      ) {
        throw new BadRequestException(
          'Package weights and dimensions must be positive finite values when provided',
        );
      }
    }
  }

  if (request.requirements !== undefined) {
    if (!isRecord(request.requirements)) {
      throw new BadRequestException(
        'Quotation service requirements must be an object',
      );
    }
    validateRequirements(request.requirements);
  }
}

export function validateLogisticsQuotationResponse(
  response: LogisticsQuotationResponse,
  expectedCurrency?: CurrencyCode,
  now: Date = new Date(),
): void {
  if (!response || typeof response !== 'object') {
    throw new BadGatewayException(
      'Logistics provider returned an invalid quotation response',
    );
  }

  if (response.status === 'UNAVAILABLE') {
    if (
      !isNonEmptyString(response.providerIdentifier) ||
      !isNonEmptyString(response.reason) ||
      typeof response.simulated !== 'boolean'
    ) {
      throw new BadGatewayException(
        'Logistics provider returned an invalid unavailable-quotation response',
      );
    }
    return;
  }

  if (response.status !== 'QUOTED') {
    throw new BadGatewayException(
      'Logistics provider returned an unsupported quotation status',
    );
  }

  const quotation = response.quotation;
  if (
    !quotation ||
    !isNonEmptyString(quotation.providerIdentifier) ||
    !isNonEmptyString(quotation.quotationReference) ||
    !Number.isSafeInteger(quotation.deliveryFeeMinor) ||
    quotation.deliveryFeeMinor < 0 ||
    !isCurrencyCode(quotation.currency) ||
    (expectedCurrency !== undefined &&
      quotation.currency !== expectedCurrency) ||
    !isOptionalPositiveSafeInteger(
      quotation.estimatedDeliveryDurationMinutes,
    ) ||
    !isOptionalDeliveryDate(quotation.estimatedDeliveryDate) ||
    !isOptionalNonEmptyString(quotation.serviceType) ||
    !isValidExpiry(quotation.expiry, now) ||
    typeof quotation.simulated !== 'boolean' ||
    !isJsonRecord(quotation.metadata)
  ) {
    throw new BadGatewayException(
      'Logistics provider returned an invalid quotation',
    );
  }
}

function validateLocation(
  location: LogisticsLocation,
  label: string,
): void {
  if (
    !location ||
    !isNonEmptyString(location.addressLine1) ||
    !isNonEmptyString(location.city) ||
    typeof location.countryCode !== 'string' ||
    !/^[A-Z]{2}$/.test(location.countryCode)
  ) {
    throw new BadRequestException(
      `Quotation ${label} must include an address, city and two-letter uppercase country code`,
    );
  }

  for (const value of [
    location.addressLine2,
    location.stateProvince,
    location.localGovernmentArea,
    location.postalCode,
  ]) {
    if (value != null && typeof value !== 'string') {
      throw new BadRequestException(
        `Quotation ${label} contains an invalid optional address field`,
      );
    }
  }

  const hasLatitude = location.latitude != null;
  const hasLongitude = location.longitude != null;
  if (hasLatitude !== hasLongitude) {
    throw new BadRequestException(
      `Quotation ${label} must provide latitude and longitude together`,
    );
  }

  if (
    hasLatitude &&
    (typeof location.latitude !== 'number' ||
      !Number.isFinite(location.latitude) ||
      location.latitude < -90 ||
      location.latitude > 90 ||
      typeof location.longitude !== 'number' ||
      !Number.isFinite(location.longitude) ||
      location.longitude < -180 ||
      location.longitude > 180)
  ) {
    throw new BadRequestException(
      `Quotation ${label} contains invalid coordinates`,
    );
  }
}

function validateRequirements(
  requirements: LogisticsServiceRequirements,
): void {
  if (
    requirements.serviceType != null &&
    !isNonEmptyString(requirements.serviceType)
  ) {
    throw new BadRequestException(
      'Quotation service type must be a non-empty string when provided',
    );
  }

  for (const value of [
    requirements.signatureRequired,
    requirements.fragile,
    requirements.insuranceRequired,
  ]) {
    if (value !== undefined && typeof value !== 'boolean') {
      throw new BadRequestException(
        'Quotation service requirements must be boolean when provided',
      );
    }
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isCurrencyCode(value: unknown): value is CurrencyCode {
  return (
    typeof value === 'string' &&
    SUPPORTED_CURRENCY_CODES.includes(value as CurrencyCode)
  );
}

function isOptionalNonEmptyString(value: string | null): boolean {
  return value === null || isNonEmptyString(value);
}

function isOptionalPositiveSafeInteger(value: number | null): boolean {
  return (
    value === null ||
    (Number.isSafeInteger(value) && value > 0)
  );
}

function isOptionalDeliveryDate(value: string | null): boolean {
  return (
    value === null ||
    isValidCalendarDate(value) ||
    isValidTimestamp(value)
  );
}

function isValidExpiry(expiry: LogisticsQuotationExpiry, now: Date): boolean {
  if (!isRecord(expiry)) {
    return false;
  }

  if (expiry.status === 'NOT_PROVIDED') {
    return Object.keys(expiry).length === 1;
  }

  return (
    expiry.status === 'EXPIRES_AT' &&
    Object.keys(expiry).length === 2 &&
    typeof expiry.expiresAt === 'string' &&
    isValidTimestamp(expiry.expiresAt) &&
    Date.parse(expiry.expiresAt) > now.getTime()
  );
}

function isValidTimestamp(value: string): boolean {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/.exec(
      value,
    );

  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return false;
  }

  if (match[8] !== 'Z') {
    const offsetHour = Number(match[8].slice(1, 3));
    const offsetMinute = Number(match[8].slice(4, 6));
    if (offsetHour > 23 || offsetMinute > 59) {
      return false;
    }
  }

  return Number.isFinite(Date.parse(value));
}

export function isValidLogisticsQuotationTimestamp(
  value: unknown,
): value is string {
  return typeof value === 'string' && isValidTimestamp(value);
}

function isValidCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  return (
    year >= 1 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= new Date(Date.UTC(year, month, 0)).getUTCDate()
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
  );
}

function isJsonRecord(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) {
    return false;
  }

  const pending: unknown[] = [value];
  const visited = new WeakSet<object>();
  let inspected = 0;

  while (pending.length > 0) {
    const current = pending.pop();
    inspected += 1;
    if (inspected > 10_000) {
      return false;
    }

    if (
      current === null ||
      typeof current === 'string' ||
      typeof current === 'boolean'
    ) {
      continue;
    }

    if (typeof current === 'number') {
      if (!Number.isFinite(current)) {
        return false;
      }
      continue;
    }

    if (typeof current !== 'object' || visited.has(current)) {
      return false;
    }
    visited.add(current);

    if (Array.isArray(current)) {
      const descriptors = Object.getOwnPropertyDescriptors(current);
      for (const key of Reflect.ownKeys(descriptors)) {
        if (key === 'length') {
          continue;
        }
        if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key)) {
          return false;
        }
        const descriptor = descriptors[key];
        if (!descriptor.enumerable || !('value' in descriptor)) {
          return false;
        }
        pending.push(descriptor.value);
      }
      continue;
    }

    if (
      !isRecord(current) ||
      (Object.getPrototypeOf(current) !== Object.prototype &&
        Object.getPrototypeOf(current) !== null)
    ) {
      return false;
    }

    const descriptors = Object.getOwnPropertyDescriptors(current);
    for (const key of Reflect.ownKeys(descriptors)) {
      if (typeof key !== 'string') {
        return false;
      }
      const descriptor = descriptors[key];
      if (!descriptor.enumerable || !('value' in descriptor)) {
        return false;
      }
      pending.push(descriptor.value);
    }
  }

  return true;
}
