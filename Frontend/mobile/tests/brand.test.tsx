import { act, render, screen } from '@testing-library/react-native';

import type * as Store from '../src/shared/brand/store';
import { refreshBrand, shippedBrand, useBrand } from '../src/shared/brand/store';
import { initI18n, useT } from '../src/shared/i18n';
import { useSession } from '../src/shared/session/store';
import { useTheme } from '../src/shared/theme';
import { BrandMark, Txt } from '../src/shared/ui';

const mockDisk: { text: string | null } = { text: null };
jest.mock('../src/shared/brand/storage', () => ({
  brandStorage: { read: () => mockDisk.text, write: (v: string) => void (mockDisk.text = v), clear: () => void (mockDisk.text = null) },
}));

const user = { id: 'u1', email: 'a@b.test', fullName: 'Asha' };
const server = jest.fn<Promise<Response>, [string, RequestInit]>();
const firm = { ...shippedBrand, name: 'Sharma Books', logo: '/api/v1/public/brand/1/logo?v=2', colors: { ...shippedBrand.colors, primary: 'teal' } };
const answer = (source: 'host' | 'default', brand = firm) => new Response(JSON.stringify({ source, brand, appUrl: 'https://x.test' }), { status: 200 });

function Probe() {
  const { colors } = useTheme();
  const { t } = useT();
  return (
    <>
      <BrandMark />
      <Txt>{`colour ${colors.primary}`}</Txt>
      <Txt>{t('signIn.oneDevice')}</Txt>
    </>
  );
}

beforeEach(async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.test/api/v1';
  globalThis.fetch = server as unknown as typeof fetch;
  server.mockReset();
  initI18n('en');
  await useSession.getState().begin({ refreshToken: 'r', user, workspace: { kind: 'company', id: 'c1', name: 'Shop' } }, 'a');
});

it("wears the firm's name, logo and colours, and goes back when the books are not a firm's", async () => {
  await render(<Probe />);
  expect(screen.getByText(shippedBrand.name)).toBeTruthy();

  server.mockResolvedValueOnce(answer('host'));
  await act(() => refreshBrand());
  expect(screen.getByText('Sharma Books')).toBeTruthy();
  expect(screen.getByText('colour teal')).toBeTruthy();
  expect(useBrand.getState().logoUrl).toBe('https://api.test/api/v1/public/brand/1/logo?v=2');

  server.mockResolvedValueOnce(answer('default', shippedBrand));
  await act(() => refreshBrand());
  expect(screen.getByText(shippedBrand.name)).toBeTruthy();
  expect(mockDisk.text).toBeNull();
});

it('keeps the look after signing out and when the app opens again', async () => {
  server.mockResolvedValueOnce(answer('host'));
  await refreshBrand();
  await useSession.getState().end(null);
  expect(useBrand.getState().brand.name).toBe('Sharma Books');
  jest.isolateModules(() => {
    const again = jest.requireActual<typeof Store>('../src/shared/brand/store');
    expect(again.useBrand.getState().brand.name).toBe('Sharma Books');
  });
});

it('ignores a lost signal, a damaged answer and an answer for another workspace', async () => {
  const before = useBrand.getState();
  server.mockRejectedValueOnce(new TypeError('network'));
  await refreshBrand();
  server.mockResolvedValueOnce(answer('host', { ...firm, name: 'Broken', colors: {} as typeof firm.colors }));
  await refreshBrand();
  server.mockImplementationOnce(async () => {
    await useSession.getState().setWorkspace({ kind: 'company', id: 'c2', name: 'Other' });
    return answer('host', { ...firm, name: 'Late' });
  });
  await refreshBrand();
  expect(useBrand.getState()).toBe(before);
});
