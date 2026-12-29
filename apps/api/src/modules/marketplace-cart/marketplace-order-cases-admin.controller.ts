import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/auth.decorators';
import type { AuthenticatedUser } from '../auth/auth.types';
import { MarketplaceCartService } from './marketplace-cart.service';

@Controller('admin/marketplace/order-cases')
@Roles('SUPER_ADMIN')
export class MarketplaceOrderCasesAdminController {
  constructor(private readonly carts: MarketplaceCartService) {}

  @Get()
  listCases(@Query('status') status?: string) {
    return this.carts.listMarketplaceCustomerFulfillmentCases(status);
  }

  @Get(':caseId')
  getCase(@Param('caseId') caseId: string) {
    return this.carts.getMarketplaceCustomerFulfillmentCase(caseId);
  }

  @Patch(':caseId/status')
  updateCaseStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('caseId') caseId: string,
    @Body() dto: { status?: string; note?: string },
  ) {
    return this.carts.updateMarketplaceCustomerFulfillmentCase(
      user.id,
      caseId,
      dto,
    );
  }
}