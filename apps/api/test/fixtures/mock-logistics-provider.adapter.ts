import type {
  CheckLogisticsServiceabilityRequest,
  CheckLogisticsServiceabilityResponse,
  FindLogisticsOfficesRequest,
  FindLogisticsOfficesResponse,
  BookLogisticsShipmentRequest,
  BookLogisticsShipmentResponse,
  LookupLogisticsBookingRequest,
  LookupLogisticsBookingResponse,
  LogisticsQuotationRequest,
  LogisticsQuotationResponse,
  LogisticsProvider,
} from '../../src/modules/providers/interfaces/logistics-provider.interface';
import {
  validateLogisticsQuotationRequest,
  validateLogisticsQuotationResponse,
} from '../../src/modules/providers/interfaces/logistics-quotation.validation';

export class MockLogisticsProviderAdapter implements LogisticsProvider {
  readonly name = 'mock-logistics';
  readonly runtimeMode = 'test-only' as const;

  static readonly UNAVAILABLE_TEST_LGA = 'TEST_UNAVAILABLE';

  private static readonly TEST_DELIVERY_FEE_MINOR = 250_000;

  private readonly bookings = new Map<string, string>();

  isAvailable(): Promise<boolean> {
    return Promise.resolve(true);
  }

  checkServiceability(
    request: CheckLogisticsServiceabilityRequest,
  ): Promise<CheckLogisticsServiceabilityResponse> {
    return Promise.resolve({
      serviceable:
        request.origin.countryCode === request.destination.countryCode,
      rawPayload: {
        provider: this.name,
        originCountry: request.origin.countryCode,
        destinationCountry: request.destination.countryCode,
      },
    });
  }

  quoteDelivery(
    request: LogisticsQuotationRequest,
  ): Promise<LogisticsQuotationResponse> {
    return Promise.resolve().then(() => {
      validateLogisticsQuotationRequest(request);

      let response: LogisticsQuotationResponse;
      if (
        request.origin.countryCode !== 'NG' ||
        request.destination.countryCode !== 'NG'
      ) {
        response = {
          status: 'UNAVAILABLE',
          providerIdentifier: this.name,
          reason: 'UNSUPPORTED_ROUTE',
          simulated: true,
        };
      } else if (
        request.destination.localGovernmentArea?.trim().toUpperCase() ===
        MockLogisticsProviderAdapter.UNAVAILABLE_TEST_LGA
      ) {
        response = {
          status: 'UNAVAILABLE',
          providerIdentifier: this.name,
          reason: 'TEST_SERVICE_UNAVAILABLE',
          simulated: true,
        };
      } else {
        response = {
          status: 'QUOTED',
          quotation: {
            providerIdentifier: this.name,
            quotationReference: this.mockQuotationReference(request),
            deliveryFeeMinor:
              MockLogisticsProviderAdapter.TEST_DELIVERY_FEE_MINOR,
            currency: request.currency,
            estimatedDeliveryDurationMinutes: 2_880,
            estimatedDeliveryDate: null,
            serviceType:
              request.requirements?.serviceType ?? 'SIMULATED_STANDARD',
            expiry: { status: 'NOT_PROVIDED' },
            simulated: true,
            metadata: {
              simulated: true,
              scenario: 'DETERMINISTIC_TEST_QUOTATION',
              pricingDisclaimer: 'SIMULATED_TEST_VALUE_NOT_A_MARKET_PRICE',
              originState: request.origin.stateProvince ?? null,
              destinationState: request.destination.stateProvince ?? null,
              requirements: request.requirements ?? {},
            },
          },
        };
      }

      validateLogisticsQuotationResponse(response, request.currency);
      return response;
    });
  }

  findOffices(
    request: FindLogisticsOfficesRequest,
  ): Promise<FindLogisticsOfficesResponse> {
    return Promise.resolve({
      offices: [],
      rawPayload: {
        provider: this.name,
        originCountry: request.origin.countryCode,
        destinationCountry: request.destination.countryCode,
        radiusKm: request.radiusKm ?? null,
      },
    });
  }

  trackShipment(
    request: import('../../src/modules/providers/interfaces/logistics-provider.interface').TrackLogisticsShipmentRequest,
  ): Promise<import('../../src/modules/providers/interfaces/logistics-provider.interface').TrackLogisticsShipmentResponse> {
    return Promise.resolve({
      status: 'IN_TRANSIT',
      events: [
        {
          providerEventId: `mock-${request.trackingReference}-in-transit`,
          status: 'IN_TRANSIT',
          providerStatus: 'SIMULATED_IN_TRANSIT',
          description: 'Simulated tracking update from the test-only logistics provider.',
          occurredAt: new Date().toISOString(),
          metadata: { simulated: true },
        },
      ],
      rawPayload: {
        provider: this.name,
        simulated: true,
        trackingReference: request.trackingReference,
      },
    });
  }

  bookShipment(
    request: BookLogisticsShipmentRequest,
  ): Promise<BookLogisticsShipmentResponse> {
    // Simulate provider-side idempotency for tests.
    const stableReference =
      this.bookings.get(request.idempotencyKey) ??
      `MOCK-${request.idempotencyKey}`;
    this.bookings.set(request.idempotencyKey, stableReference);

    return Promise.resolve({
      trackingReference: stableReference,
      rawPayload: {
        provider: this.name,
        selectedOfficeId: request.selectedOffice.providerOfficeId,
        originCountry: request.origin.countryCode,
        destinationCountry: request.destination.countryCode,
      },
    });
  }

  lookupBooking(
    request: LookupLogisticsBookingRequest,
  ): Promise<LookupLogisticsBookingResponse> {
    const trackingReference = this.bookings.get(request.idempotencyKey);

    if (!trackingReference) {
      return Promise.resolve({
        status: 'NOT_FOUND',
        rawPayload: { provider: this.name, simulated: true },
      });
    }

    return Promise.resolve({
      status: 'FOUND',
      trackingReference,
      rawPayload: {
        provider: this.name,
        simulated: true,
        idempotencyKey: request.idempotencyKey,
      },
    });
  }

  private mockQuotationReference(
    request: LogisticsQuotationRequest,
  ): string {
    const origin = this.routeLabel(request.origin);
    const destination = this.routeLabel(request.destination);
    return `MOCK-QUOTE-${origin}-${destination}`;
  }

  private routeLabel(location: LogisticsQuotationRequest['origin']): string {
    const state = location.stateProvince?.trim().toUpperCase() || 'UNSPECIFIED';
    const lga =
      location.localGovernmentArea?.trim().toUpperCase() || 'UNSPECIFIED';
    const safeState = state.replace(/[^A-Z0-9]+/g, '-');
    const safeLga = lga.replace(/[^A-Z0-9]+/g, '-');
    return `${location.countryCode}-${safeState}-${safeLga}`;
  }
}
