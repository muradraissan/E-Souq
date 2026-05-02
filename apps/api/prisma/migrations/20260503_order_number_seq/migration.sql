-- Souq order numbers are SOUQ-YYYY-NNNNNN. We use one global Postgres sequence
-- for the numeric suffix; the year is taken from the row's created_at at format
-- time. A single sequence keeps things race-free under concurrent checkout
-- without us having to roll our own per-year reset (which would itself need a
-- locking story). Pad to 6 digits is plenty for MVP volumes; the sequence
-- itself is bigint, so it can grow if we ever blow past 999_999.

CREATE SEQUENCE IF NOT EXISTS order_number_seq INCREMENT BY 1 START WITH 1;
