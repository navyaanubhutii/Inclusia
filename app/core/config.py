from typing import List, Union
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
import re


class Settings(BaseSettings):
    APP_NAME: str = Field(default="Inclusia API", description="Application Name")
    APP_ENV: str = Field(default="development", description="Environment (development/production/test)")
    DEBUG: bool = Field(default=True, description="Debug mode")
    API_V1_PREFIX: str = Field(default="/api/v1", description="API v1 prefix")

    HOST: str = Field(default="0.0.0.0", description="Server host")
    PORT: int = Field(default=8000, description="Server port")

    # Database connection: defaults to local SQLite for development; set to PostgreSQL for production
    DATABASE_URL: str = Field(
        default="sqlite:///./inclusia.db",
        description="Database connection URL"
    )

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def fix_postgres_scheme(cls, v: str) -> str:
        """Neon and some providers emit 'postgres://' — SQLAlchemy requires 'postgresql://'."""
        if isinstance(v, str) and v.startswith("postgres://"):
            return re.sub(r"^postgres://", "postgresql://", v, count=1)
        return v

    # AI and external service credentials (all optional — features degrade gracefully)
    GROQ_API_KEY: str = Field(default="", description="Groq API key for LLM and vision OCR")
    GEMINI_API_KEY: str = Field(default="", description="Google Gemini API key (OCR fallback)")
    SUPABASE_URL: str = Field(default="", description="Supabase project URL")
    SUPABASE_ANON_KEY: str = Field(default="", description="Supabase anon/public key")
    SUPABASE_SERVICE_KEY: str = Field(default="", description="Supabase service role key (backend-only, never exposed)")
    SUPABASE_JWT_SECRET: str = Field(default="", description="Supabase JWT secret for validating Supabase-issued tokens (optional)")
    TAVILY_API_KEY: str = Field(default="", description="Tavily search API key (backend-only, never exposed)")
    N8N_WEBHOOK_URL: str = Field(default="", description="n8n webhook URL for parent notifications")
    NOTIFY_EMAIL: str = Field(default="", description="Default recipient email for parent notifications")

    # JWT Authentication configuration
    JWT_SECRET_KEY: str = Field(
        default="inclusia-secret-jwt-key-for-signing-and-verifying-tokens",
        description="Secret key for signing and verifying application JWT tokens"
    )
    JWT_ALGORITHM: str = Field(default="HS256", description="JWT signing algorithm")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=60 * 24 * 7, description="Access token expiration in minutes (7 days)")
    TEACHER_SECRET_KEY: str = Field(default="", description="Deprecated: secret token for teacher-only endpoints")

    ALLOWED_ORIGINS: Union[str, List[str]] = Field(
        default=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:3000",
            "http://localhost:8000",
            "*",
        ],
        description="List of allowed CORS origins or comma-separated string"
    )

    @field_validator("ALLOWED_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str):
            if v.strip() == "*":
                return ["*"]
            return [origin.strip() for origin in v.split(",") if origin.strip()]
        return v

    model_config = SettingsConfigDict(
        env_file=(".env", ".env.local"),  # .env.local (Neon output) overrides .env defaults
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore"
    )


settings = Settings()
