# Exam taxonomy and question bank foundation

## Exam catalog endpoints

- `GET /api/v1/exams/categories` — returns supported exam category keys and display labels.
- `GET /api/v1/exams` — lists active exams already stored in the database.
- `GET /api/v1/exams/:id/syllabus` — returns the exam's subject, chapter, and topic hierarchy.

The initial category enum covers JEE Main, JEE Advanced, NEET, SSC, Banking, Railway, GATE, CUET, CAT, and Other. Exam-specific syllabus data should be imported from verified sources; this foundation does not invent official syllabus entries.

## Organization question endpoints

All question routes require a bearer access token and a valid `X-Organization-Id` header.

- `POST /api/v1/questions` — institute administrators and faculty create organization-owned draft questions.
- `GET /api/v1/questions` — lists the current organization's questions.
- `POST /api/v1/questions/:id/submit-review` — the creator submits a draft for review.
- `POST /api/v1/questions/:id/approve` — institute administrators approve a question.
- `POST /api/v1/questions/:id/request-changes` — institute administrators return a question to draft.

Question stems, options, answer keys, and explanations are stored in version records. The current list endpoint deliberately selects stem/options/marks only and never returns answer keys or explanations to student-facing clients. Add dedicated student question DTOs and evaluation-only answer-key access before implementing practice sessions.

## Ownership and workflow

The data model supports platform-owned and organization-owned questions. The initial write API creates organization-owned questions only. Platform-owned authoring should be exposed only through a separately authorized platform administration workflow.

The workflow currently supports DRAFT → IN_REVIEW → APPROVED, with a request-changes transition back to DRAFT. Immutable version creation/editing, audit events, question-to-syllabus mapping, and review history are the next required enhancements.
