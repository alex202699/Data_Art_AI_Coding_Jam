import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "@/lib/auth";
import ResetPasswordPage from "@/app/(auth)/reset-password/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("token=reset-token-123"),
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return { ...actual, resetPassword: vi.fn().mockResolvedValue(undefined) };
});

beforeEach(() => vi.clearAllMocks());

describe("ResetPasswordPage", () => {
  it("renders the new-password fields when a token is present", () => {
    render(<ResetPasswordPage />);
    expect(screen.getByLabelText(/new password/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/confirm password/i)).toBeInTheDocument();
  });

  it("rejects mismatched passwords without calling the API", () => {
    render(<ResetPasswordPage />);
    fireEvent.change(screen.getByLabelText(/new password/i), {
      target: { value: "password12" },
    });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: "different34" },
    });
    fireEvent.click(screen.getByRole("button", { name: /update password/i }));
    expect(screen.getByText(/do not match/i)).toBeInTheDocument();
    expect(authApi.resetPassword).not.toHaveBeenCalled();
  });

  it("submits the new password and shows a success confirmation", async () => {
    render(<ResetPasswordPage />);
    fireEvent.change(screen.getByLabelText(/new password/i), {
      target: { value: "newpassword2" },
    });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: "newpassword2" },
    });
    fireEvent.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() =>
      expect(screen.getByText(/password updated/i)).toBeInTheDocument(),
    );
    expect(authApi.resetPassword).toHaveBeenCalledWith(
      "reset-token-123",
      "newpassword2",
    );
  });
});
