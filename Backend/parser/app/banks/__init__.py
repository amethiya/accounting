"""One statement parser per supported bank, plus a generic fallback.

`registry.py` maps a bank hint/detection to the right parser. Individual
bank parsers and the generic fallback (`generic.py`) are stubs in Phase 1
(T-0101); real per-bank layouts land in Phase 4, starting with the five
priority banks (HANDOFF.md §8, §13).
"""
