-- Comment editing (stretch feature). edited_at is NULL until the author edits
-- the comment, at which point it records the last edit time. Deleting a comment
-- is a plain DELETE (no column needed).
ALTER TABLE comments
    ADD COLUMN edited_at TIMESTAMPTZ;
