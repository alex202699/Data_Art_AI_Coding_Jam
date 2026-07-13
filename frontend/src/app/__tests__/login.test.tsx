import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import * as authApi from "@/lib/auth";
import { makeStore } from "@/store/store";
import LoginPage from "@/app/(auth)/login/page";

// Router is a no-op in the test.
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));

// Stub the auth API module so no network calls happen.
vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    login: vi.fn(),
    resendVerification: vi.fn().mockResolvedValue(undefined),
  };
});

function renderLogin() {
  return render(
    <Provider store={makeStore()}>
      <LoginPage />
    </Provider>,
  );
}

beforeEach(() => vi.clearAllMocks());

describe("LoginPage", () => {
  it("renders the login form fields", () => {
    renderLogin();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /log in/i })).toBeInTheDocument();
  });

  it("shows an error when credentials are rejected", async () => {
    vi.mocked(authApi.login).mockRejectedValueOnce(
      new ApiError(401, "Invalid email or password"),
    );
    renderLogin();

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "a@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: "password1" },
    });
    fireEvent.click(screen.getByRole("button", { name: /log in/i }));

    await waitFor(() =>
      expect(
        screen.getByText(/invalid email or password/i),
      ).toBeInTheDocument(),
    );
    expect(push).not.toHaveBeenCalled();
  });
});
