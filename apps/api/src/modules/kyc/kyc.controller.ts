import { Body, Controller, Get, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { KycDetailsDto } from './kyc.dto';
import { KycService } from './kyc.service';

@Controller('sellers/kyc')
export class KycController {
  constructor(private readonly kyc: KycService) {}

  @Post('application')
  async initiate(@CurrentUser() user: AuthenticatedUser) {
    const verification = await this.kyc.startForApprovedSeller(user.id);
    return this.toSellerResponse(verification);
  }

  @Get('application')
  async getStatus(@CurrentUser() user: AuthenticatedUser) {
    const verification = await this.kyc.getForAuthenticatedUser(user.id);
    return this.toSellerResponse(verification);
  }

  @Get('details')
  getDetails(@CurrentUser() user: AuthenticatedUser) {
    return this.kyc.getDetailsForAuthenticatedUser(user.id);
  }

  @Post('details')
  saveDetails(
    @CurrentUser() user: AuthenticatedUser,
    @Body() details: KycDetailsDto,
  ) {
    return this.kyc.saveDetailsForAuthenticatedUser(user.id, details);
  }

  @Post('submit')
  async submitForReview(@CurrentUser() user: AuthenticatedUser) {
    const verification = await this.kyc.submitForReview(user.id);
    return this.toSellerResponse(verification);
  }

  private toSellerResponse(verification: {
    id: string;
    status: string;
    submittedAt: Date | null;
    verifiedAt: Date | null;
    reviewerNote: string | null;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: verification.id,
      status: verification.status,
      submittedAt: verification.submittedAt,
      verifiedAt: verification.verifiedAt,
      reviewerNote: verification.reviewerNote,
      createdAt: verification.createdAt,
      updatedAt: verification.updatedAt,
    };
  }
}
