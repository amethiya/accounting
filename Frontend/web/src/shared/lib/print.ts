/** Sends a PDF to the printer from inside the page, so no pop-up is needed. The frame stays until the next print. */
export async function printPdf(load: () => Promise<{ blob: Blob }>): Promise<void> {
  const { blob } = await load();
  const url = URL.createObjectURL(blob);
  document.getElementById('print-frame')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'print-frame';
  frame.title = 'print';
  frame.setAttribute('aria-hidden', 'true');
  frame.className = 'fixed h-0 w-0 border-0';
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
  };
  frame.src = url;
  document.body.append(frame);
}
