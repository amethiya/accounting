import { GST_READINESS_ERRORS_HEADER } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { exportGstr1 } from '../../../shared/api/gst.js';
import type { Gstr1ExportFormatValue } from '../../../shared/api/gst.js';
import { saveBlob } from '../../../shared/lib/download.js';

export interface GstExportResult {
  /** Error-severity readiness problems the server found when it built the file; 0 when the header is absent. */
  readinessErrors: number;
}

const FALLBACK_NAME: Record<Gstr1ExportFormatValue, string> = {
  json: 'GSTR1.json',
  offline_xlsx: 'GSTR1_offline.xlsx',
  working_xlsx: 'GSTR1_working.xlsx',
};

/**
 * Downloads one GSTR-1 file (T-1903). The file name comes from the server's `Content-Disposition`; the readiness error count
 * from `X-Gst-Readiness-Errors`. Only called after the user confirmed in the dialog (HANDOFF section 9.4).
 */
export function useExportGstr1() {
  return useMutation({
    mutationFn: async (input: { period: string; format: Gstr1ExportFormatValue }): Promise<GstExportResult> => {
      const file = await exportGstr1(input.period, input.format);
      saveBlob(file.blob, file.contentDisposition, FALLBACK_NAME[input.format]);
      const raw = file.headers?.get(GST_READINESS_ERRORS_HEADER) ?? '0';
      const parsed = Number.parseInt(raw, 10);
      return { readinessErrors: Number.isFinite(parsed) && parsed > 0 ? parsed : 0 };
    },
  });
}
