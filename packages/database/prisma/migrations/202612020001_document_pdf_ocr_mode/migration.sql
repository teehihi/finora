-- Scanned PDFs retain their own extraction provenance in the application contract.
ALTER TABLE "DocumentAnalysis"
  DROP CONSTRAINT "DocumentAnalysis_mode_check",
  ADD CONSTRAINT "DocumentAnalysis_mode_check"
  CHECK ("mode" IN ('pdf-text', 'pdf-ocr', 'local-ocr', 'manual'));
