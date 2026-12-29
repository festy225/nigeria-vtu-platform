import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/auth.decorators';
import { FeatureGuard } from '../../common/features/feature.guard';
import { RequiresFeature } from '../../common/features/feature.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { AddMarketplaceCartItemDto } from './dto/add-marketplace-cart-item.dto';
import { CheckoutMarketplaceCartDto } from './dto/checkout-marketplace-cart.dto';
import { RequestMarketplaceDeliveryQuotationsDto } from './dto/request-marketplace-delivery-quotations.dto';
import { UpdateMarketplaceCartItemDto } from './dto/update-marketplace-cart-item.dto';
import { MarketplaceCartService } from './marketplace-cart.service';

@Controller('marketplace/cart')
@UseGuards(FeatureGuard)
@RequiresFeature('MARKETPLACE_ENABLED')
export class MarketplaceCartController {
  constructor(private readonly carts: MarketplaceCartService) {}

  @Get('orders')
  getCustomerOrders(@CurrentUser() user: AuthenticatedUser) {
    return this.carts.getCustomerOrders(user.id);
  }

  @Get('orders/:orderId')
  getCustomerOrderDetails(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.carts.getCustomerOrderDetails(user.id, orderId);
  }

  @Post('orders/:orderId/fulfillments/:fulfillmentId/confirm-receipt')
  confirmFulfillmentReceipt(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Param('fulfillmentId', new ParseUUIDPipe()) fulfillmentId: string,
  ) {
    return this.carts.confirmCustomerFulfillmentReceipt(
      user.id,
      orderId,
      fulfillmentId,
    );
  }

  @Post('orders/:orderId/fulfillments/:fulfillmentId/cases')
  createFulfillmentCase(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Param('fulfillmentId', new ParseUUIDPipe()) fulfillmentId: string,
    @Body()
    dto: {
      reason: string;
      description: string;
      returnRequested: boolean;
    },
  ) {
    return this.carts.createCustomerFulfillmentCase(
      user.id,
      orderId,
      fulfillmentId,
      dto,
    );
  }
  @Get()
  getCart(@CurrentUser() user: AuthenticatedUser) {
    return this.carts.getCart(user.id);
  }

  @Post('checkout')
  checkout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CheckoutMarketplaceCartDto,
  ) {
    return this.carts.checkout(
      user.id,
      dto.customerAddressId,
      dto.quotationSelections,
    );
  }

  @Post('delivery-quotations')
  @Roles('CUSTOMER')
  requestDeliveryQuotations(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RequestMarketplaceDeliveryQuotationsDto,
  ) {
    return this.carts.getDeliveryQuotations(
      user.id,
      dto.customerAddressId,
    );
  }

  @Post('items')
  addItem(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddMarketplaceCartItemDto,
  ) {
    return this.carts.addItem(user.id, dto);
  }

  @Patch('items/:itemId')
  updateItemQuantity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body() dto: UpdateMarketplaceCartItemDto,
  ) {
    return this.carts.updateItemQuantity(user.id, itemId, dto.quantity);
  }

  @Delete('items/:itemId')
  removeItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
  ) {
    return this.carts.removeItem(user.id, itemId);
  }

  @Delete('items')
  clearCart(@CurrentUser() user: AuthenticatedUser) {
    return this.carts.clearCart(user.id);
  }
}
