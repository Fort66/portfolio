# 3D Portfolio Website Constitution

## Core Principles

### I. Backend-Driven Truth
The application state and content (stack, projects, contacts) are managed via a SQLite database. The backend is the single source of truth.

### II. API-First Design
The frontend interacts with the backend through a structured JSON API (`/api/portfolio`). This allows for future decoupling of the frontend (e.g., moving to React/Three.js) without changing the data layer.

### III. Lightweight & Robust
The stack (Python, Flask, SQLite) is chosen for its simplicity, ease of deployment, and reliability.

## Governance
All changes to the data schema must be reflected in the `models/` directory and handled via migrations or auto-initialization scripts.

**Version**: 1.0.0 | **Ratified**: 2026-12-19 | **Last Amended**: 2026-12-19
