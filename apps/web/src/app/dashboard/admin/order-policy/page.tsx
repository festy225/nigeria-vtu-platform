"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/protected-route";
import { authenticatedFetch } from "@/lib/api";

type OrderPolicy = {
  complaintWindowHours: number;
  returnDispatchWorkingDays: number;
  updatedAt: string;
};

function OrderPolicyWorkspace() {
  const [complaintHours, setComplaintHours] = useState("24");
  const [returnWorkingDays, setReturnWorkingDays] = useState("7");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadPolicy = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const policy = await authenticatedFetch<OrderPolicy>(
        "/admin/marketplace/order-policy",
      );

      setComplaintHours(String(policy.complaintWindowHours));
      setReturnWorkingDays(String(policy.returnDispatchWorkingDays));
      setUpdatedAt(policy.updatedAt);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load marketplace order policy settings.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPolicy();
  }, [loadPolicy]);

  async function savePolicy(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");

    const hours = Number(complaintHours);
    const workingDays = Number(returnWorkingDays);

    if (!Number.isInteger(hours) || hours < 1 || hours > 720) {
      setError("Complaint window must be a whole number between 1 and 720 hours.");
      return;
    }

    if (!Number.isInteger(workingDays) || workingDays < 1 || workingDays > 60) {
      setError("Return dispatch period must be a whole number between 1 and 60 working days.");
      return;
    }

    setSaving(true);

    try {
      const policy = await authenticatedFetch<OrderPolicy>(
        "/admin/marketplace/order-policy",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            complaintWindowHours: hours,
            returnDispatchWorkingDays: workingDays,
          }),
        },
      );

      setComplaintHours(String(policy.complaintWindowHours));
      setReturnWorkingDays(String(policy.returnDispatchWorkingDays));
      setUpdatedAt(policy.updatedAt);
      setMessage("Marketplace order policy settings saved.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save marketplace order policy settings.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen space-y-6 bg-[#F5F7FB] px-4 py-8 text-slate-800 sm:px-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Marketplace order policy
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Configure the customer inspection and complaint period after delivery,
          and the time allowed for a customer to dispatch an item after a return
          has been authorized.
        </p>
      </div>

      {message && (
        <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          {message}
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <form
        onSubmit={savePolicy}
        className="max-w-3xl space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
      >
        <section className="space-y-2">
          <label htmlFor="complaintWindowHours" className="block text-sm font-semibold text-slate-900">
            Customer complaint window (hours)
          </label>
          <input
            id="complaintWindowHours"
            type="number"
            min={1}
            max={720}
            step={1}
            required
            value={complaintHours}
            onChange={(event) => setComplaintHours(event.target.value)}
            disabled={loading || saving}
            className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-600"
          />
          <p className="text-sm leading-6 text-slate-500">
            Starts from the earliest recorded delivery event from the logistics
            provider. Customers must submit a complaint within this period.
            Default: 24 hours.
          </p>
        </section>

        <div className="border-t border-slate-100" />

        <section className="space-y-2">
          <label htmlFor="returnDispatchWorkingDays" className="block text-sm font-semibold text-slate-900">
            Return dispatch period (working days)
          </label>
          <input
            id="returnDispatchWorkingDays"
            type="number"
            min={1}
            max={60}
            step={1}
            required
            value={returnWorkingDays}
            onChange={(event) => setReturnWorkingDays(event.target.value)}
            disabled={loading || saving}
            className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-600"
          />
          <p className="text-sm leading-6 text-slate-500">
            Starts only after CHIMZO authorizes a return. Monday to Friday count
            as working days; Saturdays and Sundays are excluded. Public holidays
            are not yet excluded. Default: 7 working days.
          </p>
        </section>

        {updatedAt && (
          <p className="text-xs text-slate-500">
            Last updated: {new Date(updatedAt).toLocaleString()}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
          <button
            type="submit"
            disabled={loading || saving}
            className="rounded-lg bg-[#08205B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#123477] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save policy settings"}
          </button>
          <button
            type="button"
            onClick={() => void loadPolicy()}
            disabled={loading || saving}
            className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Reload
          </button>
        </div>
      </form>

      <p className="max-w-3xl text-xs leading-5 text-slate-500">
        Policy changes apply to new delivery and return authorization deadlines.
        Deadlines already recorded for existing deliveries or authorized returns
        are not recalculated.
      </p>
    </main>
  );
}

export default function AdminMarketplaceOrderPolicyPage() {
  return (
    <ProtectedRoute roles={["SUPER_ADMIN"]}>
      <OrderPolicyWorkspace />
    </ProtectedRoute>
  );
}