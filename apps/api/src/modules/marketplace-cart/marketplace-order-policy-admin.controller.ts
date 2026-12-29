import { Body, Controller, Get, Patch } from '@nestjs/common';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/auth.decorators';
import type { AuthenticatedUser } from '../auth/auth.types';
import { MarketplaceCartService } from './marketplace-cart.service';

@Controller('admin/marketplace/order-policy')
@Roles('SUPER_ADMIN')
export class MarketplaceOrderPolicyAdminController {
  constructor(private readonly carts: MarketplaceCartService) {}

  @Get()
  getPolicy() {
    return this.carts.getMarketplaceOrderPolicy();
  }

  @Patch()
  updatePolicy(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    dto: {
      complaintWindowHours?: number;
      returnDispatchWorkingDays?: number;
    },
  ) {
    return this.carts.updateMarketplaceOrderPolicy(user.id, dto);
  }
}