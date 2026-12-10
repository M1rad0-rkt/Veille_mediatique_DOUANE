from fastapi import APIRouter

from app.api import admin, admin_news, agent, auth, categories, news, sources, topics

api_router = APIRouter(prefix="/api")
for module in (auth, news, topics, categories, sources, admin, admin_news, agent):
    api_router.include_router(module.router)
