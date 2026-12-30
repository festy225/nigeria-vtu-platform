import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { MARKETPLACE_PRODUCT_ATTRIBUTE_TYPES } from '../marketplace-attribute.types';

export class CreateMarketplaceAttributeDto {
  @IsString()
  @Length(1, 120)
  @Matches(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/)
  code!: string;

  @IsString()
  @Length(1, 160)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsEnum(MARKETPLACE_PRODUCT_ATTRIBUTE_TYPES)
  attributeType!: (typeof MARKETPLACE_PRODUCT_ATTRIBUTE_TYPES)[number];

  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @IsOptional()
  @IsBoolean()
  requiredLocked?: boolean;

  @IsOptional()
  @IsBoolean()
  variantDefining?: boolean;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}
