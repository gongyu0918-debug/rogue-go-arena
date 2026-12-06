.PHONY: setup install-katago dev server build-frontend optimize-assets test lint

PYTHON ?= .venv/bin/python

setup:
	uv venv --python 3.12 .venv
	uv pip install --python $(PYTHON) -e ".[dev]"
	npm ci --prefix frontend

install-katago:
	$(PYTHON) scripts/install_katago.py

build-frontend:
	npm run typecheck --prefix frontend
	npm run build --prefix frontend

optimize-assets:
	$(PYTHON) scripts/optimize_assets.py

server:
	$(PYTHON) server.py --host 127.0.0.1 --port 8000

dev:
	$(PYTHON) server.py --host 127.0.0.1 --port 8000 --no-katago

test:
	$(PYTHON) -m pytest -v

lint:
	.venv/bin/ruff check app server.py launcher.py scripts tests
