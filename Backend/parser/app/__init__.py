"""BooksERP parser service.

A stateless FastAPI service that turns a file on local disk into extracted
JSON rows. It never touches a database and never learns what a company,
voucher, ledger, party, user, or permission is — see README.md's "Boundary
rule" section and HANDOFF.md §2.1 / §6.4.
"""
