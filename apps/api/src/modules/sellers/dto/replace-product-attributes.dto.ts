import { Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested, IsBoolean} from 'class-validator';

export class ProductAttributeSelectionDto {
  @IsUUID()
  attributeId!: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;
  @IsOptional()
  @IsBoolean()
  customerSelectable?: boolean;

  @IsOptional()
  @IsBoolean()
  customerSelectionRequired?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  valueIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  value?: string;
}

export class ReplaceProductAttributesDto {
  @IsArray()
  @ArrayUnique((selection: ProductAttributeSelectionDto) => selection.attributeId)
  @ValidateNested({ each: true })
  @Type(() => ProductAttributeSelectionDto)
  attributes!: ProductAttributeSelectionDto[];
}
