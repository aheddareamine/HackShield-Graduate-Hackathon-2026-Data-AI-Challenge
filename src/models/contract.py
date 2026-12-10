from __future__ import annotations

from pydantic import BaseModel


class ContractClause(BaseModel):
    clause_id: str  # e.g. "C-01"
    title: str
    text: str
    source_ref: str  # e.g. "auto-policy-synthetic.md#C-01"
