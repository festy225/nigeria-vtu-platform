import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/auth.decorators';
import type { AuthenticatedUser } from '../auth/auth.types';
import { KycAdminStatusDto, KycDocumentReviewDto, KycDocumentType } from './kyc.dto';
import { KycDocumentService } from './kyc-document.service';
import { KycService } from './kyc.service';

@Controller('sellers/kyc/application')
export class KycSellerDocumentsController {
  constructor(private readonly documents: KycDocumentService) {}

  @Get('documents')
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.documents.listForUser(user.id);
  }

  @Post('documents')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    }),
  )
  upload(
    @CurrentUser() user: AuthenticatedUser,
    @Body('documentType') documentType: KycDocumentType,
    @UploadedFile() file: Express.Multer.File,
    @Req() request: Request,
  ) {
    return this.documents.upload(user.id, documentType, file, {
      ipAddress: request.ip,
      userAgent: request.get('user-agent') ?? undefined,
    });
  }

}

@Controller('admin/kyc')
@Roles('SUPER_ADMIN')
export class KycAdminController {
  constructor(
    private readonly kyc: KycService,
    private readonly documents: KycDocumentService,
  ) {}

  @Get()
  listApplications() {
    return this.kyc.listForAdmin();
  }

  @Get(':verificationId/documents')
  listDocuments(
    @Param('verificationId', new ParseUUIDPipe()) verificationId: string,
  ) {
    return this.documents.listForAdmin(verificationId);
  }

  @Get(':verificationId/audit')
  getAuditHistory(
    @Param('verificationId', new ParseUUIDPipe()) verificationId: string,
  ) {
    return this.kyc.getAdminAuditHistory(verificationId);
  }

  @Get(':verificationId/documents/:documentId/download')
  async downloadDocument(
    @Param('verificationId', new ParseUUIDPipe()) verificationId: string,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @CurrentUser() reviewer: AuthenticatedUser,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.documents.downloadForAdmin(
      verificationId,
      documentId,
      reviewer.id,
      {
        ipAddress: request.ip,
        userAgent: request.get('user-agent') ?? undefined,
      },
    );
    response.setHeader('Content-Type', result.mimeType);
    response.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(result.filename)}`,
    );
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(result.bytes);
  }

  @Patch(':verificationId/documents/:documentId/review')
  reviewDocument(
    @Param('verificationId', new ParseUUIDPipe()) verificationId: string,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @CurrentUser() reviewer: AuthenticatedUser,
    @Body() body: KycDocumentReviewDto,
    @Req() request: Request,
  ) {
    return this.documents.review(
      verificationId,
      documentId,
      reviewer.id,
      body.decision,
      body.note,
      {
        ipAddress: request.ip,
        userAgent: request.get('user-agent') ?? undefined,
      },
    );
  }

  @Patch(':verificationId/status')
  updateStatus(
    @Param('verificationId', new ParseUUIDPipe()) verificationId: string,
    @CurrentUser() reviewer: AuthenticatedUser,
    @Body() body: KycAdminStatusDto,
  ) {
    return this.kyc.setAdminReviewStatus(
      verificationId,
      body.status,
      reviewer.id,
      body.note,
    );
  }
}
