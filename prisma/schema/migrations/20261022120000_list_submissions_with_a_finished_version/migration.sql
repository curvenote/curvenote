CREATE OR REPLACE FUNCTION submission_recompute_listing_fields() RETURNS TRIGGER AS $$
DECLARE
  affected_id TEXT;
BEGIN
  affected_id := COALESCE(NEW.submission_id, OLD.submission_id);

  UPDATE "Submission" s
  SET is_listed = EXISTS (
    SELECT 1 FROM "SubmissionVersion" v
    WHERE v.submission_id = affected_id
      AND v.status NOT IN ('DRAFT','INCOMPLETE')
  )
  WHERE s.id = affected_id;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

UPDATE "Submission" s
SET is_listed = EXISTS (
  SELECT 1 FROM "SubmissionVersion" v
  WHERE v.submission_id = s.id
    AND v.status NOT IN ('DRAFT','INCOMPLETE')
)
WHERE s.is_listed IS DISTINCT FROM (
  EXISTS (
    SELECT 1 FROM "SubmissionVersion" v
    WHERE v.submission_id = s.id
      AND v.status NOT IN ('DRAFT','INCOMPLETE')
  )
);
