import { Module } from '@nestjs/common';
import { FeatureGuard } from '../../common/features/feature.guard';
import { MarketplaceOrderModule } from '../marketplace-orders/marketplace-order.module';
import { ProvidersModule } from '../providers/providers.module';
import { MarketplaceCartController } from './marketplace-cart.controller';
import { MarketplaceOrderPolicyAdminController } from './marketplace-order-policy-admin.controller';
import { MarketplaceOrderCasesAdminController } from './marketplace-order-cases-admin.controller';
import { MarketplaceCartService } from './marketplace-cart.service';

@Module({
  imports: [MarketplaceOrderModule, ProvidersModule],
  controllers: [MarketplaceCartController, MarketplaceOrderPolicyAdminController, MarketplaceOrderCasesAdminController],
  providers: [MarketplaceCartService, FeatureGuard],
  exports: [MarketplaceCartService],
})
export class MarketplaceCartModule {}
