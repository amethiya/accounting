# T-6706 · E-way bill details and the upload file

Item 18 of the requirements brief (PO, 2026-12-26). The live connection to the government portal stays on hold (it needs a licence).

1. **GST > E-way bills** (`/gst/eway-bills`) lists invoices and challans that need one, by the limit in `gst_rules`. A company can set a different limit for goods that stay in its own state.
2. The person adds the vehicle or transporter, the distance and the addresses.
3. **Download file** gives the JSON the portal takes for bulk upload. The person uploads it there and types the number it gives back.
4. The number shows on the invoice or challan. An invoice with a live number cannot be cancelled before the e-way bill is (`EWAY_BILL_LIVE`).

Migration 0172 (`eway_places`, `eway_transporters`, `eway_settings`, `eway_bills`). Rights: `ewaybill.*`. In the plan it goes with GST working.

**Not checked:** a real upload. The official file format could not be downloaded, so the fields follow public guides to it. The first file should be tried on the portal by a person with a login.

**Left out:** exports, how many days a number stays valid, joining many bills into one.

**Checks:** `eway` server and file tests, screen tests, the GST rights matrix.
