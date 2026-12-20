import { useMutation } from '@tanstack/react-query';

import { exportGstr3b, printGstr3b } from '../../../shared/api/gst.js';
import { saveBlob } from '../../../shared/lib/download.js';

export type Gstr3bFileKind = 'xlsx' | 'pdf';

/**
 * Downloads the GSTR-3B workbook, or opens the branded PDF in a new tab (T-1914 D8). The tab is opened first, inside the click, so the
 * browser does not block it; if it is blocked anyway the PDF is saved instead. Only called after the user confirmed in the dialog.
 */
export function useExportGstr3b() {
  return useMutation({
    mutationFn: async (input: { period: string; kind: Gstr3bFileKind }): Promise<void> => {
      if (input.kind === 'xlsx') {
        const file = await exportGstr3b(input.period);
        saveBlob(file.blob, file.contentDisposition, `GSTR3B_${input.period}.xlsx`);
        return;
      }
      const tab = window.open('', '_blank');
      try {
        const file = await printGstr3b(input.period);
        const pdf = file.blob.type === 'application/pdf' ? file.blob : new Blob([file.blob], { type: 'application/pdf' });
        if (tab) {
          const url = URL.createObjectURL(pdf);
          tab.location.href = url;
          window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        } else {
          saveBlob(pdf, file.contentDisposition, `GSTR3B_${input.period}.pdf`);
        }
      } catch (error) {
        tab?.close();
        throw error;
      }
    },
  });
}
