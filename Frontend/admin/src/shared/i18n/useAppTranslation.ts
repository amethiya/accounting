/** The portal's typed `useTranslation`. Keys are checked against the English files
 * (`i18next.d.ts`), so a typo fails `pnpm typecheck`. A thin re-export, so the hook's
 * generics stay exactly react-i18next's. */
export { useTranslation as useAppTranslation } from 'react-i18next';
