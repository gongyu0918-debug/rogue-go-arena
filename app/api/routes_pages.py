from __future__ import annotations

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, HTMLResponse

from app.api.container import AppContainer

_NO_CACHE_HEADERS = {
    "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    "Pragma": "no-cache",
    "Expires": "0",
}


def build_pages_router(container: AppContainer) -> APIRouter:
    router = APIRouter()

    @router.get("/", response_class=HTMLResponse)
    async def get_index():
        dist_index = container.static_dir / "dist" / "index.html"
        if dist_index.exists():
            return FileResponse(dist_index, headers=_NO_CACHE_HEADERS)
        return HTMLResponse(
            content=(
                "<html><body style='font-family:sans-serif;padding:24px'>"
                "<h2>Frontend bundle not built</h2>"
                "<p>Run <code>npm run build --prefix frontend</code> or use Vite dev server.</p>"
                "</body></html>"
            ),
            status_code=503,
            headers=_NO_CACHE_HEADERS,
        )

    @router.get("/card-editor", response_class=HTMLResponse)
    @router.get("/balance-lab", response_class=HTMLResponse)
    async def get_card_editor():
        editor = container.static_dir / "card_editor.html"
        if not editor.exists():
            raise HTTPException(status_code=404, detail="card_editor.html not found")
        return FileResponse(editor, headers=_NO_CACHE_HEADERS)

    @router.get("/manifest.webmanifest")
    async def get_manifest():
        manifest = container.static_dir / "manifest.webmanifest"
        if not manifest.exists():
            raise HTTPException(status_code=404, detail="manifest.webmanifest not found")
        return FileResponse(manifest, media_type="application/manifest+json", headers=_NO_CACHE_HEADERS)

    return router
