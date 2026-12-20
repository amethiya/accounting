# Golden fixtures

`synthetic/` holds generated, **fully synthetic** statement files (PDF, xlsx, xls, csv)
next to their hand-written `*.expected.json`, produced by `synthetic/make_synthetic.py`.
No real bank data is committed. Real, redacted statements (one per bank) arrive only with
per-bank parsers (HANDOFF §6.3; open question #6).

The golden-file pytest suite over these files is deferred while tests are paused.
`tests/test_contract.py` (the shared-fixture contract test) is the one active suite.
