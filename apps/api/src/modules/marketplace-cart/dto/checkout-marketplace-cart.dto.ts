import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export class MarketplaceDeliveryQuoteSelectionDto {
  @IsUUID()
  sellerId!: string;

  @IsUUID()
  quotationId!: string;
}

export class CheckoutMarketplaceCartDto {
  @IsUUID()
  customerAddressId!: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => MarketplaceDeliveryQuoteSelectionDto)
  quotationSelections?: MarketplaceDeliveryQuoteSelectionDto[];
}
