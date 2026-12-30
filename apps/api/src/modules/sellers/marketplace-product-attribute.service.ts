import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { AuditService } from '../audit/audit.service';
import { ProductVerificationService } from './product-verification.service';
import type { ReplaceProductAttributesDto } from './dto/replace-product-attributes.dto';
import type { MarketplaceProductAttributeType } from './marketplace-attribute.types';

interface OwnedProductRow {
  id: string;
  category_id: string;
  seller_id: string;
}

interface SelectedAttributeRow {
  id: string;
  code: string;
  name: string;
  attribute_type: MarketplaceProductAttributeType;
  variant_defining: boolean;
  required: boolean;
  required_locked: boolean;
  enabled: boolean;
}

interface SelectedValueRow {
  id: string;
  attribute_id: string;
  code: string;
  value: string;
  enabled: boolean;
}

export interface ProductAttributeAssignment {
  attributeId: string;
  code: string;
  name: string;
  attributeType: 'SELECT' | 'MULTI_SELECT' | 'TEXT' | 'NUMBER' | 'BOOLEAN';
  required: boolean;
  requiredLocked: boolean;
  variantDefining: boolean;
  customerSelectable: boolean;
  customerSelectionRequired: boolean;
  textValue?: string | null;
  values: Array<{
    id: string;
    code: string;
    value: string;
  }>;
}

@Injectable()
export class MarketplaceProductAttributeService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly verification: ProductVerificationService,
  ) {}

  async getAssignments(
    userId: string,
    productId: string,
  ): Promise<ProductAttributeAssignment[]> {
    await this.requireOwnedProduct(
      (query, values) => this.database.query<OwnedProductRow>(query, values),
      userId,
      productId,
    );

    return this.listAssignments(productId, false);
  }

  async getPublicAssignments(
    productId: string,
  ): Promise<ProductAttributeAssignment[]> {
    return this.listAssignments(productId, true);
  }

  private async listAssignments(
    productId: string,
    enabledOnly: boolean,
  ): Promise<ProductAttributeAssignment[]> {
    const result = await this.database.query<{
      attribute_id: string;
      attribute_code: string;
      attribute_name: string;
      attribute_type: 'SELECT' | 'MULTI_SELECT' | 'TEXT' | 'NUMBER' | 'BOOLEAN';
      required_locked: boolean;
      required: boolean;
      variant_defining: boolean;
      customer_selectable: boolean;
      customer_selection_required: boolean;
      text_value: string | null;
      value_id: string | null;
      value_code: string | null;
      value: string | null;
    }>(
      `SELECT assignment.attribute_id,
              attribute.code AS attribute_code,
              attribute.name AS attribute_name,
              attribute.attribute_type,
              assignment.required,
              attribute.required_locked,
              attribute.variant_defining,
              assignment.customer_selectable,
              assignment.customer_selection_required,
              assignment.text_value,
              selected_value.attribute_value_id AS value_id,
              attribute_value.code AS value_code,
              attribute_value.value
       FROM marketplace_product_attribute_assignments assignment
       JOIN marketplace_product_attributes attribute
         ON attribute.id = assignment.attribute_id
       LEFT JOIN marketplace_product_attribute_assignment_values selected_value
         ON selected_value.product_id = assignment.product_id
        AND selected_value.attribute_id = assignment.attribute_id
       LEFT JOIN marketplace_product_attribute_values attribute_value
         ON attribute_value.id = selected_value.attribute_value_id
        AND attribute_value.attribute_id = assignment.attribute_id
        AND (NOT $2::boolean OR attribute_value.enabled = true)
       WHERE assignment.product_id = $1
         AND (NOT $2::boolean OR attribute.enabled = true)
       ORDER BY attribute.sort_order, attribute.name, attribute.id,
                attribute_value.sort_order, attribute_value.value,
                attribute_value.id`,
      [productId, enabledOnly],
    );

    const assignments = new Map<string, ProductAttributeAssignment>();

    for (const row of result.rows) {
      let assignment = assignments.get(row.attribute_id);

      if (!assignment) {
        assignment = {
          attributeId: row.attribute_id,
          code: row.attribute_code,
          name: row.attribute_name,
          attributeType: row.attribute_type,
          required: row.required,
          requiredLocked: row.required_locked,
          variantDefining: row.variant_defining,
          customerSelectable: row.customer_selectable,
          customerSelectionRequired: row.customer_selection_required,
          textValue: row.text_value,
          values: [],
        };
        assignments.set(row.attribute_id, assignment);
      }

      if (row.value_id && row.value_code && row.value !== null) {
        assignment.values.push({
          id: row.value_id,
          code: row.value_code,
          value: row.value,
        });
      }
    }

    return Array.from(assignments.values());
  }
  async replaceAssignments(
    userId: string,
    productId: string,
    dto: ReplaceProductAttributesDto,
  ): Promise<ProductAttributeAssignment[]> {
    this.validateSelections(dto);

    return this.database.withTransaction(async (client) => {
      await client.query(
        'LOCK TABLE marketplace_product_attributes, marketplace_product_attribute_values IN SHARE MODE',
      );
      const product = await this.requireOwnedProduct(
        (query, values) => client.query<OwnedProductRow>(query, values),
        userId,
        productId,
        true,
      );
      await this.requireEnabledCategory(client, product.category_id);

      const attributeIds = dto.attributes.map((selection) => selection.attributeId);
      const valueIds = dto.attributes.flatMap((selection) => selection.valueIds ?? []);
      const attributes = await this.lockAndValidateAttributes(
        client,
        product.category_id,
        attributeIds,
      );
      const values = await this.lockAndValidateValues(
        client,
        dto.attributes,
        valueIds,
      );
      const before = await this.readAssignmentIds(client, productId);
      this.validateAttributeSelections(attributes, dto.attributes, before);

      // Identify attributes that existing variants depend on.
      const variantAttributeResult = await client.query<{
        attribute_id: string;
      }>(
        `SELECT DISTINCT attribute_id
         FROM marketplace_product_variant_attribute_values
         WHERE product_id = $1`,
        [productId],
      );

      const variantAttributeIds = new Set(
        variantAttributeResult.rows.map((row) => row.attribute_id),
      );

      // Previously assigned disabled values may remain on variant-linked
      // attributes, but disabled values cannot be newly selected.
      const preservedVariantValueIds = new Set(
        before
          .filter((assignment) => variantAttributeIds.has(assignment.attributeId))
          .flatMap((assignment) => assignment.valueIds),
      );
      const selectedValueById = new Map(
        values.map((value) => [value.id, value]),
      );
      for (const selection of dto.attributes) {
        for (const valueId of selection.valueIds ?? []) {
          const value = selectedValueById.get(valueId);
          if (
            !value ||
            !value.enabled && !preservedVariantValueIds.has(valueId)
          ) {
            throw new BadRequestException(
              'Every selected value must be enabled unless it is already assigned to an existing variant',
            );
          }
        }
      }

      const beforeByAttribute = new Map(
        before.map((assignment) => [assignment.attributeId, assignment]),
      );
      const incomingByAttribute = new Map(
        dto.attributes.map((selection) => [selection.attributeId, selection]),
      );

      // Reject changes to attributes used by existing variants.
      for (const attributeId of variantAttributeIds) {
        const existing = beforeByAttribute.get(attributeId);
        const incoming = incomingByAttribute.get(attributeId);

        const existingValueIds = [...(existing?.valueIds ?? [])].sort();
        const incomingValueIds = [...(incoming?.valueIds ?? [])].sort();

        const existingText = existing?.textValue?.trim() || null;
        const incomingText = incoming?.value?.trim() || null;

        if (
          !existing ||
          !incoming ||
          existingValueIds.some((valueId) => !incomingValueIds.includes(valueId)) ||
          existingText !== incomingText
        ) {
          throw new BadRequestException(
            'An attribute used by existing product variants cannot be changed or removed. Remove the affected variants first.',
          );
        }
      }

      // Keep variant-linked assignments and all assignments in the request.
      const keepAttributeIds = Array.from(new Set([
        ...variantAttributeIds,
        ...dto.attributes.map((selection) => selection.attributeId),
      ]));

      const lockedRemoval = await client.query<{ name: string }>(
        `SELECT attribute.name
         FROM marketplace_product_attribute_assignments assignment
         JOIN marketplace_product_attributes attribute
           ON attribute.id = assignment.attribute_id
         WHERE assignment.product_id = $1
           AND NOT (assignment.attribute_id = ANY($2::uuid[]))
           AND attribute.required_locked = true
         FOR UPDATE OF assignment`,
        [productId, keepAttributeIds],
      );

      if (lockedRemoval.rows.length) {
        throw new BadRequestException(
          `These administrator-locked attributes cannot be removed: ${lockedRemoval.rows.map((row) => row.name).join(', ')}`,
        );
      }

      // Every enabled, administrator-locked category attribute must be
      // retained, even when it was locked after this product was created.
      // Variant-linked attributes are already included in keepAttributeIds.
      const missingLockedAttributes = await client.query<{ id: string; name: string }>(
        `SELECT id, name
         FROM marketplace_product_attributes
         WHERE category_id = $1
           AND enabled = true
           AND required_locked = true
           AND NOT (id = ANY($2::uuid[]))
         FOR SHARE`,
        [product.category_id, keepAttributeIds],
      );

      if (missingLockedAttributes.rows.length) {
        throw new BadRequestException(
          `These administrator-locked attributes must be assigned to this product: ${missingLockedAttributes.rows.map((row) => row.name).join(', ')}`,
        );
      }

      await client.query(
        `DELETE FROM marketplace_product_attribute_assignments
         WHERE product_id = $1
           AND NOT (attribute_id = ANY($2::uuid[]))`,
        [productId, keepAttributeIds],
      );

      // Variant-linked assignments are immutable for existing selections,
      // but sellers may add further enabled values without replacing them.
      for (const attribute of attributes) {
        const selection = incomingByAttribute.get(attribute.id);

        if (variantAttributeIds.has(attribute.id)) {
          const existing = beforeByAttribute.get(attribute.id);
          const required = attribute.required_locked
            ? true
            : selection?.required ?? existing?.required ?? attribute.required;

          await client.query(
            `UPDATE marketplace_product_attribute_assignments
             SET required = $3
             WHERE product_id = $1 AND attribute_id = $2`,
            [productId, attribute.id, required],
          );

          for (const value of values.filter(
            (selectedValue) => selectedValue.attribute_id === attribute.id,
          )) {
            await client.query(
              `INSERT INTO marketplace_product_attribute_assignment_values (
                 product_id, attribute_id, attribute_value_id
               )
               VALUES ($1, $2, $3)
               ON CONFLICT (product_id, attribute_id, attribute_value_id)
               DO NOTHING`,
              [productId, attribute.id, value.id],
            );
          }
          continue;
        }

        const supportsCustomerSelection =
          !attribute.variant_defining &&
          ['SELECT', 'MULTI_SELECT'].includes(attribute.attribute_type);

        const customerSelectable =
          supportsCustomerSelection && (selection?.customerSelectable ?? false);

        const customerSelectionRequired =
          customerSelectable && (selection?.customerSelectionRequired ?? false);

        const existing = beforeByAttribute.get(attribute.id);
        const required = attribute.required_locked
          ? true
          : selection?.required ?? existing?.required ?? attribute.required;

        await client.query(
          `INSERT INTO marketplace_product_attribute_assignments (
             product_id, category_id, attribute_id, text_value,
             customer_selectable, customer_selection_required, required
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (product_id, attribute_id)
           DO UPDATE SET
             text_value = EXCLUDED.text_value,
             customer_selectable = EXCLUDED.customer_selectable,
             customer_selection_required = EXCLUDED.customer_selection_required,
             required = EXCLUDED.required`,
          [
            productId,
            product.category_id,
            attribute.id,
            selection?.value?.trim() || null,
            customerSelectable,
            customerSelectionRequired,
            required,
          ],
        );

        await client.query(
          `DELETE FROM marketplace_product_attribute_assignment_values
           WHERE product_id = $1 AND attribute_id = $2`,
          [productId, attribute.id],
        );

        for (const value of values.filter(
          (selectedValue) => selectedValue.attribute_id === attribute.id,
        )) {
          await client.query(
            `INSERT INTO marketplace_product_attribute_assignment_values (
               product_id, attribute_id, attribute_value_id
             )
             VALUES ($1, $2, $3)`,
            [productId, attribute.id, value.id],
          );
        }
      }

      // Audit the actual persisted state, including preserved variant attributes.
      const after = await this.readAssignmentIds(client, productId);
      const sortAssignments = (
        assignments: Array<{
          attributeId: string;
          valueIds: string[];
          textValue?: string | null;
          required: boolean;
        }>,
      ) => assignments
        .map((assignment) => ({
          attributeId: assignment.attributeId,
          valueIds: [...assignment.valueIds].sort(),
          textValue: assignment.textValue?.trim() || null,
          required: assignment.required,
        }))
        .sort((left, right) => left.attributeId.localeCompare(right.attributeId));
      if (
        JSON.stringify(sortAssignments(before)) !==
        JSON.stringify(sortAssignments(after))
      ) {
        await this.verification.requireReverification(client, productId);
      }
      await this.audit.record(
        {
          actorId: userId,
          action: 'MARKETPLACE_PRODUCT_ATTRIBUTES_REPLACED',
          resourceType: 'MARKETPLACE_PRODUCT',
          resourceId: productId,
          beforeData: before,
          afterData: after,
        },
        client,
      );
      return this.getAssignmentsInTransaction(client, productId);
    });
  }

  async removeAssignment(
    userId: string,
    productId: string,
    attributeId: string,
  ): Promise<void> {
    await this.database.withTransaction(async (client) => {
      await this.requireOwnedProduct(
        (query, values) => client.query<OwnedProductRow>(query, values),
        userId,
        productId,
        true,
      );
      const current = await client.query<{
        attribute_id: string;
        required_locked: boolean;
      }>(
        `SELECT assignment.attribute_id, attribute.required_locked
         FROM marketplace_product_attribute_assignments assignment
         JOIN marketplace_product_attributes attribute
           ON attribute.id = assignment.attribute_id
         WHERE assignment.product_id = $1 AND assignment.attribute_id = $2
         FOR UPDATE OF assignment, attribute`,
        [productId, attributeId],
      );
      if (!current.rows[0]) {
        throw new NotFoundException('Product attribute assignment not found');
      }

      if (current.rows[0].required_locked) {
        throw new BadRequestException(
          'This attribute is locked by the administrator and cannot be removed',
        );
      }

      const variantUsage = await client.query<{ used: boolean }>(
        `SELECT EXISTS (
           SELECT 1
           FROM marketplace_product_variant_attribute_values
           WHERE product_id = $1 AND attribute_id = $2
         ) AS used`,
        [productId, attributeId],
      );
      if (variantUsage.rows[0]?.used) {
        throw new ConflictException(
          'An attribute used by existing product variants cannot be removed. Remove or update the affected variants first.',
        );
      }

      await client.query(
        `DELETE FROM marketplace_product_attribute_assignments
         WHERE product_id = $1 AND attribute_id = $2`,
        [productId, attributeId],
      );
      await this.verification.requireReverification(client, productId);
      await this.audit.record(
        {
          actorId: userId,
          action: 'MARKETPLACE_PRODUCT_ATTRIBUTE_REMOVED',
          resourceType: 'MARKETPLACE_PRODUCT',
          resourceId: productId,
          beforeData: { attributeId },
          afterData: null,
        },
        client,
      );
    });
  }

  private async requireOwnedProduct(
    query: (
      statement: string,
      values?: unknown[],
    ) => Promise<{ rows: OwnedProductRow[] }>,
    userId: string,
    productId: string,
    lock = false,
  ): Promise<OwnedProductRow> {
    const result = await query(
      `SELECT product.id, product.category_id, product.seller_id
       FROM marketplace_products product
       JOIN marketplace_sellers seller ON seller.id = product.seller_id
       WHERE seller.user_id = $1
         AND product.id = $2
         AND seller.onboarding_status = 'APPROVED'
         AND seller.kyc_status = 'VERIFIED'
       ${lock ? 'FOR UPDATE OF product' : ''}`,
      [userId, productId],
    );
    const product = result.rows[0];
    if (!product) {
      throw new NotFoundException('Marketplace product not found');
    }
    return product;
  }

  private async requireEnabledCategory(
    client: PoolClient,
    categoryId: string,
  ): Promise<void> {
    const result = await client.query<{ id: string }>(
      `SELECT id
       FROM marketplace_product_categories
       WHERE id = $1 AND enabled = true
       FOR SHARE`,
      [categoryId],
    );
    if (!result.rows[0]) {
      throw new BadRequestException('Product category is disabled');
    }
  }

  private async lockAndValidateAttributes(
    client: PoolClient,
    categoryId: string,
    attributeIds: string[],
  ): Promise<SelectedAttributeRow[]> {
    if (!attributeIds.length) {
      return [];
    }
    const result = await client.query<SelectedAttributeRow>(
      `SELECT attribute.id, attribute.code, attribute.name,
              attribute.attribute_type, attribute.variant_defining,
              attribute.required, attribute.required_locked, attribute.enabled
       FROM marketplace_product_attributes attribute
       WHERE attribute.id = ANY($1::uuid[])
         AND attribute.category_id = $2
         AND attribute.enabled = true
       ORDER BY attribute.id
       FOR SHARE`,
      [attributeIds, categoryId],
    );
    if (result.rows.length !== attributeIds.length) {
      throw new BadRequestException(
        'Every selected attribute must be enabled and belong to the product category',
      );
    }
    return result.rows;
  }

  private validateAttributeSelections(
    attributes: SelectedAttributeRow[],
    selections: ReplaceProductAttributesDto['attributes'],
    existingAssignments: Array<{
      attributeId: string;
      valueIds: string[];
      textValue: string | null;
      required: boolean;
    }>,
  ): void {
    const existingByAttribute = new Map(
      existingAssignments.map((assignment) => [
        assignment.attributeId,
        assignment,
      ]),
    );

    for (const attribute of attributes) {
      const selection = selections.find(
        (candidate) => candidate.attributeId === attribute.id,
      );
      if (!selection) continue;

      const existing = existingByAttribute.get(attribute.id);
      const required = attribute.required_locked
        ? true
        : selection.required ?? existing?.required ?? attribute.required;

      const valueIds = selection.valueIds ?? [];
      const scalarValue = selection.value?.trim() ?? '';

      if (attribute.attribute_type === 'SELECT') {
        if (
          (required && valueIds.length !== 1) ||
          (!required && valueIds.length > 1) ||
          scalarValue
        ) {
          throw new BadRequestException(
            required
              ? `${attribute.name} requires exactly one configured value`
              : `${attribute.name} accepts at most one configured value`,
          );
        }
      } else if (attribute.attribute_type === 'MULTI_SELECT') {
        if ((required && !valueIds.length) || scalarValue) {
          throw new BadRequestException(
            `${attribute.name} requires at least one configured value`,
          );
        }
      } else {
        if (valueIds.length || (required && !scalarValue)) {
          throw new BadRequestException(
            `${attribute.name} requires a value`,
          );
        }

        if (
          scalarValue &&
          attribute.attribute_type === 'NUMBER' &&
          !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(scalarValue)
        ) {
          throw new BadRequestException(
            `${attribute.name} must be a valid number`,
          );
        }

        if (
          scalarValue &&
          attribute.attribute_type === 'BOOLEAN' &&
          scalarValue !== 'true' &&
          scalarValue !== 'false'
        ) {
          throw new BadRequestException(
            `${attribute.name} must be true or false`,
          );
        }
      }
    }
  }
  private async lockAndValidateValues(
    client: PoolClient,
    selections: ReplaceProductAttributesDto['attributes'],
    valueIds: string[],
  ): Promise<SelectedValueRow[]> {
    if (!valueIds.length) {
      return [];
    }
    const result = await client.query<SelectedValueRow>(
      `SELECT id, attribute_id, code, value, enabled
       FROM marketplace_product_attribute_values
       WHERE id = ANY($1::uuid[])
       ORDER BY id
       FOR SHARE`,
      [valueIds],
    );
    const valueById = new Map(result.rows.map((value) => [value.id, value]));
    for (const selection of selections) {
      for (const valueId of selection.valueIds ?? []) {
        const value = valueById.get(valueId);
        if (!value || value.attribute_id !== selection.attributeId) {
          throw new BadRequestException(
            'Every selected value must exist and belong to its selected attribute',
          );
        }
      }
    }
    return result.rows;
  }

  private async readAssignmentIds(
    client: PoolClient,
    productId: string,
  ): Promise<Array<{
    attributeId: string;
    valueIds: string[];
    textValue: string | null;
    required: boolean;
  }>> {
    const result = await client.query<{
      attribute_id: string;
      attribute_value_id: string | null;
      text_value: string | null;
      required: boolean;
    }>(
      `SELECT assignment.attribute_id,
              selected_value.attribute_value_id,
              assignment.text_value,
              assignment.required
       FROM marketplace_product_attribute_assignments assignment
       LEFT JOIN marketplace_product_attribute_assignment_values selected_value
         ON selected_value.product_id = assignment.product_id
        AND selected_value.attribute_id = assignment.attribute_id
       WHERE assignment.product_id = $1
       ORDER BY assignment.attribute_id, selected_value.attribute_value_id`,
      [productId],
    );

    const assignments = new Map<
      string,
      { valueIds: string[]; textValue: string | null; required: boolean }
    >();

    for (const row of result.rows) {
      const assignment = assignments.get(row.attribute_id) ?? {
        valueIds: [],
        textValue: row.text_value,
        required: row.required,
      };

      if (row.attribute_value_id) {
        assignment.valueIds.push(row.attribute_value_id);
      }

      assignments.set(row.attribute_id, assignment);
    }

    return Array.from(assignments, ([attributeId, assignment]) => ({
      attributeId,
      valueIds: assignment.valueIds,
      textValue: assignment.textValue,
      required: assignment.required,
    }));
  }
  private async getAssignmentsInTransaction(
    client: PoolClient,
    productId: string,
  ): Promise<ProductAttributeAssignment[]> {
    const result = await client.query<{
      attribute_id: string;
      attribute_code: string;
      attribute_name: string;
      attribute_type: 'SELECT' | 'MULTI_SELECT' | 'TEXT' | 'NUMBER' | 'BOOLEAN';
      required_locked: boolean;
      required: boolean;
      variant_defining: boolean;
      customer_selectable: boolean;
      customer_selection_required: boolean;
      text_value: string | null;
      value_id: string;
      value_code: string;
      value: string;
    }>(
      `SELECT assignment.attribute_id,
              attribute.code AS attribute_code,
              attribute.name AS attribute_name,
              attribute.attribute_type,
              assignment.required,
              attribute.required_locked,
              attribute.variant_defining,
              assignment.customer_selectable,
              assignment.customer_selection_required,
              assignment.text_value,
              selected_value.attribute_value_id AS value_id,
              attribute_value.code AS value_code,
              attribute_value.value
       FROM marketplace_product_attribute_assignments assignment
       JOIN marketplace_product_attributes attribute
         ON attribute.id = assignment.attribute_id
       LEFT JOIN marketplace_product_attribute_assignment_values selected_value
         ON selected_value.product_id = assignment.product_id
        AND selected_value.attribute_id = assignment.attribute_id
       LEFT JOIN marketplace_product_attribute_values attribute_value
         ON attribute_value.id = selected_value.attribute_value_id
        AND attribute_value.attribute_id = assignment.attribute_id
       WHERE assignment.product_id = $1
       ORDER BY attribute.sort_order, attribute.name, attribute.id,
                attribute_value.sort_order, attribute_value.value,
                attribute_value.id`,
      [productId],
    );
    const assignments = new Map<string, ProductAttributeAssignment>();
    for (const row of result.rows) {
      const assignment: ProductAttributeAssignment =
        assignments.get(row.attribute_id) ?? {
          attributeId: row.attribute_id,
          code: row.attribute_code,
          name: row.attribute_name,
          attributeType: row.attribute_type,
          required: row.required,
          requiredLocked: row.required_locked,
          variantDefining: row.variant_defining,
          customerSelectable: row.customer_selectable,
          customerSelectionRequired: row.customer_selection_required,
          textValue: row.text_value,
          values: [],
        };
      if (row.value_id) {
        assignment.values.push({
          id: row.value_id,
          code: row.value_code,
          value: row.value,
        });
      }
      assignments.set(row.attribute_id, assignment);
    }
    return Array.from(assignments.values());
  }

  private validateSelections(dto: ReplaceProductAttributesDto): void {
    const seenAttributes = new Set<string>();
    for (const selection of dto.attributes) {
      if (seenAttributes.has(selection.attributeId)) {
        throw new BadRequestException('An attribute can only be selected once');
      }
      seenAttributes.add(selection.attributeId);
      if (
        selection.valueIds &&
        new Set(selection.valueIds).size !== selection.valueIds.length
      ) {
        throw new BadRequestException(
          'An attribute value can only be selected once per attribute',
        );
      }
    }
  }

  private assignmentIds(dto: ReplaceProductAttributesDto) {
    return dto.attributes.map((selection) => ({
      attributeId: selection.attributeId,
      valueIds: [...(selection.valueIds ?? [])].sort(),
      textValue: selection.value?.trim() || null,
    }));
  }
}
