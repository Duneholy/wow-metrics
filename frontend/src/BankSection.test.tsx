// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { BankSection } from "./BankSection";

// jsdom does not implement the modal dialog methods.
afterEach(cleanup);

test("an icon picked while adding an asset is saved with the asset", async () => {
  const dialogPrototype = HTMLDialogElement.prototype;
  const previousShowModal = Object.getOwnPropertyDescriptor(dialogPrototype, "showModal");
  const previousClose = Object.getOwnPropertyDescriptor(dialogPrototype, "close");
  Object.defineProperties(dialogPrototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });

  try {
    const request = vi.fn<(path: string, options?: RequestInit) => void>();
    render(
      <BankSection
        dashboard={{
          user: { login: "owner" },
          assetIconCatalog: { "vault-door": "Vault door", ruby: "Ruby" },
          assets: [],
          totalMoneyRub: 0,
          totalMoneyInflationAdjustedRub: 0,
        }}
        request={async <T,>(path: string, options?: RequestInit) => {
          request(path, options);
          return {} as T;
        }}
        loadDashboard={async () => undefined}
        token="session"
        setError={vi.fn()}
        openConfirmDialog={async () => false}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Savings" } });
    fireEvent.click(screen.getByRole("button", { name: "Choose icon" }));
    const picker = within(screen.getByRole("dialog", { name: "Choose an asset icon" }));
    fireEvent.change(picker.getByRole("searchbox"), { target: { value: "vault" } });
    expect(picker.queryByRole("button", { name: "Ruby" })).toBeNull();
    fireEvent.click(picker.getByRole("button", { name: "Vault door" }));
    expect(screen.getByRole("img", { name: "vault-door" }).getAttribute("src")).toBe("/asset-icons/vault-door.png");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(request).toHaveBeenCalledWith("/assets", expect.objectContaining({ method: "POST" })));
    expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toMatchObject({ name: "Savings", iconName: "vault-door" });
  } finally {
    for (const [name, descriptor] of [["showModal", previousShowModal], ["close", previousClose]] as const) {
      if (descriptor) Object.defineProperty(dialogPrototype, name, descriptor);
      else Reflect.deleteProperty(dialogPrototype, name);
    }
  }
});
