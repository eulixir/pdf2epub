from fastapi import FastAPI

from app.infra.controllers import convert_router, health_router

app = FastAPI(
    title="PDF to EPUB Converter",
    description="A service to convert PDF files to EPUB format",
    version="1.0.0",
    openapi_url="/openapi.json",
    docs_url="/docs",
    redoc_url="/redoc",
)

app.include_router(health_router)
app.include_router(convert_router)

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
