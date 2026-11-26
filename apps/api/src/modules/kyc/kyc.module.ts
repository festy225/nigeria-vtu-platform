import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ProvidersModule } from '../providers/providers.module';
import { KycProviderRouterService } from '../providers/routing/kyc-provider-router.service';
import { KycController } from './kyc.controller';
import { KycAdminTestingController } from './kyc-admin-testing.controller';
import { KycAdminController, KycSellerDocumentsController } from './kyc-documents.controller';
import { KycDocumentService } from './kyc-document.service';
import { KycService } from './kyc.service';

@Module({
  imports: [AuditModule, ProvidersModule],
  controllers: [
    KycController,
    KycAdminTestingController,
    KycAdminController,
    KycSellerDocumentsController,
  ],
  providers: [KycProviderRouterService, KycService, KycDocumentService],
  exports: [KycService],
})
export class KycModule {}
