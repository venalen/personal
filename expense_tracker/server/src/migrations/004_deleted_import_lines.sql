-- Deleted lines are hidden from the skipped list, but stay so that a later export recognises them
ALTER TABLE import_lines DROP CONSTRAINT import_lines_status_check;
ALTER TABLE import_lines ADD CONSTRAINT import_lines_status_check
  CHECK (status IN ('draft', 'added', 'skipped', 'deleted'));
