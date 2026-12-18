import { IsUUID } from 'class-validator';

export class RequestMarketplaceDeliveryQuotationsDto {
  @IsUUID()
  customerAddressId!: string;
}
