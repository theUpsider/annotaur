# Browser Annotation Extension Requirements Package

Processing Date: 2026-05-06

This package contains one Markdown document per requirement.

## Contents

* `REQUIREMENT_TEMPLATE.md` — canonical Markdown template.
* `REQUIREMENTS_INDEX.md` — tabular index of all requirements.
* `requirements-manifest.json` — machine-readable manifest.
* `requirements/` — individual requirement files.

## Requirement File Naming

Each requirement is stored as a separate Markdown file using its requirement ID as filename.

Examples:

* `requirements/FR-001.md`
* `requirements/NFR-001.md`
* `requirements/EIR-001.md`
* `requirements/DR-001.md`
* `requirements/CON-001.md`
* `requirements/ASM-001.md`
* `requirements/DEP-001.md`
* `requirements/BR-001.md`

## Counts

| Category                        |               Count |
| ------------------------------- | ------------------: |
| Functional Requirements         |                 181 |
| Non-Functional Requirements     |                  80 |
| External Interface Requirements |                  14 |
| Data Requirements               |                   4 |
| Constraints                     |                  16 |
| Assumptions                     |                   4 |
| Dependencies                    |                   4 |
| Business Rules                  |                  10 |
| Total                           | 313 |

## Traceability Rule

Each requirement shall have at least one automated test annotated with:

```ts
@requirement REQUIREMENT-ID
```

Example:

```ts
/**
 * @requirement FR-001
 * @test TEST-FR-001-001
 */
```

