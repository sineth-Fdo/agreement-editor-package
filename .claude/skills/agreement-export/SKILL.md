---
name: agreement-export
description: Conventions for exporting agreement documents to DOCX/PDF, and importing back. Use when writing, editing, or debugging export/import logic, docx generation, or PDF generation for agreements.
---

## Document schema

Our internal document model represents an agreement as:
- [clause node: fields...]
- [party node: fields...]
- [signature block node: fields...]
- [defined term node: fields...]

## Export mapping (schema → DOCX/PDF)

- Clause → [numbered heading style / paragraph style]
- Party → [table / inline text]
- Signature block → [specific layout rules]
- Nested clauses → [how numbering/indentation works]

## Known edge cases

- [e.g., cross-references between clauses]
- [e.g., how redlines/tracked changes map to docx tracked changes]

## Where this lives in the repo

- Export logic: `src/export/...`
- Import/parsing logic: `src/import/...`
- Tests/fixtures: `test/fixtures/...`