"""Application configuration loaded from environment variables."""

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """PyLake API settings — all values loaded from environment or .env file."""

    # General
    app_name: str = "PyLake"
    app_env: str = "development"
    debug: bool = True

    # Database
    postgres_host: str = "localhost"
    postgres_port: int = 5432
    postgres_db: str = "pylake"
    postgres_user: str = "pylake"
    postgres_password: str = "pylake_dev_password"
    database_url: str = "postgresql://pylake:pylake_dev_password@localhost:5432/pylake"

    # MinIO
    minio_endpoint: str = "localhost:9000"
    minio_root_user: str = "pylake_minio"
    minio_root_password: str = "pylake_minio_secret"
    minio_bucket: str = "pylake-data"
    minio_use_ssl: bool = False

    # API
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    api_cors_origins: str = "http://localhost:3000"
    secret_key: str = "change-me-to-a-random-string-in-production"
    access_token_expire_minutes: int = 60

    # AI Providers
    openai_api_key: str = ""
    gemini_api_key: str = ""
    anthropic_api_key: str = ""
    local_llm_endpoint: str = ""

    # DuckDB
    duckdb_memory_limit: str = "512MB"
    duckdb_threads: int = 2

    @property
    def cors_origins(self) -> list[str]:
        """Parse comma-separated CORS origins."""
        return [origin.strip() for origin in self.api_cors_origins.split(",")]

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8", "extra": "ignore"}


settings = Settings()
