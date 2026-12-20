"""CSV reading: encoding and delimiter detection, standard library only."""

from __future__ import annotations

import csv
import io
import logging
from pathlib import Path

from app.errors import ParserError, unreadable

logger = logging.getLogger("parser.csv_reader")
_SNIFF_BYTES = 64 * 1024
_DELIMITERS = ",;\t|"
#: Hard cap on raw lines read; the data-row limit (50,000) is enforced by the caller.
MAX_RAW_ROWS = 250_000


def read_csv(path: Path) -> tuple[list[tuple[int, list[str]]], list[str]]:
    """Rows as (1-based line the record starts on, cells), blank lines included, plus warnings."""
    data = path.read_bytes()
    if b"\x00" in data[:_SNIFF_BYTES]:
        raise unreadable(logger, "csv_binary", "The file does not look like a CSV text file.")
    warnings: list[str] = []
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            text = data.decode("cp1252")
        except UnicodeDecodeError as exc:
            raise unreadable(
                logger, "csv_decode", "The CSV text encoding could not be determined.", exc
            ) from exc
        warnings.append("CSV is not UTF-8; it was read as Windows-1252 (cp1252).")

    try:
        delimiter = csv.Sniffer().sniff(text[:_SNIFF_BYTES], delimiters=_DELIMITERS).delimiter
    except csv.Error:
        delimiter = ","

    rows: list[tuple[int, list[str]]] = []
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)
    previous_line = 0
    try:
        for record in reader:
            rows.append((previous_line + 1, record))
            previous_line = reader.line_num
            if len(rows) > MAX_RAW_ROWS:
                raise ParserError("TOO_MANY_ROWS", "The CSV has too many rows (limit 50,000).")
    except csv.Error as exc:
        raise unreadable(logger, "csv_parse", "The CSV could not be parsed.", exc) from exc
    return rows, warnings
