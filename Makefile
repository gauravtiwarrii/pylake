.PHONY: dev stop test lint db-migrate db-reset clean

# Start all services in development mode
dev:
	docker compose up --build

# Start in detached mode
dev-bg:
	docker compose up --build -d

# Stop all services
stop:
	docker compose down

# Stop and remove volumes
clean:
	docker compose down -v

# Run backend tests
test-api:
	cd apps/api && python -m pytest tests/ -v

# Run frontend type check
test-web-types:
	cd apps/web && npx tsc --noEmit

# Run frontend build
test-web-build:
	cd apps/web && npm run build

# Run all tests
test: test-api test-web-types

# Lint backend
lint-api:
	cd apps/api && python -m ruff check .

# Lint frontend
lint-web:
	cd apps/web && npx next lint

# Run all linters
lint: lint-api lint-web

# Run database migrations
db-migrate:
	cd apps/api && alembic upgrade head

# Reset database
db-reset:
	docker compose down -v
	docker compose up postgres -d
	sleep 3
	cd apps/api && alembic upgrade head

# View API logs
logs-api:
	docker compose logs -f api

# View all logs
logs:
	docker compose logs -f
