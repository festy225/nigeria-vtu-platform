'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ProtectedRoute } from '@/components/protected-route';
import { useAuth } from '@/components/providers/auth-provider';
import { ApiError, api, type SellerApplication, type SellerKycDetails, type SellerKycDocument, type SellerKycDocumentType, type SellerKycVerification } from '@/lib/api';

const documentOptions: Array<{ value: SellerKycDocumentType; label: string }> = [
  { value: 'IDENTITY_DOCUMENT', label: 'Identity document' },
  { value: 'ADDRESS_PROOF', label: 'Proof of address' },
  { value: 'BUSINESS_PROOF', label: 'Business proof' },
];

function SellerKycOnboarding() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const refreshUserRef = useRef(refreshUser);
  const [application, setApplication] = useState<SellerApplication | null>(null);
  const [verification, setVerification] = useState<SellerKycVerification | null>(null);
  const [details, setDetails] = useState<SellerKycDetails | null>(null);
  const [documents, setDocuments] = useState<SellerKycDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [documentType, setDocumentType] = useState<SellerKycDocumentType>('IDENTITY_DOCUMENT');

  useEffect(() => {
    refreshUserRef.current = refreshUser;
  }, [refreshUser]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const sellerApplication = await api.getSellerApplication();
        if (!active) return;
        setApplication(sellerApplication);
        if (sellerApplication.onboarding_status !== 'APPROVED') return;

        let currentVerification: SellerKycVerification | null;
        try {
          currentVerification = await api.getSellerKycStatus();
        } catch (reason) {
          if (reason instanceof ApiError && reason.status === 404) {
            currentVerification = null;
          } else {
            throw reason;
          }
        }
        if (!active) return;
        setVerification(currentVerification);
        if (currentVerification?.status === 'VERIFIED') {
          try {
            await refreshUserRef.current();
          } catch {
            if (active) {
              setError('KYC is verified, but your seller session could not be refreshed. Sign in again before opening the seller dashboard.');
            }
          }
        }
        if (!currentVerification) return;

        const [currentDetails, currentDocuments] = await Promise.all([
          api.getSellerKycDetails().catch((reason: unknown) => {
            if (reason instanceof ApiError && reason.status === 404) return null;
            throw reason;
          }),
          api.getSellerKycDocuments(),
        ]);
        if (active) {
          setDetails(currentDetails);
          setDocuments(currentDocuments);
        }
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : 'Unable to load seller KYC.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function initiate() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const current = await api.initiateSellerKyc();
      setVerification(current);
      const [currentDetails, currentDocuments] = await Promise.all([
        api.getSellerKycDetails().catch((reason: unknown) => {
          if (reason instanceof ApiError && reason.status === 404) return null;
          throw reason;
        }),
        api.getSellerKycDocuments(),
      ]);
      setDetails(currentDetails);
      setDocuments(currentDocuments);
      setMessage('Your KYC file is ready. Add identity and address information and upload the supporting documents.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to start KYC.');
    } finally {
      setBusy(false);
    }
  }

  async function saveDetails(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const saved = await api.saveSellerKycDetails({
        legalName: String(form.get('legalName') ?? ''),
        identityDocumentType: String(form.get('identityDocumentType') ?? ''),
        addressLine: String(form.get('addressLine') ?? ''),
        city: String(form.get('city') ?? ''),
        stateProvince: String(form.get('stateProvince') ?? ''),
        postalCode: String(form.get('postalCode') ?? ''),
        countryCode: String(form.get('countryCode') ?? ''),
      });
      setDetails(saved);
      setMessage('Identity and address information saved.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save KYC information.');
    } finally {
      setBusy(false);
    }
  }

  async function uploadDocument(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const uploaded = await api.uploadSellerKycDocument(documentType, file);
      setDocuments((current) => [uploaded, ...current]);
      setMessage(`${uploaded.original_filename} uploaded securely.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to upload this document.');
    } finally {
      setBusy(false);
      input.value = '';
    }
  }

  async function submitForReview() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await api.submitSellerKycForReview();
      setVerification(result);
      setMessage('Your documents and information were submitted to CHIMZO for review.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to submit KYC for review.');
    } finally {
      setBusy(false);
    }
  }

  async function openSellerDashboard() {
    setBusy(true);
    setError('');
    try {
      await refreshUser();
      router.push('/dashboard/business/seller/dashboard');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to refresh seller access.');
    } finally {
      setBusy(false);
    }
  }

  const canEdit = verification?.status === 'PENDING' ||
    verification?.status === 'MORE_INFORMATION_REQUIRED';
  const hasIdentity = documents.some((item) =>
    item.document_type === 'IDENTITY_DOCUMENT' && item.verification_status !== 'REJECTED',
  );
  const hasAddress = documents.some((item) =>
    item.document_type === 'ADDRESS_PROOF' && item.verification_status !== 'REJECTED',
  );
  const hasRequiredCertificate = application?.business_registration_status !== 'REGISTERED' ||
    documents.some((item) =>
      item.document_type === 'CAC_CERTIFICATE' && item.verification_status !== 'REJECTED',
    );

  if (loading) {
    return <p role="status" className="rounded-lg border bg-white p-6 text-sm text-slate-600">Loading KYC onboarding...</p>;
  }

  if (error && !application) {
    return <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-5 text-sm text-red-700">{error}</p>;
  }

  if (application?.onboarding_status !== 'APPROVED') {
    return (
      <section className="space-y-4 rounded-xl border border-amber-200 bg-white p-6">
        <h1 className="text-xl font-bold text-[#08205B]">Seller application approval required</h1>
        <p className="text-sm leading-6 text-slate-600">Only an approved retailer application can start KYC. Your application status is {application?.onboarding_status?.replaceAll('_', ' ') ?? 'unavailable'}.</p>
        <Link href="/dashboard/business/seller" className="inline-flex rounded-md bg-[#08205B] px-4 py-2.5 text-sm font-semibold text-white">View seller application</Link>
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#2F80ED]">Seller onboarding</p>
        <h1 className="mt-2 text-3xl font-bold text-[#08205B]">Identity & business verification</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">Complete basic identity and address verification for {application.business_name}. BVN and payout bank details are not part of this step.</p>
      </header>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{message}</p>}

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#08205B]">Verification progress</h2>
            <p className="mt-1 text-sm text-slate-600">Application approved · {application.business_registration_status === 'REGISTERED' ? 'Registered business' : 'Individual or unregistered business'}</p>
          </div>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">{verification?.status.replaceAll('_', ' ') ?? 'NOT STARTED'}</span>
        </div>
        {verification?.reviewerNote && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Information or correction requested</p>
            <p className="mt-1 whitespace-pre-wrap">{verification.reviewerNote}</p>
          </div>
        )}
        {verification?.status === 'VERIFIED' ? (
          <div className="mt-5">
            <p className="text-sm text-emerald-700">Your KYC verification is complete. Seller dashboard access is enabled.</p>
            <button type="button" onClick={() => void openSellerDashboard()} disabled={busy} className="mt-4 inline-flex rounded-md bg-[#08205B] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Opening seller dashboard...' : 'Open seller dashboard'}</button>
          </div>
        ) : !verification ? (
          <button type="button" onClick={() => void initiate()} disabled={busy} className="mt-5 rounded-md bg-[#08205B] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Starting...' : 'Start KYC'}</button>
        ) : verification.status === 'IN_REVIEW' ? (
          <p className="mt-4 text-sm text-slate-600">Your information is in CHIMZO’s administrator review queue. No external provider submission is represented here.</p>
        ) : verification.status === 'REJECTED' ? (
          <p className="mt-4 text-sm text-red-700">This KYC application was rejected. Contact seller support for the next step.</p>
        ) : (
          <p className="mt-4 text-sm text-slate-600">Add your identity and address details and upload the required supporting documents. You can update them if more information is requested.</p>
        )}
      </section>

      {verification && verification.status !== 'VERIFIED' && verification.status !== 'REJECTED' && (
        <>
          <form onSubmit={(event) => void saveDetails(event)} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
            <div>
              <h2 className="text-lg font-bold text-[#08205B]">Identity and address</h2>
              <p className="mt-1 text-sm text-slate-600">Enter your personal identity and residential address. Do not enter BVN or bank account information.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">Full legal name<input name="legalName" required minLength={2} maxLength={200} defaultValue={details?.legal_name ?? ''} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" /></label>
              <label className="text-sm font-medium text-slate-700">Identity document type<input name="identityDocumentType" required minLength={2} maxLength={80} defaultValue={details?.identity_document_type ?? ''} placeholder="Use the type shown on your document" className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" /></label>
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">Residential address<input name="addressLine" required minLength={5} maxLength={500} defaultValue={details?.address_line ?? ''} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" /></label>
              <label className="text-sm font-medium text-slate-700">City<input name="city" required maxLength={120} defaultValue={details?.city ?? ''} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" /></label>
              <label className="text-sm font-medium text-slate-700">State / province<input name="stateProvince" required maxLength={120} defaultValue={details?.state_province ?? ''} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" /></label>
              <label className="text-sm font-medium text-slate-700">Postal code (optional)<input name="postalCode" maxLength={30} defaultValue={details?.postal_code ?? ''} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" /></label>
              <label className="text-sm font-medium text-slate-700">Country code<input name="countryCode" required minLength={2} maxLength={3} defaultValue={details?.country_code ?? 'NG'} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 uppercase" /></label>
            </div>
            <button type="submit" disabled={busy || !canEdit} className="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-[#08205B] disabled:opacity-50">{busy ? 'Saving...' : 'Save identity and address'}</button>
          </form>

          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
            <div>
              <h2 className="text-lg font-bold text-[#08205B]">Supporting documents</h2>
              <p className="mt-1 text-sm text-slate-600">PDF, JPEG or PNG up to 10 MB per document. Uploads are stored privately and only available to you and authorized administrators.</p>
            </div>
            {canEdit && (
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-sm font-medium text-slate-700">Document type
                  <select value={documentType} onChange={(event) => setDocumentType(event.target.value as SellerKycDocumentType)} className="mt-1 block rounded-md border border-slate-300 px-3 py-2">
                    {documentOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    {application.business_registration_status === 'REGISTERED' && <option value="CAC_CERTIFICATE">CAC certificate</option>}
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700">Choose file
                  <input type="file" accept="application/pdf,image/jpeg,image/png" disabled={busy} onChange={(event) => void uploadDocument(event)} className="mt-1 block max-w-full text-sm" />
                </label>
              </div>
            )}
            {documents.length ? (
              <ul className="divide-y divide-slate-100">
                {documents.map((document) => (
                  <li key={document.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{document.original_filename}</p>
                      <p className="text-xs text-slate-500">{document.document_type.replaceAll('_', ' ')} · {document.verification_status.replaceAll('_', ' ')}</p>
                      {document.reviewer_note && <p className="mt-1 text-xs text-red-700">{document.reviewer_note}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-500">No KYC documents uploaded yet.</p>}
            {canEdit && (
              <button type="button" onClick={() => void submitForReview()} disabled={busy || !details || !hasIdentity || !hasAddress || !hasRequiredCertificate} className="rounded-md bg-[#08205B] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                {busy ? 'Submitting...' : 'Submit KYC for review'}
              </button>
            )}
            {application.business_registration_status === 'REGISTERED' && <p className="text-xs text-slate-500">A CAC certificate is required for a business marked as registered. It is not required for individual or unregistered sellers.</p>}
          </section>
        </>
      )}
    </div>
  );
}

export default function SellerKycOnboardingPage() {
  return (
    <ProtectedRoute>
      <SellerKycOnboarding />
    </ProtectedRoute>
  );
}
