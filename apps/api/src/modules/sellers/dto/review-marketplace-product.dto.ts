import {
  IsIn,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export type MarketplaceProductModerationDecision =
  | 'START_REVIEW'
  | 'APPROVE'
  | 'PUBLISH'
  | 'REJECT'
  | 'SUSPEND';

export class ReviewMarketplaceProductDto {
  @IsIn(['START_REVIEW', 'APPROVE', 'PUBLISH', 'REJECT', 'SUSPEND'])
  decision!: MarketplaceProductModerationDecision;

  @ValidateIf((dto: ReviewMarketplaceProductDto) => dto.decision === 'REJECT')
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(1000)
  reviewNote?: string;
}
