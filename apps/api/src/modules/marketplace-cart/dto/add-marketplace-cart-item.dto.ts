import { Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class MarketplaceCartAttributeSelectionDto {
  @IsUUID()
  attributeId!: string;

  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  valueIds!: string[];
}

export class AddMarketplaceCartItemDto {
  @IsUUID()
  productId!: string;

  @IsOptional()
  @IsUUID()
  variantId?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  quantity!: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MarketplaceCartAttributeSelectionDto)
  productAttributeSelections?: MarketplaceCartAttributeSelectionDto[];
}