import os
import sys

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

_SRC_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _SRC_DIR not in sys.path:
    sys.path.insert(0, _SRC_DIR)

try:
    from src.application.use_cases.generate_tone import _load_dotenv_if_present
except ImportError:
    from application.use_cases.generate_tone import _load_dotenv_if_present
from .routes.ai_routes import router as ai_router
from .routes.patch_routes import router as patch_router
from .routes.status_routes import router as status_router


def create_app() -> FastAPI:
    _load_dotenv_if_present()
    application = FastAPI(
        title="zoom-g1x-mcp Live Studio API",
        version="2.0.0",
        description="API modular FastAPI + WebSocket para controle ao vivo da Zoom G1X Four.",
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(status_router)
    application.include_router(patch_router)
    application.include_router(ai_router)
    return application


app = create_app()
