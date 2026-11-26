'use client';

import { useCallback, useEffect, useState } from 'react';
import { ProtectedRoute } from '@/components/protected-route';
import { api, type AdminKycApplication, type AdminKycAuditEvent, type SellerKycDocument } from '@/lib/api';

function AdminKycWorkspace() {
  const [applications, setApplications] = useState<AdminKycApplication[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [documents, setDocuments] = useState<SellerKycDocument[]>([]);
  const [audit, setAudit] = useState<AdminKycAuditEvent[]>([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const selected = applications.find((item) => item.id === selectedId) ?? null;
  const canVerify = Boolean(
    selected?.status === 'IN_REVIEW' &&
    selected.details_submitted_at &&
    documents.some((item) =>
      item.document_type === 'IDENTITY_DOCUMENT' &&
      item.verification_status === 'ACCEPTED',
    ) &&
    documents.some((item) =>
      item.document_type === 'ADDRESS_PROOF' &&
      item.verification_status === 'ACCEPTED',
    ) &&
    (selected.business_registration_status !== 'REGISTERED' ||
      documents.some((item) =>
        item.document_type === 'CAC_CERTIFICATE' &&
        item.verification_status === 'ACCEPTED',
      )),
  );

  const loadApplications = useCallback(async () => {
    setError('');
    try {
      const result = await api.getAdminKycApplications();
      setApplications(result);
      setSelectedId((current) =>
        result.some((item) => item.id === current) ? current : result[0]?.id ?? '',
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load KYC applications.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSelected = useCallback(async (verificationId: string) => {
    if (!verificationId) {
      setDocuments([]);
      setAudit([]);
      return;
    }
    setError('');
    try {
      const [nextDocuments, nextAudit] = await Promise.all([
        api.getAdminKycDocuments(verificationId),
        api.getAdminKycAudit(verificationId),
      ]);
      setDocuments(nextDocuments);
      setAudit(nextAudit);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load KYC review data.');
    }
  }, []);

  useEffect(() => { void loadApplications(); }, [loadApplications]);
  useEffect(() => { void loadSelected(selectedId); }, [loadSelected, selectedId]);

  async function downloadDocument(document: SellerKycDocument) {
    if (!selected) return;
    setError('');
    try {
      const blob = await api.downloadAdminKycDocument(selected.id, document.id);
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement('a');
      anchor.href = url;
      anchor.download = document.original_filename;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to download this document.');
    }
  }

  async function reviewDocument(document: SellerKycDocument, decision: 'ACCEPTED' | 'REJECTED') {
    if (!selected) return;
    setBusy(document.id);
    setError('');
    setMessage('');
    try {
      await api.reviewAdminKycDocument(selected.id, document.id, {
        decision,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setMessage(`Document marked ${decision.toLowerCase()}.`);
      await Promise.all([loadSelected(selected.id), loadApplications()]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to review this document.');
    } finally {
      setBusy('');
    }
  }

  async function updateStatus(status: 'IN_REVIEW' | 'VERIFIED' | 'REJECTED' | 'MORE_INFORMATION_REQUIRED') {
    if (!selected) return;
    setBusy('status');
    setError('');
    setMessage('');
    try {
      await api.updateAdminKycStatus(selected.id, {
        status,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setMessage(`KYC status updated to ${status.replaceAll('_', ' ').toLowerCase()}.`);
      await Promise.all([loadSelected(selected.id), loadApplications()]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update KYC status.');
    } finally {
      setBusy('');
    }
  }

  return (
    <main className="space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#2F80ED]">Administrator review</p>
        <h1 className="mt-2 text-3xl font-bold text-[#08205B]">Seller KYC applications</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Review identity and address information, inspect privately stored documents, and request corrections. These controls do not simulate or claim external provider verification. Only an authorized provider result or the non-production test simulator can mark a seller verified.</p>
      </header>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{message}</p>}

      {loading ? (
        <p role="status" className="rounded-lg border bg-white p-6 text-sm text-slate-600">Loading KYC applications...</p>
      ) : applications.length === 0 ? (
        <section className="rounded-xl border bg-white p-6 text-sm text-slate-600">No KYC applications have been started.</section>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(240px,0.8fr)_minmax(0,2fr)]">
          <aside className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="px-2 pb-2 font-bold text-[#08205B]">Applications</h2>
            {applications.map((application) => (
              <button key={application.id} type="button" onClick={() => { setSelectedId(application.id); setNote(''); }} className={`w-full rounded-lg border p-3 text-left ${selectedId === application.id ? 'border-blue-300 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                <span className="block font-semibold text-slate-800">{application.business_name}</span>
                <span className="mt-1 block text-xs text-slate-500">{application.status.replaceAll('_', ' ')} · {application.business_registration_status ?? 'registration not provided'}</span>
              </button>
            ))}
          </aside>

          {selected && (
            <section className="space-y-5">
              <article className="rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-[#08205B]">{selected.business_name}</h2>
                    <p className="mt-1 text-sm text-slate-500">Seller KYC · {selected.status.replaceAll('_', ' ')}</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{selected.business_registration_status ?? 'Registration not provided'}</span>
                </div>
                <dl className="mt-5 grid gap-4 sm:grid-cols-2">
                  <Info label="Legal name" value={selected.legal_name} />
                  <Info label="Identity document type" value={selected.identity_document_type} />
                  <Info label="Residential address" value={selected.address_line} />
                  <Info label="City" value={selected.city} />
                  <Info label="State / province" value={selected.state_province} />
                  <Info label="Postal code" value={selected.postal_code} />
                  <Info label="Country code" value={selected.country_code} />
                  <Info label="Details submitted" value={selected.details_submitted_at ? new Date(selected.details_submitted_at).toLocaleString() : 'Not submitted'} />
                </dl>
                {selected.reviewer_note && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{selected.reviewer_note}</p>}
              </article>

              <article className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="font-bold text-[#08205B]">Submitted documents</h2>
                {documents.length ? (
                  <ul className="mt-3 divide-y divide-slate-100">
                    {documents.map((document) => (
                      <li key={document.id} className="py-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold text-slate-800">{document.original_filename}</p>
                            <p className="mt-1 text-xs text-slate-500">{document.document_type.replaceAll('_', ' ')} · {document.mime_type} · {formatSize(document.size_bytes)}</p>
                            <p className="mt-1 text-xs font-semibold text-slate-700">Status: {document.verification_status}</p>
                            {document.reviewer_note && <p className="mt-1 text-xs text-amber-800">{document.reviewer_note}</p>}
                          </div>
                          <button type="button" onClick={() => void downloadDocument(document)} className="text-sm font-semibold text-blue-700 hover:underline">Secure download</button>
                        </div>
                        {selected.status !== 'VERIFIED' && selected.status !== 'REJECTED' && (
                          <div className="mt-3 flex gap-2">
                            <button type="button" disabled={Boolean(busy)} onClick={() => void reviewDocument(document, 'ACCEPTED')} className="rounded-md border border-emerald-300 px-3 py-1.5 text-xs font-semibold text-emerald-800 disabled:opacity-50">{busy === document.id ? 'Saving...' : 'Accept document'}</button>
                            <button type="button" disabled={Boolean(busy)} onClick={() => void reviewDocument(document, 'REJECTED')} className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-50">Reject and request replacement</button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-3 text-sm text-slate-500">No KYC documents have been uploaded.</p>}
              </article>

              {selected.status !== 'VERIFIED' && selected.status !== 'REJECTED' && (
                <article className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
                  <div>
                    <h2 className="font-bold text-[#08205B]">Review decision</h2>
                    <p className="mt-1 text-sm text-slate-600">Use these actions to continue review, reject the application, or request more information. Verification itself must come from the configured verification process.</p>
                  </div>
                  <label className="block text-sm font-medium text-slate-700">Seller-facing note (do not enter document contents, BVN or bank details)
                    <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={1000} rows={3} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={Boolean(busy)} onClick={() => void updateStatus('IN_REVIEW')} className="rounded-md border px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">Keep in review</button>
                    <button type="button" disabled={Boolean(busy)} onClick={() => void updateStatus('MORE_INFORMATION_REQUIRED')} className="rounded-md border border-amber-300 px-3 py-2 text-sm font-semibold text-amber-900 disabled:opacity-50">Request more information</button>
                    <button type="button" disabled={Boolean(busy)} onClick={() => void updateStatus('REJECTED')} className="rounded-md border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">Reject KYC</button>
                    <button type="button" disabled={Boolean(busy) || !canVerify} onClick={() => void updateStatus('VERIFIED')} className="rounded-md bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">Verify and grant seller access</button>
                  </div>
                  {!canVerify && <p className="text-xs text-slate-500">Verification becomes available after the details are submitted, identity and address documents are accepted, and a CAC certificate is accepted for registered businesses.</p>}
                </article>
              )}

              <article className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="font-bold text-[#08205B]">Audit history</h2>
                {audit.length ? (
                  <ul className="mt-3 space-y-3">
                    {audit.map((event) => <li key={event.id} className="border-l-2 border-blue-200 pl-3 text-sm"><p className="font-semibold text-slate-800">{event.action.replaceAll('_', ' ')}</p><p className="text-xs text-slate-500">{event.previous_status ?? '—'} → {event.next_status ?? '—'} · {new Date(event.created_at).toLocaleString()}</p></li>)}
                  </ul>
                ) : <p className="mt-3 text-sm text-slate-500">No audit entries are available.</p>}
              </article>
            </section>
          )}
        </div>
      )}
    </main>
  );
}

function Info({ label, value }: { label: string; value: string | null | undefined }) {
  return <div><dt className="text-xs font-medium text-slate-500">{label}</dt><dd className="mt-1 break-words text-sm font-semibold text-slate-800">{value || 'Not provided'}</dd></div>;
}

function formatSize(bytes: number | string) {
  const value = Number(bytes);
  return Number.isFinite(value) ? `${(value / 1024 / 1024).toFixed(1)} MB` : 'Size unavailable';
}

export default function AdminKycPage() {
  return <ProtectedRoute roles={['SUPER_ADMIN']}><AdminKycWorkspace /></ProtectedRoute>;
}
