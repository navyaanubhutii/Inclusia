"""
Global pytest configuration for Inclusia tests.
Forces SQLite in-memory database so tests never require a Neon network connection.
"""
import os
import pytest

# Override DATABASE_URL before any app module is imported
os.environ["DATABASE_URL"] = "sqlite:///./test_inclusia.db"
# Clear .env.local path influence by unsetting Neon vars
os.environ.pop("DATABASE_URL_UNPOOLED", None)
os.environ.pop("NEON_BRANCH", None)

# Ensure tests run in test environment (disables debug DB pooling issues)
os.environ.setdefault("APP_ENV", "test")
