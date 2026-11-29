-- The unique (parent_id, name) and (parent_id, code) indexes lead with
-- parent_id, so they already serve the lookups of a folder's children; the
-- plain index the `product_tree` migration added beside them was redundant.

-- DropIndex
DROP INDEX "product_folder_parent_id_idx";
