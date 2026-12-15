'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { BadgeCheck, Clock, CreditCard, Eye, EyeOff, FileText, LockKeyhole, Mail, Pencil, Phone, ShieldCheck, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { profileSections, type ProfileField, type ProfileReview, type ProfileSection, type ProfileValues } from '@/lib/vendor-profile-review';

type Review = Pick<ProfileReview, 'status' | 'submittedAt' | 'reviewedAt' | 'reason'>;
type Profile = ProfileValues & {
  storeName?: string;
  merchantApproved?: boolean;
  emailVerified?: boolean;
  payoutVerifiedAt?: string;
  reviews?: Partial<Record<ProfileSection, Review>>;
};

const sections = {
  personal: { title: 'Personal & Account Information', description: 'Primary contact details for order alerts and account communications.', icon: UserRound, color: 'bg-indigo-50 text-indigo-800' },
  business: { title: 'Business & Tax Compliance', description: 'Tax registration details used for invoices and filings.', icon: FileText, color: 'bg-amber-50 text-amber-800' },
  bank: { title: 'Bank & UPI Payout Details', description: 'Approved bank and UPI details used for vendor payouts.', icon: CreditCard, color: 'bg-emerald-50 text-emerald-800' },
};
const labels: Record<ProfileField, string> = {
  ownerName: 'Full / legal name', email: 'Email address', phone: 'Phone number', panNumber: 'PAN number',
  gstNumber: 'GSTIN', accountHolderName: 'Account holder name', accountNumber: 'Account number',
  ifscCode: 'IFSC code', upiId: 'UPI ID (VPA)',
};
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const stamp = (time: Date | string) => `${dateTime.format(new Date(time))} IST`;

function headers() {
  const token = localStorage.getItem('adminToken');
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export function ProfileDetails() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadingError, setLoadingError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<ProfileSection | null>(null);
  const [draft, setDraft] = useState<ProfileValues>({});
  const [errors, setErrors] = useState<ProfileValues>({});
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/vendor/profile', { headers: headers(), cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Could not load your vendor profile.');
        const result = await response.json();
        if (!controller.signal.aborted) setProfile(result);
      })
      .catch(error => { if (!controller.signal.aborted) setLoadingError(error.message); });
    return () => controller.abort();
  }, [attempt]);

  async function save(event: FormEvent, section: ProfileSection) {
    event.preventDefault();
    if (!profile || saving || editing !== section) return;
    setSaving(true);
    setErrors({});
    setMessage('');
    try {
      const response = await fetch('/api/admin/vendor/profile', {
        method: 'PUT', headers: headers(), body: JSON.stringify({ section, changes: draft }),
      });
      const result = await response.json();
      if (!response.ok) {
        setErrors(result.fieldErrors || {});
        throw new Error(result.error || 'Unable to submit changes.');
      }
      if (!result.review || result.review.status !== 'pending') throw new Error('The server did not confirm a review request.');
      setProfile(current => current ? { ...current, reviews: { ...current.reviews, [section]: result.review } } : current);
      setEditing(null);
      setDraft({});
      setRevealed(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to submit changes.');
    } finally {
      setSaving(false);
    }
  }

  if (loadingError) return <p role="alert" className="text-sm text-destructive">{loadingError}{' '}
    <button type="button" className="underline" onClick={() => { setLoadingError(''); setAttempt(value => value + 1); }}>Retry</button></p>;
  if (!profile) return <p role="status" className="text-sm text-muted-foreground">Loading profile details…</p>;

  const name = profile.ownerName || profile.storeName || 'Vendor profile';
  const initials = name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();

  return <div className="space-y-5">
    <header className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="h-1 bg-gradient-to-r from-indigo-950 via-indigo-700 to-emerald-600" />
      <div className="flex flex-wrap items-center gap-3 p-5">
        <div aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-xl bg-indigo-950 font-semibold text-white">{initials}</div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="break-words font-semibold text-slate-950">{name}</h2>
            {profile.merchantApproved && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800"><BadgeCheck className="size-3" /> Approved merchant · Tryvvo</span>}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
            {profile.email && <span className="inline-flex items-center gap-1.5 break-all"><Mail className="size-3 shrink-0" /> {profile.email}</span>}
            {profile.phone && <span className="inline-flex items-center gap-1.5"><Phone className="size-3" /> {profile.phone}</span>}
          </div>
        </div>
      </div>
    </header>
    {(Object.keys(sections) as ProfileSection[]).map(section => {
      const { title, description, icon: Icon, color } = sections[section];
      const review = profile.reviews?.[section];
      const open = editing === section;
      const pending = review?.status === 'pending';
      return <form key={section} aria-labelledby={`heading-${section}`} onSubmit={event => void save(event, section)} className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <div className={`grid size-9 shrink-0 place-items-center rounded-xl ${color}`}><Icon className="size-4" aria-hidden="true" /></div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 id={`heading-${section}`} className="text-sm font-semibold text-slate-950">{title}</h2>
                {!open && <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600"><LockKeyhole className="size-3" /> {pending ? 'Pending approval' : 'Read-only'}</span>}
              </div>
              <p className="mt-1 text-xs text-slate-600">{description}</p>
            </div>
          </div>
          {!open && !pending && <Button type="button" variant="outline" size="sm" disabled={editing !== null} onClick={() => {
            setDraft(Object.fromEntries(profileSections[section].map(field => [field, profile[field] ?? ''])));
            setErrors({}); setMessage(''); setEditing(section); setRevealed(false);
          }}><Pencil className="size-3.5" /> {section === 'bank' ? 'Edit details' : 'Edit'}</Button>}
        </div>
        <div className="p-4 sm:p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {profileSections[section].map((field, index) => {
              const value = open ? draft[field] ?? '' : profile[field] ?? '';
              const account = field === 'accountNumber';
              const visible = !account || open || revealed;
              return <div key={field} className="min-w-0">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
                  <label htmlFor={`profile-${field}`} className="text-xs font-medium uppercase tracking-wide text-slate-600">{labels[field]}</label>
                  {!open && field === 'email' && profile.emailVerified && <span className="text-xs font-medium text-emerald-700">Verified</span>}
                  {!open && account && value && <button type="button" onClick={() => setRevealed(current => !current)} className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 underline-offset-2 hover:underline">{visible ? <EyeOff className="size-3" /> : <Eye className="size-3" />}{visible ? 'Mask' : 'Show'}</button>}
                </div>
                <Input id={`profile-${field}`} type={field === 'email' ? 'email' : field === 'phone' ? 'tel' : 'text'}
                  inputMode={account || field === 'phone' ? 'numeric' : undefined}
                  autoFocus={open && index === 0} autoComplete="off" readOnly={!open} disabled={open && saving}
                  className={!open ? 'bg-slate-50 text-slate-800' : 'bg-white text-slate-950'}
                  value={visible || !value ? value : `•••• ${value.slice(-4)}`}
                  placeholder={open ? '' : 'Not provided'}
                  aria-invalid={open && Boolean(errors[field])}
                  aria-describedby={open && errors[field] ? `profile-error-${field}` : undefined}
                  onChange={event => {
                    const input = event.target.value;
                    setDraft(current => ({ ...current, [field]: ['panNumber', 'gstNumber', 'ifscCode'].includes(field) ? input.toUpperCase() : input }));
                  }} />
                {open && errors[field] && <p id={`profile-error-${field}`} className="mt-1 text-xs text-destructive">{errors[field]}</p>}
              </div>;
            })}
          </div>
          {open && <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" disabled={saving}>{saving ? 'Submitting…' : 'Submit for approval'}</Button>
            <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => { setEditing(null); setDraft({}); setMessage(''); }}>Cancel</Button>
            <p className="text-xs text-slate-600">Only approved changes go live.</p>
          </div>}
          {open && message && <p role="alert" className="mt-2 text-sm text-destructive">{message}</p>}
          {(review || section === 'bank') && <div className="mt-4 flex flex-wrap items-start justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600" aria-live="polite">
            <div className="space-y-1">
              {pending && <p className="flex items-center gap-1.5 text-amber-800"><Clock className="size-3.5" /> Awaiting Super Admin approval. Current details remain in use.</p>}
              {review?.status === 'rejected' && <p className="text-destructive">Changes rejected{review.reason ? `: ${review.reason}` : '.'}</p>}
              {review?.status === 'approved' && <p className="text-emerald-800">Changes approved</p>}
              {section === 'bank' && <p className="flex items-center gap-1.5"><ShieldCheck className="size-3.5 text-emerald-700" />{profile.payoutVerifiedAt ? `Last verified: ${stamp(profile.payoutVerifiedAt)}` : 'Payouts require verified details.'}</p>}
            </div>
            {review && <p>Last updated: {stamp(review.reviewedAt || review.submittedAt)}</p>}
          </div>}
        </div>
      </form>;
    })}
  </div>;
}
