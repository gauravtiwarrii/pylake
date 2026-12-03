# Contributing to PyLake

Thank you for your interest in contributing to PyLake! This document provides guidelines and information for contributors.

## Development Setup

### Prerequisites

- Python 3.11+
- Node.js 20+
- Docker & Docker Compose
- Git

### Getting Started

1. Fork and clone the repository
2. Copy `.env.example` to `.env`
3. Start the development stack:

```bash
docker compose up --build
```

Or develop locally:

```bash
# Backend
cd apps/api
python -m venv .venv
.venv\Scripts\activate
pip install -e ".[dev]"
uvicorn app.main:app --reload

# Frontend
cd apps/web
npm install
npm run dev
```

## Code Style

### Python (Backend)

- Follow PEP 8
- Use type hints for all function signatures
- Use Pydantic models for request/response validation
- Use structured logging (structlog)
- Maximum line length: 100 characters

### TypeScript (Frontend)

- Use TypeScript strict mode
- Avoid `any` unless genuinely necessary
- Use named exports
- Components use PascalCase filenames
- Utilities and hooks use camelCase filenames

### General

- Write descriptive commit messages
- Keep functions focused and small
- Add docstrings/comments for non-obvious logic
- Handle all states: loading, empty, success, error

## Testing

### Backend

```bash
cd apps/api
python -m pytest tests/ -v
```

### Frontend

```bash
cd apps/web
npm test
```

### Before Submitting

- [ ] All tests pass
- [ ] No TypeScript errors (`npx tsc --noEmit`)
- [ ] Code is formatted
- [ ] No secrets or credentials in code
- [ ] New features include tests

## Project Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for system design details.

### Key Principles

1. **Modular monolith** — Keep components independent with clean interfaces
2. **Service layer** — Business logic in services, not in route handlers
3. **Type safety** — Pydantic on backend, TypeScript on frontend
4. **No fake data** — Never hard-code fake analytics or pretend features work
5. **Empty states** — Always handle the case where there is no data yet

## Pull Request Process

1. Create a feature branch from `main`
2. Make your changes with tests
3. Ensure all checks pass
4. Submit a PR with a clear description
5. Address review feedback

## Reporting Issues

Use GitHub Issues. Include:

- Clear description of the problem
- Steps to reproduce
- Expected vs actual behavior
- Environment details (OS, Docker version, etc.)
