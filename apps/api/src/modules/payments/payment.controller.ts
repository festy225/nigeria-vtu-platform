import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  RawBodyRequest,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public, Roles } from '../../common/auth/auth.decorators';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import { FeatureGuard } from '../../common/features/feature.guard';
import { RequiresFeature } from '../../common/features/feature.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CreateMembershipPaymentDto } from './dto/create-membership-payment.dto';
import { CreateMarketplacePaymentDto } from './dto/create-marketplace-payment.dto';
import { FundWalletDto } from './dto/fund-wallet.dto';
import { PaymentService } from './payment.service';

@Controller('payments')
export class PaymentController {
  constructor(private readonly payments: PaymentService) {}

  @Post('fund')
  fund(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: FundWalletDto,
  ) {
    return this.payments.createFundingIntent(user.id, user.email, dto);
  }


  @Get('admin/testing/status')
  @Roles('SUPER_ADMIN')
  getTestPaymentSimulatorStatus() {
    return this.payments.getTestPaymentSimulatorStatus();
  }

  @Get('admin/testing/pending-seller-memberships')
  @Roles('SUPER_ADMIN')
  listPendingSellerMembershipPayments() {
    return this.payments.listPendingSellerMembershipPayments();
  }

  @Post('membership/:paymentId/test-confirm')
  @Roles('SUPER_ADMIN')
  simulateSellerMembershipPayment(
    @CurrentUser() user: { id: string },
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
  ) {
    return this.payments.simulateSellerMembershipPayment(
      paymentId,
      user.id,
    );
  }

  @Post('membership')
  createMembershipPayment(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMembershipPaymentDto,
  ) {
    return this.payments.createMembershipPaymentIntent(
      user.id,
      user.email,
      dto,
    );
  }

  @Get('membership/:paymentId/status')
  getMembershipPaymentStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('paymentId', new ParseUUIDPipe()) paymentId: string,
  ) {
    return this.payments.getMembershipPaymentStatus(user.id, paymentId);
  }
  @UseGuards(FeatureGuard)
  @RequiresFeature('MARKETPLACE_ENABLED')
  @Get('marketplace-orders/:orderId/status')
  getMarketplaceOrderPaymentStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.payments.getMarketplaceOrderPaymentStatus(user.id, orderId);
  }

  @UseGuards(FeatureGuard)
  @RequiresFeature('MARKETPLACE_ENABLED')
  @Get('marketplace-orders/:orderId/verify')
  verifyMarketplaceOrderPayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.payments.verifyMarketplaceOrderPayment(user.id, orderId);
  }

  @UseGuards(FeatureGuard)
  @RequiresFeature('MARKETPLACE_ENABLED')
  @Post('marketplace-orders/:orderId')
  createMarketplacePayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.payments.createMarketplacePaymentIntent(
      user.id,
      user.email,
      { orderId },
    );
  }

  @Public()
  @Post('callback')
  callback(
    @Body() payload: unknown,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Req() request: RawBodyRequest<Request>,
  ) {
    return this.payments.completeFromWebhook(payload, headers, request.rawBody);
  }
}
