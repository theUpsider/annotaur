# Requirement Markdown Template

This template is applied to every generated requirement document.

```markdown
# {{id}}

## 1. Requirement Metadata

| Field | Value |
|---|---|
| Requirement ID | {{id}} |
| Category | {{category}} |
| Status | {{status}} |
| Priority | {{priority}} |
| Owner | {{owner}} |
| Source | {{source}} |
| Processing Date | {{processing_date}} |
| Verification Method | {{verification}} |

## 2. Requirement Statement

{{id}}: {{statement}}

## 3. Rationale

{{rationale}}

## 4. Dependencies

{{dependency_block}}

## 5. Acceptance Criteria

{{acceptance_criteria}}

## 6. Traceability

| Field | Value |
|---|---|
| Primary Test ID | TEST-{{id}}-001 |
| Required Test Annotation | `@requirement {{id}}` |
| Traceability Status | Pending |
| CI Enforcement | Required |

## 7. Status Tracking

| Date | Status | Notes |
|---|---|---|
| {{processing_date}} | {{status}} | Initial requirement document generated. |

## 8. Implementation Notes

- The implementation shall keep this requirement atomic and independently verifiable.
- The related automated test shall include the requirement annotation `@requirement {{id}}`.
- Any change to this requirement shall update this document, the manifest, and the related tests.

## 9. Change History

| Version | Date | Change |
|---|---|---|
| 0.1 | {{processing_date}} | Initial draft created. |

````

## Status Values

Allowed status values:

* Draft
* Approved
* In Implementation
* Implemented
* Verified
* Deprecated
* Rejected

## Traceability Convention

Every automated test covering a requirement shall include:

```ts
/**
 * @requirement REQ-ID
 * @test TEST-REQ-ID-001
 */
```

Example:

```ts
/**
 * @requirement FR-001
 * @test TEST-FR-001-001
 */
describe("highlight creation", () => {
  // test implementation
});
```

