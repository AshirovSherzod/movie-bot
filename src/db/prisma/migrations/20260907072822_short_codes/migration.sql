-- Codes are no longer a fixed six digits: they start at one digit and grow a
-- tier at a time, so the column can no longer be a fixed-width CHAR.
--
-- CHAR(6) blank-pads every value to six characters, which would store the code
-- "1" as "1     " and break both lookup and display.
--
-- Existing rows are unaffected: every code already stored is exactly six
-- characters, so there is no padding to strip and no data is rewritten.
ALTER TABLE "movies" ALTER COLUMN "code" SET DATA TYPE VARCHAR(16);
