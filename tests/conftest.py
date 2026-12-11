import os

# The rate limit would throttle the suite's many requests from one client; tests/test_security.py
# turns it back on where it is tested.
os.environ.setdefault("VERICLAIM_RATE_LIMIT", "off")
os.environ.setdefault("VERICLAIM_PORTFOLIO", "off")

import pytest

from src.orchestrator import Orchestrator


@pytest.fixture(scope="session")
def orch():
    return Orchestrator()


@pytest.fixture(scope="session")
def synthetic_results(orch):
    return {cid: orch.run_synthetic(cid) for cid in ("CLM-SYN-001", "CLM-SYN-002", "CLM-SYN-003", "CLM-SYN-004")}
