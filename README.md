# Relay — Verified Knowledge Continuity

**Project knowledge should survive the people who created it.**

Relay is an AI-powered knowledge continuity and project
handover platform that transforms scattered project context
into evidence-linked, human-reviewed, actionable handovers.

Built by Team Rocket — Shrawan Rahate and Kalika Tejankar.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=node.js)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql)
![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma)
![Gemini](https://img.shields.io/badge/Google-Gemini-4285F4)
![Supabase](https://img.shields.io/badge/Supabase-Auth-3ECF8E)


## Product Preview

> Actual application screenshots captured in DEMO mode using sample data.

### Project Overview

![Relay Overview](docs/screenshots/overview.webp)

### Knowledge Continuity Workflow

| Source Manager | AI Intelligence |
| --- | --- |
| ![Sources](docs/screenshots/sources.webp) | ![Intelligence](docs/screenshots/intelligence.webp) |

| Knowledge Gaps | Outgoing Clarifications |
| --- | --- |
| ![Gaps](docs/screenshots/knowledge-gaps.webp) | ![Clarifications](docs/screenshots/clarifications.webp) |

| Reviewer Queue | Handover Preview |
| --- | --- |
| ![Review](docs/screenshots/reviewer-queue.webp) | ![Handover](docs/screenshots/handover.webp) |

| Successor Workspace | Project Management |
| --- | --- |
| ![Successor](docs/screenshots/successor.webp) | ![Members](docs/screenshots/project-members.webp) |

## The Problem

When a team member leaves a project, valuable knowledge
is often scattered across repositories, documents, task
histories, and conversations.

Traditional documentation captures information, but does not
necessarily establish whether it is complete, supported by
evidence, or verified by the people responsible for the project.

Relay addresses this knowledge continuity problem through
structured extraction, knowledge gap detection, human
verification, and versioned handovers.

## How Relay Works

```mermaid
flowchart TD
    A[Connect Project Sources] --> B[AI Knowledge Extraction]
    B --> C[Evidence Validation]
    C --> D[Direct Knowledge Submission]
    C --> E[Knowledge Gap Detection]
    E --> F[Outgoing Clarifications]
    D --> G[Human Review]
    F --> G
    G --> H[Versioned Handover]
    H --> I[Incoming Workspace]
    I --> J[Version-Specific Acknowledgment]
```

AI-generated claims are not automatically verified.
Human review remains an explicit part of the knowledge
verification process.

## Core Features

### Source Management

- Markdown, TXT and CSV ingestion
- Public GitHub repository imports
- Source provenance and evidence tracking
- Source inspection and duplicate import protection

### AI Knowledge Intelligence

- Structured extraction using Google Gemini
- Decision, ownership, dependency, status and risk extraction
- Exact source quotation validation
- Knowledge gap identification
- Extraction safeguards

### Knowledge Verification

- Direct knowledge submission
- Evidence-based human review
- Outgoing member clarifications
- Reviewer decisions and review history
- Explicit handling of unresolved knowledge

### Project Workspaces

- Project creation and management
- Role-based project permissions
- Membership management controls
- Live role-specific project overviews

### Verified Handovers

- Human-reviewed knowledge publication
- Versioned handover snapshots
- Confirmed knowledge and unresolved questions
- Explicit next actions
- Incoming member acknowledgment
- Preservation of historical handover versions

## User Roles

| Role | Responsibilities |
| --- | --- |
| Reviewer | Manage projects, verify knowledge, review submissions, publish handovers |
| Outgoing | Contribute context, submit knowledge, answer clarification questions |
| Incoming | Inspect published knowledge, review next actions, acknowledge handovers |

## System Architecture

```mermaid
flowchart TB
    UI[React + TypeScript Frontend]
    API[Express REST API]
    AUTH[Supabase Authentication]
    AI[Google Gemini]
    GIT[GitHub REST API]
    E[Evidence Validation]
    R[Human Review Engine]
    H[Versioned Handover Engine]
    DB[(PostgreSQL + Prisma)]

    UI --> API
    API --> AUTH
    API --> AI
    API --> GIT
    API --> E
    E --> R
    R --> H
    API --> DB
    H --> DB
```

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Backend | Node.js 22, Express, TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| AI | Google Gemini |
| Authentication | Supabase Auth |
| Repository Integration | GitHub REST API, Octokit |
| Testing | Vitest, Testing Library, Supertest, Node Test Runner |
| CI | GitHub Actions |

## Repository Structure

```text
Relay/
├── client/              Frontend application
│   ├── src/
│   └── tests/
├── server/              Backend API
│   ├── src/
│   ├── prisma/
│   └── tests/
├── shared/              Shared API types
├── API_INTEGRATION.md   API documentation
└── README.md
```

## Quick Start — DEMO Mode

The frontend includes an interactive fixture-based
demo that does not require API credentials.

Requirements: Node.js 22.12+ (22.x).

```bash
git clone https://github.com/Shrawan-Rahate/Relay.git
cd Relay
```

Until the release candidate is merged, switch to the
implementation or release candidate branch before running
the application.

```bash
cd client
npm ci
VITE_RELAY_MODE=demo npm run dev
```

Open http://localhost:5173.

DEMO mode uses sample data and does not represent
persisted production operations.

## Live Development

Live mode requires a dedicated PostgreSQL database,
Supabase Auth configuration, and a Google Gemini API key.

Use Node.js 22.x.

### Backend

```bash
cd server
npm ci
cp .env.example .env
```

Configure the required environment variables using local
development credentials. Use a dedicated database named
`relay_dev` for the existing development and test workflow.

```bash
npm run build
npm run db:migrate:deploy
npm run dev
```

API health endpoint: http://localhost:4000/api/health

Do not apply historical migrations to an existing database
without first reviewing its migration history and checksums.

### Frontend

```bash
cd client
npm ci
npm run dev
```

Configure the public Supabase browser configuration for
LIVE mode.

Never expose database credentials, Gemini API keys, or
Supabase server-side secrets through Vite environment
variables.

## Testing and Quality Assurance

Run the following commands separately inside the
client and server directories:

```bash
npm run typecheck
npm test
npm run build
```

Backend integration tests require a dedicated local
test database. Never run these tests against production.

The latest local development report recorded successful
backend and frontend automated tests, Prisma validation,
type checking, production builds, and browser verification
of core review and handover workflows.

## Security and Trust Model

Relay is designed around a clear separation between
AI-generated knowledge, source evidence, human
verification, and published handovers.

- Project-scoped role-based authorization
- Source quotation validation
- Traceable review decisions
- Extraction safeguards
- Versioned handover records
- Version-specific acknowledgment
- Server-side secret handling

Human verification does not independently guarantee
factual correctness. Uncertainty must remain visible.

## Current Development Status

Relay's core application is implemented and locally tested.

The following release checks remain outstanding:

- Live Supabase and Gemini provider verification
- Existing database migration-history reconciliation
- Public production deployment verification
- Final release documentation
- Frontend bundle optimization

The historical hackathon deployment should not be assumed
to be currently operational.

## Roadmap

- Adaptive knowledge-gap interviews
- Evidence-grounded successor Q&A
- Handover readiness analytics
- Knowledge freshness monitoring
- Handover version comparison

These are future development capabilities.

## Documentation

- [API Integration](API_INTEGRATION.md)
- [Database Schema](server/prisma/schema.prisma)
- [Client Application](client/)
- [Backend Application](server/)

## Team

**Team Rocket**

- Shrawan Rahate
- Kalika Tejankar

Developed as a hackathon project and evolved toward a
reliable knowledge continuity platform.
