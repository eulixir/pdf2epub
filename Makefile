.PHONY: run format lint test

PYTHON ?= python

run:
	$(PYTHON) -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

format:
	$(PYTHON) -m black app tests

lint:
	$(PYTHON) -m ruff check app tests

test:
	$(PYTHON) -m unittest discover -s tests -v
