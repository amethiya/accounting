import { useSearchParams } from 'react-router-dom';

/** One filter kept in the address, so the home page can link to a filtered list. An unknown value counts as no filter. */
export function useUrlFilter<T extends string>(name: string, allowed: readonly T[]): [T | undefined, (value: T | undefined) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get(name);
  const set = (value: T | undefined) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );
  return [allowed.find((v) => v === raw), set];
}
