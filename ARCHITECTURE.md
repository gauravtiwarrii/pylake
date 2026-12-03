# PyLake Architecture

## Overview

PyLake is built as a **modular monolith** — a single deployable application with clearly separated internal modules that can be extracted into independent services as the platform scales.

## System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Client (Browser)                      │
│                     Next.js / React / TypeScript              │
└──────────────────────────┬──────────────────────────────────┘
                           │ HTTP/REST
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                      API Gateway (FastAPI)                    │
│                                                               │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐       │
│  │   Auth   │ │  Sources │ │ Datasets │ │  Query   │       │
│  │  Router  │ │  Router  │ │  Router  │ │  Router  │       │
│  └────┬─────┘ └────┬─────┘ └────┬─────┘ └────┬─────┘       │
│       │             │            │             │              │
│  ┌────┴─────────────┴────────────┴─────────────┴─────┐      │
│  │                 Service Layer                       │      │
│  │                                                     │      │
│  │  AuthService · DataSourceService · DatasetService   │      │
│  │  PipelineService · QueryService · QualityService    │      │
│  │  AIService · DashboardService                       │      │
│  └────┬──────────────┬────────────────┬───────────────┘      │
│       │              │                │                       │
│       ▼              ▼                ▼                       │
│  ┌─────────┐   ┌──────────┐    ┌───────────┐                │
│  │PostgreSQL│   │  DuckDB  │    │   MinIO   │                │
│  │  (Meta)  │   │(Analytics│    │ (Storage) │                │
│  └─────────┘   └──────────┘    └───────────┘                │
└─────────────────────────────────────────────────────────────┘
```

## Component Descriptions

### Frontend (`apps/web/`)

The web application is built with Next.js using the App Router pattern.

- **Framework**: Next.js 14+ with TypeScript
- **Styling**: Tailwind CSS with shadcn/ui components
- **State**: React Query (TanStack Query) for server state
- **Icons**: Lucide React
- **Charts**: Recharts

**Key patterns:**
- Route groups for auth (`(auth)`) and dashboard (`(dashboard)`) layouts
- Reusable components in `src/components/`
- API client abstraction in `src/lib/api.ts`
- TypeScript interfaces in `src/types/`

### Backend (`apps/api/`)

The API server is built with FastAPI (Python).

- **Framework**: FastAPI with Uvicorn
- **ORM**: SQLAlchemy 2.0 with async support readiness
- **Validation**: Pydantic v2
- **Migrations**: Alembic
- **Logging**: structlog

**Architecture layers:**
1. **Routers** — HTTP endpoint definitions, request parsing, response formatting
2. **Services** — Business logic, orchestration, validation
3. **Models** — SQLAlchemy ORM models (database tables)
4. **Schemas** — Pydantic models (API contracts)

### Database (PostgreSQL)

PostgreSQL serves as the **metadata store** — it holds all application state: users, workspaces, data source configurations, dataset metadata, pipeline definitions, quality rules, etc.

It does **not** store the actual data lake content. Raw data files live in MinIO.

### Analytics Engine (DuckDB)

DuckDB runs **embedded** inside the API process. It is used for:
- SQL query execution on datasets
- Data preview and statistics
- Pipeline transformations

DuckDB can read Parquet files directly from MinIO, making it an efficient analytical query engine without requiring a separate service.

### Object Storage (MinIO)

MinIO provides S3-compatible object storage for:
- Uploaded CSV files
- Converted Parquet files
- Pipeline intermediate results
- Dataset snapshots

### AI Layer

The AI layer uses a **provider abstraction**:

```python
class AIProvider(ABC):
    async def chat(self, messages, tools) -> AIResponse: ...
    async def stream(self, messages, tools) -> AsyncIterator[AIChunk]: ...

class OpenAIProvider(AIProvider): ...
class GeminiProvider(AIProvider): ...
class AnthropicProvider(AIProvider): ...
class LocalProvider(AIProvider): ...
```

The AI assistant uses a **tool-based architecture** where the model can call functions like `execute_sql`, `list_datasets`, `get_schema` to interact with the data platform.

## Data Flow

### CSV Upload Flow

```
User uploads CSV
    → API validates file
    → Schema detection (column names, types)
    → Store raw CSV in MinIO
    → Convert to Parquet in MinIO
    → Create Dataset + DatasetColumn records in PostgreSQL
    → User can now query via DuckDB
```

### SQL Query Flow

```
User writes SQL in editor
    → API receives query text
    → Validate and sanitize query
    → DuckDB executes against Parquet files in MinIO
    → Results returned as JSON
    → Frontend renders result table
    → QueryExecution record saved to PostgreSQL
```

### Pipeline Execution Flow

```
User builds pipeline in visual editor
    → Pipeline config stored as JSON in PostgreSQL
    → User triggers run
    → PipelineRun record created (status: QUEUED)
    → Backend processes nodes sequentially
    → Each node transforms data (DuckDB / Python)
    → Output written to MinIO
    → PipelineRun updated (status: SUCCESS/FAILED)
    → Logs stored in PipelineRun
```

## Security Model

- **Authentication**: JWT tokens with bcrypt password hashing
- **Authorization**: Workspace-level role-based access (owner/admin/member/viewer)
- **Credential Storage**: Data source credentials encrypted at rest
- **Input Validation**: Pydantic models validate all API input
- **SQL Safety**: Query validation prevents destructive operations
- **CORS**: Restricted to configured origins

## Future Architecture

As PyLake scales, the modular monolith can be decomposed:

```
Current (Monolith)          Future (Services)
┌─────────────────┐         ┌──────────┐ ┌──────────┐
│     FastAPI      │   →     │  API GW  │ │  Auth    │
│  ┌───────────┐  │         ├──────────┤ ├──────────┤
│  │ Ingestion │  │         │ Ingest   │ │ Pipeline │
│  │ Query     │  │         │ Service  │ │ Engine   │
│  │ Pipeline  │  │         ├──────────┤ ├──────────┤
│  │ Quality   │  │         │ Query    │ │ Quality  │
│  │ AI        │  │         │ Engine   │ │ Service  │
│  └───────────┘  │         └──────────┘ └──────────┘
└─────────────────┘              + Kafka/Spark/Airflow
```

The `services/` directory contains README stubs documenting each future service boundary.
