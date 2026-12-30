import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Client } = pg;
const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../../..');
const envCandidates = [
  resolve(repoRoot, '.env'),
  resolve(repoRoot, 'apps/api/.env'),
  resolve(repoRoot, 'apps/api/.env.local'),
  resolve(repoRoot, '.env.local')
];

for (const envFile of envCandidates) {
  try {
    const raw = await readFile(envFile, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const match = trimmed.match(/^export\s+([A-Za-z_][A-Za-z0-9_]*)=(.*)$/) ?? trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
      if (!match) continue;
      const [, key, value] = match;
      if (process.env[key] === undefined) {
        const parsedValue = value.trim();
        process.env[key] = parsedValue.replace(/^['"]|['"]$/g, '');
      }
    }
  } catch {
    // Ignore missing environment files; shell environment wins.
  }
}
const migrations = [
  '0001_initial_schema.sql',
  '0002_authentication.sql',
  '0003_wallet_operations.sql',
  '0005_feature_controls.sql',
  '0006_system_wallets.sql',
  '0007_payment_provider_initialization.sql',
  '0008_naivex_feature_controls.sql',
  '0009_add_seller_stores_feature.sql',
  '0010_marketplace_operating_regions.sql',
  '0011_provider_configuration_null_uniqueness.sql',
  '0012_add_provider_adapter_key.sql',
  '0013_provider_configuration_role_uniqueness.sql',
  '0014_marketplace_seller_foundation.sql',
  '0015_marketplace_seller_foundation_completion.sql',
  '0016_business_membership_programs.sql',
  '0017_payment_purpose_membership_program.sql',
  '0018_membership_payment_billing_period.sql',
  '0019_business_membership_entitlements.sql',
  '0020_business_membership_terms_acceptances.sql',
  '0021_add_kyc_service_code.sql',
  '0022_kyc_verifications.sql',
  '0023_marketplace_product_catalog.sql',
  '0024_marketplace_product_attributes.sql',
  '0025_marketplace_product_attribute_assignments.sql',
  '0026_marketplace_product_variants.sql',
  '0027_marketplace_variant_pricing.sql',
  '0028_marketplace_inventory.sql',
  '0029_marketplace_orders.sql',
  '0030_marketplace_simple_product_pricing.sql',
  '0031_marketplace_carts.sql',
  '0032_marketplace_checkout_reservations.sql',
  '0033_marketplace_payment_purpose.sql',
  '0034_marketplace_payment_associations.sql',
  '0035_marketplace_fulfillment_foundation.sql',
  '0036_marketplace_locations_foundation.sql',
  '0037_marketplace_fulfillment_office_selection.sql',
  '0038_marketplace_fulfillment_tracking.sql',
  '0039_marketplace_fulfillment_booking_recovery.sql',
  '0040_marketplace_order_delivery_address.sql',
  '0041_provider_primary_route_uniqueness.sql',
  '0042_marketplace_payment_recovery_claims.sql',
  '0043_marketplace_fulfillment_order_seller_uniqueness.sql',
  '0044_marketplace_fulfillment_booking_recovery_claims.sql',
  '0045_finance_currency_exchange_rates.sql',
  '0046_finance_general_ledger.sql',
  '0047_marketplace_default_categories.sql',

  '0048_marketplace_product_images.sql',
  '0049_admin_fee_configuration.sql',
  '0050_marketplace_product_media.sql',
  '0051_provider_secrets_vault.sql',
  '0052_wholesaler_role_code.sql',
  '0053_wholesaler_role.sql',
  '0054_membership_configuration_metadata.sql',
  '0055_seller_distributor_role_codes.sql',
  '0056_seller_distributor_roles.sql',
  '0057_distributor_membership_program.sql',
  '0058_seller_application_profile_and_documents.sql',
  '0059_allow_incomplete_seller_drafts.sql',
  '0060_seller_kyc_documents_and_details.sql',
  '0061_marketplace_product_verification.sql',
  '0062_marketplace_product_attribute_configuration.sql',
  '0063_marketplace_variant_configuration.sql',
  '0064_chimzo_fashion_attribute_configuration.sql',
  '0065_chimzo_marketplace_category_expansion.sql',
  '0066_logistics_quotation_lifecycle.sql',
  '0067_logistics_quotation_order_integrity.sql',
  '0068_logistics_checkout_and_management.sql',
  '0069_customer_product_attribute_selections.sql',
  '0070_product_attribute_customer_selection.sql',
  '0071_marketplace_seller_order_management.sql',
  '0072_marketplace_customer_order_actions.sql',
  '0073_marketplace_product_warranty_configuration.sql',
  '0074_chimzo_electronics_appliances_category_expansion.sql',
  '0075_chimzo_home_living_category_expansion.sql',
  '0076_chimzo_fashion_category_expansion.sql',
  '0077_chimzo_solar_power_category_expansion.sql',
  '0078_chimzo_smart_home_security_category_expansion.sql',
  '0079_chimzo_grocery_essentials_category_expansion.sql',

  '0080_chimzo_phones_accessories_category_expansion.sql',
  '0081_chimzo_footwear_category_expansion.sql',
  '0082_chimzo_sports_fitness_taxonomy_restructure.sql',
  '0083_chimzo_sports_fitness_category_cleanup.sql',
  '0084_chimzo_fashion_bags_accessories_consolidation.sql',
  '0085_product_attribute_assignment_required_status.sql',
];

const migrationsDirectory = resolve(repoRoot, 'database/migrations');
const client = new Client({
  connectionString: process.env.DATABASE_URL,
  host: process.env.DATABASE_HOST,
  port: process.env.DATABASE_PORT ? Number(process.env.DATABASE_PORT) : undefined,
  database: process.env.DATABASE_NAME,
  user: process.env.DATABASE_USER,
  password: process.env.DATABASE_PASSWORD,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined
});

try {
  await client.connect();
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version varchar(255) PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  for (const migration of migrations) {
    const applied = await client.query('SELECT 1 FROM schema_migrations WHERE version = $1', [migration]);
    if (applied.rowCount) {
      console.log(`Skipping ${migration} (already applied)`);
      continue;
  }

    const sql = (await readFile(join(migrationsDirectory, migration), 'utf8'))
      .replace(/^\uFEFF/, '');
    console.log(`Applying ${migration}`);
    await client.query('BEGIN');
    try {
      if (migration === '0045_finance_currency_exchange_rates.sql') {
        const statements = sql
          .split(/;\s*(?:\r?\n|$)/)
          .map((statement) => statement.trim())
          .filter(Boolean);

        if (statements.length !== 5) {
          throw new Error(
            'Expected 5 SQL statements in ' + migration +
            ', found ' + statements.length + '.',
          );
        }

        for (const statement of statements) {
          await client.query(statement);
        }
      } else if (migration === '0051_provider_secrets_vault.sql') {
        const statements = sql
          .split(/;\s*(?:\r?\n|$)/)
          .map((statement) => statement.trim())
          .filter(Boolean);

        if (statements.length !== 2) {
          throw new Error(
            'Expected 2 SQL statements in ' + migration +
            ', found ' + statements.length + '.',
          );
        }

        for (const statement of statements) {
          await client.query(statement);
        }
      } else {
        await client.query(sql);
      }
      await client.query('INSERT INTO schema_migrations(version) VALUES ($1)', [migration]);
      await client.query('COMMIT');
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Migration rollback failed; preserving original migration error:', rollbackError);
      }
      throw error;
    }
  }

  console.log('Database migrations complete.');
} catch (error) {
  console.error('Database migration failed:', error);
  process.exitCode = 1;
} finally {
  await client.end();
}
