'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, BadgeCheck, CalendarDays, Check, CircleCheck, Clock, CreditCard, Eye, EyeOff, FileText, Info, Leaf, LockKeyhole, Pencil, ShieldCheck, Store, UserRound, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { profileSections, type ProfileField, type ProfileReview, type ProfileSection, type ProfileValues } from '@/lib/vendor-profile-review';

type Review = Pick<ProfileReview, 'status' | 'submittedAt' | 'reviewedAt' | 'reason'>;
type Profile = ProfileValues & {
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
const sectionOrder = Object.keys(sections) as ProfileSection[];
const fields = sectionOrder.flatMap(section => [...profileSections[section]]);

function normalize(field: ProfileField, value: string) {
  const trimmed = value.trim();
  if (field === 'email' || field === 'upiId') return trimmed.toLowerCase();
  return ['panNumber', 'gstNumber', 'ifscCode'].includes(field) ? trimmed.toUpperCase() : trimmed;
}

function headers() {
  const token = localStorage.getItem('adminToken');
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export function ProfileDetails() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadingError, setLoadingError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ProfileValues>({});
  const [errors, setErrors] = useState<ProfileValues>({});
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [verifyBank, setVerifyBank] = useState(false);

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

  const changesFor = (section: ProfileSection): ProfileValues => {
    if (!profile || profile.reviews?.[section]?.status === 'pending') return {};
    return Object.fromEntries(profileSections[section].flatMap(field => {
      const value = normalize(field, draft[field] ?? '');
      return (section === 'bank' && verifyBank) || value !== normalize(field, profile[field] ?? '') ? [[field, value]] : [];
    }));
  };
  const changed = editing ? sectionOrder.map(section => ({ section, changes: changesFor(section) }))
    .filter(({ changes }) => Object.keys(changes).length > 0) : [];

  function closeEditor() {
    setEditing(false);
    setDraft({});
    setErrors({});
    setRevealed(false);
    setVerifyBank(false);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!editing || saving || !changed.length) return;
    setSaving(true);
    setErrors({});
    setMessage('');
    let submitted = 0;
    const issues: string[] = [];
    const fieldErrors: ProfileValues = {};
    try {
      for (const { section, changes } of changed) {
        try {
          const response = await fetch('/api/admin/vendor/profile', {
            method: 'PUT', headers: headers(), body: JSON.stringify({ section, changes }),
          });
          const result = await response.json();
          if (!response.ok) {
            Object.assign(fieldErrors, result.fieldErrors);
            throw new Error(result.error || 'Unable to submit changes.');
          }
          if (result.review?.status !== 'pending') throw new Error('No review request was confirmed.');
          setProfile(current => current ? { ...current, reviews: { ...current.reviews, [section]: result.review } } : current);
          submitted += 1;
        } catch (error) {
          issues.push(`${sections[section].title}: ${error instanceof Error ? error.message : 'Unable to submit changes.'}`);
        }
      }
      if (issues.length) {
        setErrors(fieldErrors);
        setMessage(`${submitted ? 'Some changes were submitted for approval. ' : ''}${issues.join(' ')}`);
      } else {
        closeEditor();
      }
    } finally {
      setSaving(false);
    }
  }

  if (loadingError) return <p role="alert" className="text-sm text-destructive">{loadingError}{' '}
    <button type="button" className="underline" onClick={() => { setLoadingError(''); setAttempt(value => value + 1); }}>Retry</button></p>;
  if (!profile) return <p role="status" className="text-sm text-muted-foreground">Loading profile details…</p>;

  const lastUpdated = sectionOrder.map(section => profile.reviews?.[section]?.submittedAt)
    .filter((value): value is Date | string => Boolean(value))
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0];
  const anyEditable = sectionOrder.some(section => profile.reviews?.[section]?.status !== 'pending');

  return <div className="space-y-3">
    <header className="relative isolate flex min-h-20 items-center gap-3 overflow-hidden rounded-xl border border-emerald-100 bg-emerald-50 p-3 sm:gap-4 sm:px-4">
      <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-800"><Store className="size-7" /></span>
      <div className="sm:pr-40">
        <h1 className="text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">Profile &amp; Bank Details</h1>
        <p className="text-xs text-slate-700 sm:text-sm">Your personal, tax and bank information for payouts</p>
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 hidden w-40 items-end justify-end gap-1 pr-4 sm:flex">
        <Leaf className="absolute bottom-1 left-3 size-12 -rotate-45 text-emerald-200" />
        <ShieldCheck className="z-10 mb-1 size-14 fill-emerald-600 text-emerald-100" />
        <Wallet className="z-10 -mb-2 size-12 -rotate-12 fill-sky-300 text-sky-600" />
      </div>
    </header>
    <form className="space-y-2" noValidate onSubmit={event => void save(event)}>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
          {editing ? <Pencil className="size-3.5" /> : <LockKeyhole className="size-3.5" />}
          {editing ? 'Editing mode' : 'Read-only mode (default)'}
        </span>
        {editing ? <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => { closeEditor(); setMessage(''); }}>Cancel</Button>
          <Button type="submit" size="sm" disabled={saving || !changed.length} className="bg-emerald-700 text-white hover:bg-emerald-800">
            <Check className="size-4" /> {saving ? 'Saving…' : 'Save changes'}
          </Button>
        </div> : <Button type="button" variant="outline" size="sm" disabled={!anyEditable} onClick={() => {
          setDraft(Object.fromEntries(fields.map(field => [field, profile[field] ?? ''])));
          setMessage(''); setRevealed(false); setEditing(true);
        }}><Pencil className="size-4" /> Edit</Button>}
      </div>
      {sectionOrder.map(section => {
      const { title, description, icon: Icon, color } = sections[section];
      const review = profile.reviews?.[section];
      const pending = review?.status === 'pending';
      const open = editing && !pending;
      return <section key={section} aria-labelledby={`heading-${section}`} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 p-3 sm:px-4">
          <div className={`grid size-9 shrink-0 place-items-center rounded-full ${color}`}><Icon className="size-4" aria-hidden="true" /></div>
          <div className="flex flex-wrap items-start justify-between gap-1">
            <div>
              <h2 id={`heading-${section}`} className="text-sm font-semibold text-slate-950">{title}</h2>
              <p className="text-xs text-slate-600">{description}</p>
            </div>
            {section === 'bank' && profile.payoutVerifiedAt && <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800">Verified payout details</span>}
          </div>
          <div className={`col-span-2 grid gap-x-4 gap-y-2 sm:col-span-1 sm:col-start-2 sm:grid-cols-2 ${section === 'personal' || (section === 'bank' && open) ? 'lg:grid-cols-3' : ''}`}>
            {profileSections[section].map(field => {
              const value = open ? draft[field] ?? '' : profile[field] ?? '';
              const account = field === 'accountNumber';
              const visible = !account || open || revealed;
              return <div key={field} className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
                  <label htmlFor={`profile-${field}`} className="text-xs font-medium uppercase tracking-wide text-slate-600">{labels[field]}</label>
                  {field === 'email' && profile.emailVerified && (!open || normalize(field, value) === normalize(field, profile.email ?? '')) && <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><Check className="size-3" /> Verified</span>}
                  {!open && account && value && <button type="button" onClick={() => setRevealed(current => !current)} className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 underline-offset-2 hover:underline">{visible ? <EyeOff className="size-3" /> : <Eye className="size-3" />}{visible ? 'Mask' : 'Show'}</button>}
                </div>
                <Input id={`profile-${field}`} type={field === 'email' ? 'email' : field === 'phone' ? 'tel' : 'text'}
                  inputMode={account || field === 'phone' ? 'numeric' : undefined}
                  autoComplete="off" readOnly={!open} disabled={open && saving}
                  className={`h-8 text-sm ${!open ? 'bg-slate-50 text-slate-800' : 'bg-white text-slate-950'}`}
                  value={visible || !value ? value : `•••• ${value.slice(-4)}`}
                  placeholder={open ? `Enter ${labels[field]}` : 'Not provided'}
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
          {open && section === 'bank' && !profile.payoutVerifiedAt && profileSections.bank.some(field => profile[field]) &&
            <label className="col-span-2 flex items-center gap-2 text-xs text-slate-700 sm:col-span-1 sm:col-start-2">
              <input type="checkbox" checked={verifyBank} disabled={saving} onChange={event => setVerifyBank(event.target.checked)} />
              Submit existing payout details for verification
            </label>}
        </div>
        {(review || section === 'bank') && <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-600" aria-live="polite">
          {pending && <p className="flex items-center gap-1.5 text-amber-800"><Clock className="size-3.5 shrink-0" /> Awaiting Super Admin approval. Current details remain in use.</p>}
          {review?.status === 'rejected' && <p className="text-destructive">Changes rejected{review.reason ? `: ${review.reason}` : '.'}</p>}
          {review?.status === 'approved' && <p className="text-emerald-800">Changes approved</p>}
          {section === 'bank' && <p className="flex items-center gap-1.5"><ShieldCheck className="size-3.5 shrink-0 text-emerald-700" />{profile.payoutVerifiedAt ? `Last verified: ${stamp(profile.payoutVerifiedAt)}` : 'Payouts require verified details.'}</p>}
          {review && <p className="flex items-center gap-1.5"><Clock className="size-3.5" /> Last updated: {stamp(review.submittedAt)}</p>}
        </div>}
      </section>;
      })}
      {editing && <p className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900"><Info className="size-4 shrink-0" /> Saved changes go to Super Admin for approval. Until then, only previously verified payout details can be used.</p>}
      {message && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{message}</p>}
    </form>
    <aside aria-label="Profile approval guide" className="grid gap-2 lg:grid-cols-3">
      <div className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-blue-950">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="size-4 text-emerald-700" /> Approval workflow</h2>
        <ol className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
          {['Edit details', 'Submit for approval', 'Go live after approval'].map((step, index) => <li key={step} className="relative">
            {index > 0 && <ArrowRight aria-hidden="true" className="absolute top-1 left-0 size-3.5 -translate-x-1/2 text-blue-700" />}
            <span className={`mx-auto mb-1 grid size-5 place-items-center rounded-full text-white ${index === 2 ? 'bg-slate-600' : 'bg-emerald-700'}`}>{index + 1}</span>{step}
          </li>)}
        </ol>
      </div>
      <div className="rounded-xl border border-violet-100 bg-violet-50 p-3 text-violet-950">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Clock className="size-4" /> After saving</h2>
        <p className="mt-1 text-xs">Each saved section shows the date and time it was submitted for approval.</p>
        <p className="mt-2 flex items-center gap-2 rounded-lg bg-violet-100 px-2 py-1 text-xs"><CalendarDays className="size-4 shrink-0" /> {lastUpdated ? `Last updated: ${stamp(lastUpdated)}` : 'No changes submitted yet'}</p>
      </div>
      <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-emerald-950">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><BadgeCheck className="size-4" /> Key points</h2>
        <ul className="mt-1 space-y-1 text-xs">
          {['Fields are read-only until you select Edit.', 'Changes need Super Admin approval.', 'Payouts require verified bank or UPI details.'].map(text => <li key={text} className="flex items-start gap-2"><CircleCheck className="size-3.5 shrink-0 text-emerald-700" /> {text}</li>)}
        </ul>
      </div>
    </aside>
  </div>;
}
