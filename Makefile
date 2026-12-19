.PHONY: setup dev verify test-content backend-dev frontend-dev init-db

PYTHON ?= python3
VENV := backend/.venv
VENV_PY := $(VENV)/bin/python
VENV_PIP := $(VENV)/bin/pip
RUFF := $(VENV)/bin/ruff
PYTEST := $(VENV)/bin/pytest
UVICORN := $(VENV)/bin/uvicorn

setup:
	@echo "==> Setting up Python virtualenv in $(VENV)..."
	$(PYTHON) -m venv $(VENV)
	$(VENV_PIP) install --upgrade pip
	$(VENV_PIP) install -e "backend[dev]"
	@echo "==> Initializing local SQLite database..."
	$(VENV_PY) -c "import sys; sys.path.insert(0, 'backend'); from app.db.database import init_db; init_db()"
	@echo "==> Installing frontend dependencies..."
	cd frontend && npm install
	@echo "==> Building initial content manifest..."
	$(VENV_PY) scripts/build_manifest.py
	@echo "==> Setup complete."

init-db:
	$(VENV_PY) -c "import sys; sys.path.insert(0, 'backend'); from app.db.database import init_db; init_db()"

backend-dev:
	cd backend && ../$(UVICORN) app.main:app --host 127.0.0.1 --port 8000 --reload --workers 1

frontend-dev:
	cd frontend && npm run dev

dev:
	@echo "==> Starting FastAPI (1 worker) and Vite dev server..."
	@trap 'kill 0' INT TERM EXIT; \
	(cd backend && ../$(UVICORN) app.main:app --host 127.0.0.1 --port 8000 --reload --workers 1) & \
	(cd frontend && npm run dev) & \
	wait

test-content:
	$(VENV_PY) scripts/build_manifest.py
	$(VENV_PY) scripts/validate_content.py

verify:
	@echo "==> [1/4] Frontend TypeScript check..."
	cd frontend && npm run typecheck
	@echo "==> [2/4] Backend & scripts Ruff lint..."
	$(RUFF) check backend scripts
	@echo "==> [3/4] Content manifest & validation..."
	$(VENV_PY) scripts/build_manifest.py
	$(VENV_PY) scripts/validate_content.py
	@echo "==> [4/4] Pytest test suite & regression..."
	cd backend && ../$(PYTEST) -q
	@echo "==> All verification gates passed."
