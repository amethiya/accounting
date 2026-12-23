import { NOTIFICATION_KINDS, NOTIFICATION_TOPICS } from "@books/shared";
import type { NotificationView } from "@books/shared";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense } from "react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { NotificationsPage } from "./NotificationsPage.js";
import { initI18n } from "../../shared/i18n/init.js";
import { i18n } from "../../shared/i18n/instance.js";
import { useSessionStore } from "../../shared/model/session.store.js";
import { TestProviders } from "../../shared/testing/renderTestUtils.js";
import {
  jsonResponse,
  resetSessionForTest,
} from "../../shared/testing/sessionTestUtils.js";
import { TEST_BRAND } from "../../shared/testing/testBrand.js";
import { NotificationBell } from "../../widgets/app-shell/NotificationBell.js";

const COMPANY = "11111111-1111-4111-8111-111111111111";
const alertOf = (
  n: number,
  over: Partial<NotificationView> = {},
): NotificationView => ({
  id: `22222222-2222-4222-8222-${String(n).padStart(12, "0")}`,
  kind: "gst_due",
  company: { id: COMPANY, name: "Asha Traders" },
  params: {
    documentType: "sales_invoice",
    number: "INV/1",
    party: "Ravi",
    ref: "REQ-1",
    title: "Rent",
    count: 2,
    returnType: "gstr1",
    dueOn: "2026-12-11",
  },
  link: { to: "gst", companyId: COMPANY },
  createdAt: "2026-12-10T03:00:00.000Z",
  readAt: null,
  ...over,
});

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

/** T-2601: the list words every kind, and an alert (or its email link) opens the page it is about. */
describe("NotificationsPage", () => {
  const calls: string[] = [];
  let rows: NotificationView[] = [];
  let saved: {
    preferences: { topic: string; inApp: boolean; email: boolean }[];
  } | null = null;

  beforeAll(() => initI18n({ brand: TEST_BRAND }));

  beforeEach(() => {
    resetSessionForTest();
    useSessionStore.setState({
      actingContext: { kind: "company", companyId: COMPANY },
    });
    calls.length = 0;
    saved = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push(
          `${init?.method ?? "GET"} ${url.replace(/^.*\/api\/v1/, "")}`,
        );
        if (url.includes("/unread-count"))
          return jsonResponse(200, {
            unread: rows.filter((row) => row.readAt === null).length,
          });
        if (url.endsWith("/read-all")) {
          rows = rows.map((row) => ({
            ...row,
            readAt: "2026-12-10T04:00:00.000Z",
          }));
          return new Response(null, { status: 204 });
        }
        if (url.endsWith("/preferences")) {
          const inApp = true;
          if (init?.method === "PUT")
            saved = JSON.parse(String(init.body)) as typeof saved;
          return jsonResponse(
            200,
            saved ?? {
              preferences: NOTIFICATION_TOPICS.map((topic) => ({
                topic,
                inApp,
                email: false,
              })),
            },
          );
        }
        if (url.endsWith("/read"))
          return jsonResponse(200, {
            ...rows[0]!,
            readAt: "2026-12-10T04:00:00.000Z",
          });
        return jsonResponse(200, {
          data: rows,
          page: 1,
          pageSize: 25,
          total: rows.length,
          totalPages: 1,
        });
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const show = (path: string) =>
    render(
      <TestProviders>
        <MemoryRouter initialEntries={[path]}>
          <Where />
          {/* The bell sits beside the page, as in the shell. */}
          <I18nextProvider i18n={i18n}>
            <Suspense fallback={null}>
              <NotificationBell />
              <Routes>
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="*" element={<p>elsewhere</p>} />
              </Routes>
            </Suspense>
          </I18nextProvider>
        </MemoryRouter>
      </TestProviders>,
    );

  it("words every kind of alert", async () => {
    rows = NOTIFICATION_KINDS.map((kind, i) => alertOf(i, { kind }));
    show("/notifications");
    const buttons = await screen.findAllByRole("button", {
      name: /Asha Traders/,
    });
    expect(buttons).toHaveLength(NOTIFICATION_KINDS.length);
    for (const button of buttons)
      expect(button.textContent).not.toMatch(/text\.|\{\{|undefined/);
  });

  it("marks an alert read and opens its page", async () => {
    rows = [alertOf(1)];
    show("/notifications");
    await userEvent.click(
      await screen.findByRole("button", { name: /GSTR-1/ }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("where").textContent).toBe("/gst"),
    );
    expect(calls).toContain(`POST /notifications/${rows[0]!.id}/read`);
  });

  it("opens the alert named in an email link", async () => {
    rows = [alertOf(1)];
    show(`/notifications?open=${rows[0]!.id}`);
    await waitFor(() =>
      expect(screen.getByTestId("where").textContent).toBe("/gst"),
    );
    expect(calls.filter((c) => c.endsWith("/read"))).toHaveLength(1);
  });

  it("shows the unread number on the bell and clears it", async () => {
    rows = [alertOf(1), alertOf(2)];
    show("/elsewhere");
    await userEvent.click(
      await screen.findByRole("button", { name: "Alerts, 2 unread" }),
    );
    expect(
      await screen.findAllByRole("button", { name: /GSTR-1/ }),
    ).toHaveLength(2);
    await userEvent.click(
      screen.getByRole("button", { name: "Mark all as read" }),
    );
    expect(
      await screen.findByRole("button", { name: "Alerts", hidden: true }),
    ).toBeInTheDocument();
  });

  it("says so when there is nothing to show", async () => {
    rows = [];
    show("/notifications");
    expect(await screen.findByText("No alerts yet")).toBeInTheDocument();
  });

  it("saves the choices the person ticked", async () => {
    rows = [];
    show("/notifications");
    await userEvent.click(
      await screen.findByRole("button", { name: "Choose alerts" }),
    );
    await userEvent.click(
      await screen.findByRole("checkbox", {
        name: "Something is due: By email",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(saved?.preferences.find((p) => p.topic === "due")).toEqual({
        topic: "due",
        inApp: true,
        email: true,
      }),
    );
    expect(saved?.preferences.filter((p) => p.email)).toHaveLength(1);
  });
});
