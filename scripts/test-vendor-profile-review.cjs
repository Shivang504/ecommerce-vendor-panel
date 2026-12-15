const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { ObjectId } = require('mongodb');
const ts = require('typescript');

const vendorId = new ObjectId('000000000000000000000001');
const adminId = new ObjectId('000000000000000000000002');
const withdrawalId = new ObjectId('000000000000000000000003');
const vendorRoot = path.resolve(__dirname, '..');
const adminRoot = path.resolve(vendorRoot, '../ecommerce-admin-panel');
const bank = { accountHolderName: 'Test Vendor', accountNumber: '1234567890', ifscCode: 'TEST0123456', upiId: 'vendor@testbank' };
const nextBank = { ...bank, accountNumber: '0234567890' };

function load(repo, file, mocks = {}) {
  const full = path.join(repo, file);
  const compiled = ts.transpileModule(readFileSync(full, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', compiled)(name => mocks[name] ?? require(name), exports);
  return exports;
}

function get(record, key) {
  return key.split('.').reduce((obj, part) => obj?.[part], record);
}

function set(record, key, value) {
  const parts = key.split('.');
  const tail = parts.pop();
  const obj = parts.reduce((parent, part) => parent[part] ??= {}, record);
  obj[tail] = value;
}

function eq(a, b) {
  return a instanceof ObjectId && b instanceof ObjectId ? a.equals(b) : a === b;
}

function matches(record, filter) {
  return Object.entries(filter).every(([key, value]) => {
    const actual = get(record, key);
    if (key === '$or') return value.some(query => matches(record, query));
    if (value && Object.hasOwn(value, '$ne')) return !eq(actual, value.$ne);
    if (value && Object.hasOwn(value, '$exists')) return (actual !== undefined) === value.$exists;
    if (value && Object.hasOwn(value, '$gte')) return actual >= value.$gte;
    if (value && Object.hasOwn(value, '$regex')) return new RegExp(value.$regex, value.$options).test(actual);
    return eq(actual, value);
  });
}

function fixture() {
  const vendor = {
    _id: vendorId, ownerName: 'Test Vendor', email: 'vendor@example.test', status: 'approved', walletBalance: 1000,
    ...bank,
  };
  const withdrawal = {
    _id: withdrawalId, vendorId, amount: 100, status: 'pending', paymentMethod: 'bank', accountDetails: { ...bank },
  };
  const rows = { vendors: [vendor], withdrawals: [withdrawal] };
  const db = {
    collection(name) {
      return {
        findOne: async filter => rows[name].find(row => matches(row, filter)) ?? null,
        find: filter => ({ toArray: async () => rows[name].filter(row => matches(row, filter)) }),
        updateOne: async (filter, update) => {
          const row = rows[name].find(candidate => matches(candidate, filter));
          if (!row) return { matchedCount: 0 };
          for (const [key, value] of Object.entries(update.$set ?? {})) set(row, key, value);
          for (const [key, value] of Object.entries(update.$inc ?? {})) set(row, key, (get(row, key) || 0) + value);
          return { matchedCount: 1 };
        },
      };
    },
  };
  const profile = load(vendorRoot, 'lib/vendor-profile-review.ts');
  const auth = {
    getUserFromRequest: request => ({ id: request.role === 'vendor' ? vendorId.toString() : adminId.toString(), role: request.role }),
    isVendor: user => user.role === 'vendor',
    isAdmin: user => ['admin', 'superadmin'].includes(user.role),
    requireSuperAdminAuth: request => request.role === 'superadmin' ? null : Response.json({ error: 'Forbidden' }, { status: 403 }),
  };
  const mocks = {
    'next/server': { NextResponse: Response },
    '@/lib/auth': auth,
    '@/lib/vendor-profile-review': profile,
    '@/lib/india-tax-ids': { isValidIndianGstin: () => true, isValidIndianPan: () => true },
    '@/lib/duplicate-email': load(vendorRoot, 'lib/duplicate-email.ts'),
    '@/lib/models/notification': { createNotification: async () => {} },
    '@/lib/mongodb': { connectToDatabase: async () => ({
      db, client: { startSession: () => ({ withTransaction: callback => callback(), endSession: async () => {} }) },
    }) },
  };
  return {
    vendor, withdrawal, profile, rows,
    vendorRoute: load(vendorRoot, 'app/api/admin/vendor/profile/route.ts', mocks),
    adminRoute: load(adminRoot, 'app/api/admin/vendors/profile-reviews/route.ts', mocks),
    payoutRoute: load(adminRoot, 'app/api/admin/withdrawals/[id]/route.ts', mocks),
  };
}

const request = (role, payload = {}) => ({ role, json: async () => payload });
const submit = (f, section, changes) => f.vendorRoute.PUT(request('vendor', { section, changes }));
const decide = (f, section, action, other = {}, role = 'superadmin') =>
  f.adminRoute.PATCH(request(role, { vendorId: vendorId.toString(), id: f.vendor.profileReviews[section].id, section, action, ...other }));
const pay = f => f.payoutRoute.PUT(request('admin', { status: 'approved' }), { params: Promise.resolve({ id: withdrawalId.toString() }) });

test('legacy destinations stay visible but are not payable until reviewed', async () => {
  const f = fixture();
  assert.equal(await pay(f).then(r => r.status), 409);
  assert.equal(f.vendor.walletBalance, 1000);
  assert.equal(await submit(f, 'bank', bank).then(r => r.status), 202);
  assert.equal(await decide(f, 'bank', 'approve', { verified: true }).then(r => r.status), 200);
  assert.equal(await pay(f).then(r => r.status), 200);
  assert.equal(f.vendor.walletBalance, 900);
  assert.equal(await pay(f).then(r => r.status), 409);
  assert.equal(f.vendor.walletBalance, 900);
});

test('pending changes do not go live, cannot be overwritten, and require Super Admin verification', async () => {
  const f = fixture();
  assert.equal(await submit(f, 'bank', nextBank).then(r => r.status), 202);
  assert.equal(f.vendor.accountNumber, bank.accountNumber);
  const data = await f.vendorRoute.GET(request('vendor')).then(r => r.json());
  assert.equal(data.reviews.bank.status, 'pending');
  assert.ok(data.reviews.bank.submittedAt);
  assert.equal(data.reviews.bank.changes, undefined);
  assert.equal(await submit(f, 'bank', nextBank).then(r => r.status), 409);
  assert.equal(await f.adminRoute.GET(request('admin')).then(r => r.status), 403);
  assert.equal(await decide(f, 'bank', 'approve', { verified: true }, 'admin').then(r => r.status), 403);
  assert.equal(await decide(f, 'bank', 'approve').then(r => r.status), 400);
  assert.equal(await decide(f, 'bank', 'approve', { verified: true }).then(r => r.status), 200);
  assert.equal(f.vendor.accountNumber, nextBank.accountNumber);
  assert.equal(await pay(f).then(r => r.status), 409);
  assert.equal(f.vendor.walletBalance, 1000);
  f.withdrawal.accountDetails = nextBank;
  assert.equal(await pay(f).then(r => r.status), 200);
});

test('rejection leaves active details intact and concurrent live edits invalidate an approval', async () => {
  const f = fixture();
  assert.equal(await submit(f, 'personal', { ownerName: 'New Name' }).then(r => r.status), 202);
  f.vendor.ownerName = 'Updated Elsewhere';
  assert.equal(await decide(f, 'personal', 'approve').then(r => r.status), 409);
  assert.equal(await decide(f, 'personal', 'reject', { reason: 'Resubmit against current details' }).then(r => r.status), 200);
  assert.equal(f.vendor.ownerName, 'Updated Elsewhere');
  assert.equal(f.vendor.profileReviews.personal.status, 'rejected');
  assert.ok(f.vendor.profileReviews.personal.reviewedAt);
});

test('a requested email becoming unavailable prevents approval, without changing the live email', async () => {
  const f = fixture();
  assert.equal(await submit(f, 'personal', { email: 'NEW@example.test' }).then(r => r.status), 202);
  f.rows.vendors.push({ _id: new ObjectId(), email: 'New@example.test' });
  assert.equal(await decide(f, 'personal', 'approve').then(r => r.status), 409);
  assert.equal(f.vendor.email, 'vendor@example.test');
});
