-- ADR 0011: the manufacturing instruction (MI, «روش تولید») owns the recipe.
-- Carries the data over from the standard BOM, which held its MI code,
-- standard length, product and composition, into the MI, once:
--
-- 1. every standard BOM gets an MI of its own: its product id, the product's
--    full name and code as it snapshotted them, its MI code (with English
--    digits) and standard length, and its own composition (component and
--    material ids, names and positions) -- the recipe that was measured,
--    which may be a subset of its product's composition;
-- 2. the standard BOM points at that MI, keeping its weights and its «فعال»
--    flag;
-- 3. each order line (bom_order_mi_code) points at the MI of the standard
--    BOM it pointed at;
-- 4. each daily BOM gets the MI of its standard BOM, which stays its pin.
--
-- MI codes are unique per standard BOM, so the mapping is 1:1 and each MI's
-- one standard BOM is its current one. Two edge cases (design
-- 2026-12-07-manufacturing-information § Migration):
--
-- - a daily BOM (or order line) whose standard BOM was deleted -- possible
--   before issue #94 -- is attached to the MI carrying its MI code, compared
--   after digit normalisation, and pinned to that MI's standard BOM. When no
--   standard BOM carries the code, the block stops and names those rows for a
--   fix by hand;
-- - two standard BOMs whose MI codes are equal only after digit
--   normalisation stop the block too, named for a fix by hand.
--
-- Two more stops, also named for a fix by hand:
--
-- - an order that would assign one MI twice -- a line whose standard BOM is
--   gone, attached by its MI code to the MI another of its lines already
--   assigns -- which the cleanup's unique (order_id,
--   manufacturing_instruction_id) would otherwise refuse unnamed;
-- - a standard BOM naming a product, component or material since deleted
--   (possible before issue #94), whose MI would name nothing.
--
-- Every check runs before anything is written. The block writes no audit
-- entry and leaves every updated_at as it is (raw SQL; Prisma's @updatedAt
-- is client-side). Rows already carried over are skipped, so running it
-- again changes nothing. The moved columns are dropped by the next
-- migration, manufacturing_instruction_cleanup.
--
-- One DO block, so the whole migration is a single statement: a stop rolls
-- back everything.
DO $$
DECLARE
  typed_digits CONSTANT text := '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩';
  ascii_digits CONSTANT text := '01234567890123456789';
  offenders text;
  standard_bom_row record;
  component_row record;
  mi_id text;
  mi_component_id text;
BEGIN
  -- MI codes equal only after digit normalisation.
  SELECT string_agg(codes, '; ' ORDER BY codes) INTO offenders
  FROM (
    SELECT string_agg(
             format('%s (standard BOM %s)', mi_code, id), ', '
             ORDER BY mi_code, id
           ) AS codes
    FROM standard_bom
    GROUP BY translate(mi_code, typed_digits, ascii_digits)
    HAVING count(*) > 1
  ) colliding;
  IF offenders IS NOT NULL THEN
    RAISE EXCEPTION
      'MI codes equal after digit normalisation, to be fixed by hand: %',
      offenders;
  END IF;

  -- Daily BOMs whose standard BOM is gone, with no standard BOM carrying
  -- their MI code.
  SELECT string_agg(
           format('daily BOM %s (order %s, MI code %s)',
                  b.id, b.order_number, b.standard_bom_mi_code),
           ', ' ORDER BY b.order_number, b.id
         ) INTO offenders
  FROM bom b
  WHERE b.manufacturing_instruction_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM standard_bom sb WHERE sb.id = b.standard_bom_id)
    AND NOT EXISTS (
      SELECT 1 FROM standard_bom sb
      WHERE translate(sb.mi_code, typed_digits, ascii_digits)
          = translate(b.standard_bom_mi_code, typed_digits, ascii_digits)
    );
  IF offenders IS NOT NULL THEN
    RAISE EXCEPTION
      'Daily BOMs whose MI code no standard BOM carries, to be fixed by hand: %',
      offenders;
  END IF;

  -- Order lines likewise.
  SELECT string_agg(
           format('order %s, MI code %s', o.order_number, l.mi_code),
           ', ' ORDER BY o.order_number, l.mi_code
         ) INTO offenders
  FROM bom_order_mi_code l
  JOIN bom_order o ON o.id = l.order_id
  WHERE l.manufacturing_instruction_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM standard_bom sb WHERE sb.id = l.standard_bom_id)
    AND NOT EXISTS (
      SELECT 1 FROM standard_bom sb
      WHERE translate(sb.mi_code, typed_digits, ascii_digits)
          = translate(l.mi_code, typed_digits, ascii_digits)
    );
  IF offenders IS NOT NULL THEN
    RAISE EXCEPTION
      'Order lines whose MI code no standard BOM carries, to be fixed by hand: %',
      offenders;
  END IF;

  -- Orders that would assign one MI twice: two of its lines resolving to
  -- one standard BOM -- by id, or, that one gone, by MI code -- and so to
  -- its one MI. Unique after the first check, a code names one standard
  -- BOM at most.
  SELECT string_agg(
           format('order %s (MI codes %s)', order_number, codes),
           '; ' ORDER BY order_number
         ) INTO offenders
  FROM (
    SELECT o.order_number,
           string_agg(l.mi_code, ', ' ORDER BY l.position, l.id) AS codes
    FROM bom_order_mi_code l
    JOIN bom_order o ON o.id = l.order_id
    CROSS JOIN LATERAL (
      SELECT COALESCE(
        (SELECT sb.id FROM standard_bom sb WHERE sb.id = l.standard_bom_id),
        (SELECT sb.id FROM standard_bom sb
         WHERE translate(sb.mi_code, typed_digits, ascii_digits)
             = translate(l.mi_code, typed_digits, ascii_digits))
      ) AS standard_bom_id
    ) resolved
    WHERE resolved.standard_bom_id IS NOT NULL
    GROUP BY o.id, o.order_number, resolved.standard_bom_id
    HAVING count(*) > 1
  ) twice;
  IF offenders IS NOT NULL THEN
    RAISE EXCEPTION
      'Orders that would assign one MI twice, to be fixed by hand: %',
      offenders;
  END IF;

  -- Standard BOMs not yet carried over whose product, component or material
  -- is gone.
  SELECT string_agg(
           format('standard BOM %s (MI code %s): %s', id, mi_code, missing),
           '; ' ORDER BY mi_code, id
         ) INTO offenders
  FROM (
    SELECT sb.id, sb.mi_code,
           string_agg(gone.what, ', ' ORDER BY gone.what) AS missing
    FROM standard_bom sb
    CROSS JOIN LATERAL (
      SELECT format('product %s', sb.product_id) AS what
      WHERE NOT EXISTS (SELECT 1 FROM product p WHERE p.id = sb.product_id)
      UNION
      SELECT format('component %s', c.component_id)
      FROM standard_bom_component c
      WHERE c.standard_bom_id = sb.id
        AND NOT EXISTS (SELECT 1 FROM component k WHERE k.id = c.component_id)
      UNION
      SELECT format('material %s', m.material_id)
      FROM standard_bom_component c
      JOIN standard_bom_material m ON m.standard_bom_component_id = c.id
      WHERE c.standard_bom_id = sb.id
        AND NOT EXISTS (SELECT 1 FROM material t WHERE t.id = m.material_id)
    ) gone
    WHERE sb.manufacturing_instruction_id IS NULL
    GROUP BY sb.id, sb.mi_code
  ) dangling;
  IF offenders IS NOT NULL THEN
    RAISE EXCEPTION
      'Standard BOMs whose product, component or material is gone, to be fixed by hand: %',
      offenders;
  END IF;

  -- 1 and 2: an MI per standard BOM not yet carried over.
  FOR standard_bom_row IN
    SELECT * FROM standard_bom
    WHERE manufacturing_instruction_id IS NULL
    ORDER BY created_at, registration_sequence
  LOOP
    mi_id := gen_random_uuid()::text;
    INSERT INTO manufacturing_instruction
      (id, mi_code, standard_length, product_id, product_name, product_code,
       created_at, updated_at)
    VALUES
      (mi_id,
       translate(standard_bom_row.mi_code, typed_digits, ascii_digits),
       standard_bom_row.standard_length,
       standard_bom_row.product_id,
       standard_bom_row.product_name,
       standard_bom_row.product_code,
       standard_bom_row.created_at,
       standard_bom_row.updated_at);

    FOR component_row IN
      SELECT * FROM standard_bom_component
      WHERE standard_bom_id = standard_bom_row.id
      ORDER BY position, id
    LOOP
      mi_component_id := gen_random_uuid()::text;
      INSERT INTO manufacturing_instruction_component
        (id, manufacturing_instruction_id, component_id, name, position)
      VALUES
        (mi_component_id, mi_id, component_row.component_id,
         component_row.name, component_row.position);
      INSERT INTO manufacturing_instruction_material
        (id, manufacturing_instruction_component_id, material_id, name, position)
      SELECT gen_random_uuid()::text, mi_component_id, material_id, name, position
      FROM standard_bom_material
      WHERE standard_bom_component_id = component_row.id;
    END LOOP;

    UPDATE standard_bom
    SET manufacturing_instruction_id = mi_id
    WHERE id = standard_bom_row.id;
  END LOOP;

  -- 3: order lines, by their standard BOM -- or, that one gone, by MI code.
  UPDATE bom_order_mi_code l
  SET manufacturing_instruction_id = sb.manufacturing_instruction_id
  FROM standard_bom sb
  WHERE l.manufacturing_instruction_id IS NULL
    AND sb.id = l.standard_bom_id;
  UPDATE bom_order_mi_code l
  SET manufacturing_instruction_id = sb.manufacturing_instruction_id,
      standard_bom_id = sb.id
  FROM standard_bom sb
  WHERE l.manufacturing_instruction_id IS NULL
    AND translate(sb.mi_code, typed_digits, ascii_digits)
      = translate(l.mi_code, typed_digits, ascii_digits);

  -- 4: daily BOMs, pinned to their standard BOM -- or, that one gone, to the
  -- standard BOM carrying their MI code.
  UPDATE bom b
  SET manufacturing_instruction_id = sb.manufacturing_instruction_id
  FROM standard_bom sb
  WHERE b.manufacturing_instruction_id IS NULL
    AND sb.id = b.standard_bom_id;
  UPDATE bom b
  SET manufacturing_instruction_id = sb.manufacturing_instruction_id,
      standard_bom_id = sb.id
  FROM standard_bom sb
  WHERE b.manufacturing_instruction_id IS NULL
    AND translate(sb.mi_code, typed_digits, ascii_digits)
      = translate(b.standard_bom_mi_code, typed_digits, ascii_digits);
END $$;
