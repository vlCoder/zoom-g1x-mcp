"""Entrypoint fino preservando compatibilidade com `uvicorn src.api:app`."""

from .app import app

__all__ = ["app"]
