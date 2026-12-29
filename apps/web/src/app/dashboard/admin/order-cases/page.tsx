"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/protected-route";
import { authenticatedFetch } from "@/lib/api";

type CaseStatus =
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "RETURN_AUTHORIZED"
  | "RESOLVED"
  | "REJECTED"
  | "CLOSED";

type CaseItem = {
  id: string;
  fulfillmentId: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  reason: string;
  description: string;
  returnRequested: boolean;
  status: CaseStatus;
  submittedAt: string;
  updatedAt: string;
  returnAuthorizedAt: string | null;
  returnDispatchDeadlineAt: string | null;
};

type CaseHistoryEntry = {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  changedByUserId: string | null;
  note: string | null;
  createdAt: string;
};

type CaseDetail = CaseItem & {
  history: CaseHistoryEntry[];
};

const statuses: CaseStatus[] = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "RETURN_AUTHORIZED",
  "RESOLVED",
  "REJECTED",
  "CLOSED",
];

const statusActions: Record<CaseStatus, CaseStatus[]> = {
  SUBMITTED: ["UNDER_REVIEW", "REJECTED"],
  UNDER_REVIEW: ["RETURN_AUTHORIZED", "RESOLVED", "REJECTED"],
  RETURN_AUTHORIZED: ["RESOLVED", "REJECTED", "CLOSED"],
  RESOLVED: [],
  REJECTED: [],
  CLOSED: [],
};

const statusLabels: Record<CaseStatus, string> = {
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under review",
  RETURN_AUTHORIZED: "Return authorized",
  RESOLVED: "Resolved",
  REJECTED: "Rejected",
  CLOSED: "Closed",
};

function formatDate(value: string | null) {
  if (!value) return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not available" : date.toLocaleString();
}

function CustomerOrderCasesWorkspace() {
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [selectedCase, setSelectedCase] = useState<CaseDetail | null>(null);
  const [filter, setFilter] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadCases = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const query = filter
        ? `?status=${encodeURIComponent(filter)}`
        : "";
      const result = await authenticatedFetch<CaseItem[]>(
        `/admin/marketplace/order-cases${query}`,
      );
      setCases(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load customer order cases.",
      );
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  async function openCase(caseId: string) {
    setDetailLoading(true);
    setError("");
    setMessage("");

    try {
      const result = await authenticatedFetch<CaseDetail>(
        `/admin/marketplace/order-cases/${caseId}`,
      );
      setSelectedCase(result);
      setNote("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load the selected customer case.",
      );
    } finally {
      setDetailLoading(false);
    }
  }

  async function updateCaseStatus(nextStatus: CaseStatus) {
    if (!selectedCase || saving) return;

    const auditNote = note.trim();
    const noteRequired = [
      "RETURN_AUTHORIZED",
      "RESOLVED",
      "REJECTED",
    ].includes(nextStatus);

    if (noteRequired && !auditNote) {
      setError("Enter an audit note before applying this case decision.");
      return;
    }

    if (auditNote.length > 1000) {
      setError("The audit note cannot exceed 1,000 characters.");
      return;
    }

    if (
      nextStatus === "RETURN_AUTHORIZED" &&
      !selectedCase.returnRequested
    ) {
      setError("A return cannot be authorized unless the customer requested one.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    try {
      await authenticatedFetch<CaseDetail>(
        `/admin/marketplace/order-cases/${selectedCase.id}/status`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: nextStatus,
            note: auditNote || undefined,
          }),
        },
      );

      await loadCases();
      await openCase(selectedCase.id);
      setMessage(`Case updated to ${statusLabels[nextStatus]}.`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update the customer case.",
      );
    } finally {
      setSaving(false);
    }
  }

  const availableActions = selectedCase
    ? statusActions[selectedCase.status].filter(
        (action) =>
          action !== "RETURN_AUTHORIZED" || selectedCase.returnRequested,
      )
    : [];

  return (
    <main className="min-h-screen space-y-6 bg-[#F5F7FB] px-4 py-8 text-slate-800 sm:px-8">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">
          Customer order cases
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Review customer complaints, inspect case history, and record
          decisions. Return authorization sets a dispatch deadline; it does
          not automatically issue a refund or change seller settlement.
        </p>
      </header>

      {message && (
        <p
          role="status"
          className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800"
        >
          {message}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Submitted cases
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Showing up to 200 cases, newest submissions first.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="caseStatusFilter"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Filter by status
              </label>
              <select
                id="caseStatusFilter"
                value={filter}
                onChange={(event) => {
                  setFilter(event.target.value);
                  setSelectedCase(null);
                }}
                disabled={loading || saving}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">All statuses</option>
                {statuses.map((status) => (
                  <option key={status} value={status}>
                    {statusLabels[status]}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void loadCases()}
              disabled={loading || saving}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Refresh
            </button>
          </div>
        </div>

        {loading ? (
          <p className="py-8 text-sm text-slate-500">Loading cases...</p>
        ) : cases.length === 0 ? (
          <p className="py-8 text-sm text-slate-500">
            No customer cases found for this filter.
          </p>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3">Order</th>
                  <th className="px-3 py-3">Reason</th>
                  <th className="px-3 py-3">Return requested</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Submitted</th>
                  <th className="px-3 py-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((item) => (
                  <tr
                    key={item.id}
                    className={`border-b border-slate-100 ${
                      selectedCase?.id === item.id ? "bg-blue-50" : ""
                    }`}
                  >
                    <td className="px-3 py-3 font-semibold text-slate-900">
                      {item.orderNumber}
                    </td>
                    <td className="px-3 py-3">{item.reason.replaceAll("_", " ")}</td>
                    <td className="px-3 py-3">
                      {item.returnRequested ? "Yes" : "No"}
                    </td>
                    <td className="px-3 py-3">
                      {statusLabels[item.status] ?? item.status}
                    </td>
                    <td className="px-3 py-3">
                      {formatDate(item.submittedAt)}
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => void openCase(item.id)}
                        disabled={detailLoading || saving}
                        className="font-semibold text-blue-700 hover:underline disabled:opacity-50"
                      >
                        Review case
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {detailLoading && (
        <p className="text-sm text-slate-500">Loading case details...</p>
      )}

      {selectedCase && !detailLoading && (
        <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Case details — {selectedCase.orderNumber}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Case ID: {selectedCase.id}
              </p>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              {statusLabels[selectedCase.status] ?? selectedCase.status}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500">
                Complaint reason
              </p>
              <p className="mt-1 text-sm font-medium">
                {selectedCase.reason.replaceAll("_", " ")}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500">
                Return requested
              </p>
              <p className="mt-1 text-sm font-medium">
                {selectedCase.returnRequested ? "Yes" : "No"}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500">
                Submitted
              </p>
              <p className="mt-1 text-sm">{formatDate(selectedCase.submittedAt)}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500">
                Last updated
              </p>
              <p className="mt-1 text-sm">{formatDate(selectedCase.updatedAt)}</p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Customer description
            </h3>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
              {selectedCase.description}
            </p>
          </div>

          {(selectedCase.returnAuthorizedAt ||
            selectedCase.returnDispatchDeadlineAt) && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <h3 className="text-sm font-semibold text-amber-900">
                Return dispatch information
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-amber-800">Return authorized</p>
                  <p className="mt-1 text-sm font-medium text-amber-950">
                    {formatDate(selectedCase.returnAuthorizedAt)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-amber-800">Dispatch deadline</p>
                  <p className="mt-1 text-sm font-medium text-amber-950">
                    {formatDate(selectedCase.returnDispatchDeadlineAt)}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-5 text-amber-800">
                The deadline uses the configured working-day policy. Saturdays
                and Sundays are excluded; public holidays are not yet excluded.
              </p>
            </div>
          )}

          <div className="space-y-3 border-t border-slate-100 pt-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Case decision
            </h3>

            {availableActions.length > 0 ? (
              <>
                <div>
                  <label
                    htmlFor="caseAuditNote"
                    className="mb-1 block text-xs font-semibold text-slate-600"
                  >
                    Audit note
                  </label>
                  <textarea
                    id="caseAuditNote"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={1000}
                    rows={3}
                    disabled={saving}
                    placeholder="Record the reason for your decision..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Required for return authorization, resolution, and rejection.
                    Maximum 1,000 characters.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {availableActions.map((action) => (
                    <button
                      key={action}
                      type="button"
                      onClick={() => void updateCaseStatus(action)}
                      disabled={saving}
                      className="rounded-lg bg-[#08205B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#123477] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {saving
                        ? "Saving..."
                        : action === "UNDER_REVIEW"
                          ? "Start review"
                          : action === "RETURN_AUTHORIZED"
                            ? "Authorize return"
                            : action === "RESOLVED"
                              ? "Mark resolved"
                              : action === "REJECTED"
                                ? "Reject case"
                                : "Close case"}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-500">
                This case is in a terminal status. No further status actions are available.
              </p>
            )}
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Case history
            </h3>
            {selectedCase.history.length === 0 ? (
              <p className="text-sm text-slate-500">
                No history entries are available.
              </p>
            ) : (
              <ol className="space-y-3">
                {selectedCase.history.map((entry) => (
                  <li
                    key={entry.id}
                    className="rounded-lg border border-slate-200 p-3"
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      {entry.fromStatus
                        ? `${entry.fromStatus.replaceAll("_", " ")} → `
                        : ""}
                      {entry.toStatus.replaceAll("_", " ")}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatDate(entry.createdAt)}
                    </p>
                    {entry.note && (
                      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">
                        {entry.note}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      )}
    </main>
  );
}

export default function MarketplaceOrderCasesPage() {
  return (
    <ProtectedRoute roles={["SUPER_ADMIN"]}>
      <CustomerOrderCasesWorkspace />
    </ProtectedRoute>
  );
}