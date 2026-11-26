import {
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

export class KycDetailsDto {
  @IsString()
  @Length(2, 200)
  @Matches(/\S/)
  legalName!: string;

  @IsString()
  @Length(2, 80)
  @Matches(/\S/)
  identityDocumentType!: string;

  @IsString()
  @Length(5, 500)
  @Matches(/\S/)
  addressLine!: string;

  @IsString()
  @Length(1, 120)
  @Matches(/\S/)
  city!: string;

  @IsString()
  @Length(1, 120)
  @Matches(/\S/)
  stateProvince!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  postalCode?: string;

  @IsString()
  @Length(2, 3)
  countryCode!: string;
}

export type KycDocumentType =
  | 'IDENTITY_DOCUMENT'
  | 'ADDRESS_PROOF'
  | 'BUSINESS_PROOF'
  | 'CAC_CERTIFICATE';

export class KycDocumentReviewDto {
  @IsIn(['ACCEPTED', 'REJECTED'])
  decision!: 'ACCEPTED' | 'REJECTED';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class KycAdminStatusDto {
  @IsIn(['IN_REVIEW', 'VERIFIED', 'REJECTED', 'MORE_INFORMATION_REQUIRED'])
  status!: 'IN_REVIEW' | 'VERIFIED' | 'REJECTED' | 'MORE_INFORMATION_REQUIRED';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
