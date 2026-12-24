/**
 * Shown when translations fail to load at startup. It has no text on purpose: with no
 * language to speak, an icon-only state beats guessing English.
 */
export function I18nFailure() {
  return (
    <div role="alert" className="flex min-h-screen items-center justify-center bg-background">
      <span aria-hidden="true" className="h-10 w-10 rounded-full border-2 border-danger" />
    </div>
  );
}
