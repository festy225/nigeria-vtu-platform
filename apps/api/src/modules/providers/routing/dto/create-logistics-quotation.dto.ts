import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import type { CurrencyCode } from '@nigeria-vtu-platform/shared';

export class LogisticsQuotationLocationDto {
  @IsString()
  @MaxLength(250)
  addressLine1!: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  addressLine2?: string | null;

  @IsString()
  @MaxLength(120)
  city!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  stateProvince?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  localGovernmentArea?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  postalCode?: string | null;

  @IsString()
  @Matches(/^[A-Z]{2}$/)
  countryCode!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-180)
  @Max(180)
  longitude?: number | null;
}

export class LogisticsQuotationPackageDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(Number.MIN_VALUE)
  weightKg?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(Number.MIN_VALUE)
  lengthCm?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(Number.MIN_VALUE)
  widthCm?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(Number.MIN_VALUE)
  heightCm?: number | null;
}

export class LogisticsQuotationRequirementsDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  serviceType?: string | null;

  @IsOptional()
  @IsBoolean()
  signatureRequired?: boolean;

  @IsOptional()
  @IsBoolean()
  fragile?: boolean;

  @IsOptional()
  @IsBoolean()
  insuranceRequired?: boolean;
}

export class CreateLogisticsQuotationDto {
  @ValidateNested()
  @Type(() => LogisticsQuotationLocationDto)
  origin!: LogisticsQuotationLocationDto;

  @ValidateNested()
  @Type(() => LogisticsQuotationLocationDto)
  destination!: LogisticsQuotationLocationDto;

  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => LogisticsQuotationPackageDto)
  packages!: LogisticsQuotationPackageDto[];

  @IsIn(['NGN', 'USD'])
  currency!: CurrencyCode;

  @IsOptional()
  @ValidateNested()
  @Type(() => LogisticsQuotationRequirementsDto)
  requirements?: LogisticsQuotationRequirementsDto;
}

export class ConsumeLogisticsQuotationDto {
  @IsUUID()
  orderId!: string;
}
