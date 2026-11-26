import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

@Injectable()
export class ProductVerificationService {
  async requireReverification(
    client: PoolClient,
    productId: string,
  ): Promise<boolean> {
    const result = await client.query<{ user_id: string }>(
      `UPDATE marketplace_products product
       SET status = 'SUBMITTED',
           enabled = false,
           review_note = NULL,
           reviewed_by = NULL,
           reviewed_at = NULL,
           updated_at = now()
       FROM marketplace_sellers seller
       WHERE product.id = $1
         AND seller.id = product.seller_id
         AND product.status IN ('APPROVED', 'LIVE')
       RETURNING seller.user_id`,
      [productId],
    );
    const seller = result.rows[0];
    if (!seller) {
      return false;
    }

    await client.query(
      `INSERT INTO notifications (user_id, channel, subject, body, data)
       VALUES ($1, 'IN_APP', $2, $3, $4::jsonb)`,
      [
        seller.user_id,
        'Product changes require verification',
        'A material change to your approved product has sent it back for Super Admin verification.',
        JSON.stringify({ productId, status: 'SUBMITTED' }),
      ],
    );
    return true;
  }
}
