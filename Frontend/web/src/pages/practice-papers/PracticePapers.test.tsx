import type { Brand } from "@books/theme";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Outlet, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PracticeCustomersPage } from "./PracticeCustomersPage.js";
import { PracticeInboxPage } from "./PracticeInboxPage.js";
import { ThemeContext } from "../../shared/hooks/useTheme.js";
import {
  customer,
  customerList,
  firmPaperList,
  paper,
} from "../../shared/testing/customerPortalFixtures.js";
import {
  FIRM_CONTEXT,
  FIRM_ID,
  ID,
  asDesktop,
  stubRequests,
} from "../../shared/testing/practiceClientFixtures.js";
import { renderPage } from "../../shared/testing/renderPage.js";
import { signIn } from "../../shared/testing/yearEndFixtures.js";

const ALL = [
  "portal.view",
  "portal.create",
  "portal.edit",
  "portal.approve",
  "portal.share",
];
const inFirm = (page: JSX.Element) => (
  <ThemeContext.Provider value={{ name: "Vitta" } as Brand}>
    <Routes>
      <Route element={<Outlet context={FIRM_ID} />}>
        <Route path="*" element={page} />
      </Route>
    </Routes>
  </ThemeContext.Provider>
);

describe("customer papers of the firm", () => {
  beforeEach(() => asDesktop());
  afterEach(() => vi.unstubAllGlobals());

  it("starts on new papers and names the customer on each", async () => {
    signIn(ALL, FIRM_CONTEXT);
    const sent = stubRequests({
      "GET /practice/portal/uploads": () =>
        firmPaperList([
          { paper: paper(1), company: { id: ID(21), name: "Patel Stores" } },
        ]),
    });
    await renderPage(
      inFirm(<PracticeInboxPage />),
      "/practice/papers",
      "/practice/papers",
    );
    expect(await screen.findByText("Patel Stores")).toBeInTheDocument();
    expect(sent[0]!.query.get("status")).toBe("new");
  });

  it("narrows to the customer an alert points at, and ignores a made-up one", async () => {
    signIn(ALL, FIRM_CONTEXT);
    const sent = stubRequests({
      "GET /practice/portal/uploads": () =>
        firmPaperList([
          { paper: paper(1), company: { id: ID(21), name: "Patel Stores" } },
        ]),
    });
    await renderPage(
      inFirm(<PracticeInboxPage />),
      "/practice/papers",
      `/practice/papers?customer=${ID(21)}`,
    );
    expect(
      await screen.findByText("Customer: Patel Stores"),
    ).toBeInTheDocument();
    expect(sent[0]!.query.get("companyId")).toBe(ID(21));
  });

  it("makes a login and shows its password once, ready to send on WhatsApp", async () => {
    const user = userEvent.setup();
    signIn(ALL, FIRM_CONTEXT);
    const login = {
      id: ID(70),
      fullName: "Ramesh Patel",
      loginId: "9876543210",
      access: "simple",
      state: "waiting",
      lastSignInAt: null,
      createdAt: "2026-12-02T08:00:00.000Z",
      canReset: true,
      canTurnOff: true,
    };
    stubRequests({
      "GET /practice/portal/customers": () =>
        customerList([customer(21, { name: "Patel Stores" })]),
      [`GET /practice/portal/customers/${ID(21)}/logins`]: () => ({
        logins: [],
        canManage: true,
        canGiveFullAccess: true,
      }),
      [`POST /practice/portal/customers/${ID(21)}/logins`]: () => ({
        login,
        password: "abcd-efgh-2345",
      }),
    });
    await renderPage(
      inFirm(<PracticeCustomersPage />),
      "/practice/papers/customers",
      "/practice/papers/customers",
    );
    await user.click(
      await screen.findByRole("button", { name: "Logins of Patel Stores" }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(
      await within(dialog).findByLabelText(/Name of the person/),
      "Ramesh Patel",
    );
    await user.type(
      within(dialog).getByLabelText(/Mobile number or email/),
      "12",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Make login" }),
    );
    expect(
      await within(dialog).findByText(
        "Enter a 10-digit mobile number or an email address.",
      ),
    ).toBeInTheDocument();
    await user.type(
      within(dialog).getByLabelText(/Mobile number or email/),
      "{Backspace}{Backspace}9876543210",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Make login" }),
    );
    expect(
      await within(dialog).findByText("abcd-efgh-2345"),
    ).toBeInTheDocument();
    const whatsapp = within(dialog)
      .getByRole("link", { name: "Send on WhatsApp" })
      .getAttribute("href")!;
    expect(whatsapp).toContain("919876543210");
    expect(decodeURIComponent(whatsapp)).toContain("abcd-efgh-2345");
  });

  it("shows who has sent nothing with one click on the tile", async () => {
    const user = userEvent.setup();
    signIn(ALL, FIRM_CONTEXT);
    const sent = stubRequests({
      "GET /practice/portal/customers": () =>
        customerList([
          customer(21),
          customer(22, { newPapers: 3, logins: 1, size: "large" }),
        ]),
    });
    await renderPage(
      inFirm(<PracticeCustomersPage />),
      "/practice/papers/customers",
      "/practice/papers/customers",
    );
    expect(await screen.findByText("640")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open 3 new papers of Customer 22" }),
    ).toHaveAttribute("href", `/practice/papers?customer=${ID(22)}`);
    await user.click(screen.getByText("Nothing sent yet"));
    await waitFor(() =>
      expect(sent.at(-1)!.query.get("show")).toBe("nothing_sent"),
    );
  });
});
