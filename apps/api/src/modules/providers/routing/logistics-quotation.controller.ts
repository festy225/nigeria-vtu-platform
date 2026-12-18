import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../../../common/auth/current-user.decorator';
import { Roles } from '../../../common/auth/auth.decorators';
import type { AuthenticatedUser } from '../../auth/auth.types';
import type { LogisticsQuotationsResult } from './logistics-provider-router.service';
import { LogisticsProviderRouterService } from './logistics-provider-router.service';
import { LogisticsQuotationLifecycleService } from './logistics-quotation-lifecycle.service';
import { CreateLogisticsQuotationDto } from './dto/create-logistics-quotation.dto';

@Controller('marketplace/logistics/quotations')
@Roles('CUSTOMER')
export class LogisticsQuotationController {
  constructor(
    private readonly router: LogisticsProviderRouterService,
    private readonly quotations: LogisticsQuotationLifecycleService,
  ) {}

  @Post()
  async requestQuotation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() request: CreateLogisticsQuotationDto,
  ) {
    const result = await this.router.getDeliveryQuotations(request, {
      customerId: user.id,
    });

    return this.toPublicQuotationResults(result);
  }

  @Get(':quotationId')
  getQuotation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('quotationId', ParseUUIDPipe) quotationId: string,
  ) {
    return this.quotations.getQuotation({
      quotationId,
      customerId: user.id,
    });
  }

  private toPublicQuotationResults(result: LogisticsQuotationsResult) {
    return {
      quotations: result.quotations.map((quote) => ({
        quotationId: quote.quotationId,
        providerName: quote.providerName,
        receivedAt: quote.receivedAt,
        createdAt: quote.createdAt,
        expiresAt: quote.expiresAt,
        providerExpiryProvided: quote.providerExpiryProvided,
        quotation: {
          ...quote.quotation,
          providerIdentifier: quote.providerName,
        },
      })),
      unavailableProviders: result.unavailableProviders.map((provider) => ({
        providerName: provider.providerName,
        status: provider.status,
        reason: provider.reason,
        simulated: provider.simulated,
      })),
    };
  }
}
