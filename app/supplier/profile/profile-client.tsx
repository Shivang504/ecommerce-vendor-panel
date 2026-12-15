'use client';

import { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { AdminLayout } from '@/components/layout/admin-layout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { PickupAddressesCard } from '@/components/vendor/pickup-addresses-card';
import { ProfileDetails } from './profile-details';

type FieldErrors = Record<string, string>;

export function ProfileClient() {
  const { toast } = useToast();
  const [isVendorUser, setIsVendorUser] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState<FieldErrors>({});
  const [savingPassword, setSavingPassword] = useState(false);
  const [editingPassword, setEditingPassword] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  const [showPassword, setShowPassword] = useState({
    current: false,
    new: false,
    confirm: false,
  });

  useEffect(() => {
    try {
      const token = localStorage.getItem('adminToken');
      if (!token) return;

      const payload = token.split('.')[1];
      if (!payload) return;
      const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
      const decoded = JSON.parse(atob(normalized));
      setIsVendorUser(decoded?.role === 'vendor');
    } catch {
      setIsVendorUser(false);
    }
  }, []);

  const validatePassword = () => {
    const errors: FieldErrors = {};
    if (!passwordForm.currentPassword) {
      errors.currentPassword = 'Current password is required';
    }
    if (!passwordForm.newPassword) {
      errors.newPassword = 'New password is required';
    }
    if (passwordForm.newPassword && passwordForm.newPassword.length < 8) {
      errors.newPassword = 'Password must be at least 8 characters';
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      errors.confirmPassword = 'Passwords do not match';
    }
    setPasswordErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleChangePassword = async () => {
    if (!isVendorUser) return;
    if (!validatePassword()) return;

    try {
      setSavingPassword(true);
      const token = localStorage.getItem('adminToken');
      const response = await fetch('/api/admin/vendor/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        credentials: 'include',
        body: JSON.stringify({
          currentPassword: passwordForm.currentPassword,
          newPassword: passwordForm.newPassword,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Failed to update password');
      }

      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setEditingPassword(false);
      toast({
        title: 'Password updated',
        description: 'Your password has been updated successfully.',
      });
    } catch (error: any) {
      toast({
        title: 'Password update failed',
        description: error?.message || 'Please try again later.',
        variant: 'destructive',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const brandNote = isVendorUser ? null : 'This section is available for vendor accounts only.';

  return (
    <AdminLayout>
      <div className="mx-auto max-w-5xl space-y-5">
        <h1 className="text-2xl font-semibold tracking-tight">Profile &amp; Bank Details</h1>
        <ProfileDetails />
        {isVendorUser && <PickupAddressesCard enabled={isVendorUser} />}
        <div>
          <Card>
            <CardHeader>
              <CardTitle>Change Password</CardTitle>
              <CardDescription>Manage your account password.</CardDescription>
              {isVendorUser && !editingPassword && <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => setEditingPassword(true)}>Change password</Button>}
            </CardHeader>
            {editingPassword && <CardContent className="space-y-4">
              <div className="grid gap-4">
                <div>
                  <label className="text-sm font-medium">Current Password</label>
                  <div className="relative mt-1">
                    <Input
                      type={showPassword.current ? 'text' : 'password'}
                      placeholder="Enter current password"
                      value={passwordForm.currentPassword}
                      onChange={event =>
                        setPasswordForm(prev => ({ ...prev, currentPassword: event.target.value }))
                      }
                      disabled={!isVendorUser}
                    />
                    <button
                      type="button"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500"
                      onClick={() => setShowPassword(prev => ({ ...prev, current: !prev.current }))}
                    >
                      {showPassword.current ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {passwordErrors.currentPassword && (
                    <p className="text-xs text-red-600 mt-1">{passwordErrors.currentPassword}</p>
                  )}
                </div>
                <div>
                  <label className="text-sm font-medium">New Password</label>
                  <div className="relative mt-1">
                    <Input
                      type={showPassword.new ? 'text' : 'password'}
                      placeholder="Enter new password"
                      value={passwordForm.newPassword}
                      onChange={event =>
                        setPasswordForm(prev => ({ ...prev, newPassword: event.target.value }))
                      }
                      disabled={!isVendorUser}
                    />
                    <button
                      type="button"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500"
                      onClick={() => setShowPassword(prev => ({ ...prev, new: !prev.new }))}
                    >
                      {showPassword.new ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {passwordErrors.newPassword && (
                    <p className="text-xs text-red-600 mt-1">{passwordErrors.newPassword}</p>
                  )}
                </div>
                <div>
                  <label className="text-sm font-medium">Confirm Password</label>
                  <div className="relative mt-1">
                    <Input
                      type={showPassword.confirm ? 'text' : 'password'}
                      placeholder="Confirm new password"
                      value={passwordForm.confirmPassword}
                      onChange={event =>
                        setPasswordForm(prev => ({ ...prev, confirmPassword: event.target.value }))
                      }
                      disabled={!isVendorUser}
                    />
                    <button
                      type="button"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500"
                      onClick={() => setShowPassword(prev => ({ ...prev, confirm: !prev.confirm }))}
                    >
                      {showPassword.confirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {passwordErrors.confirmPassword && (
                    <p className="text-xs text-red-600 mt-1">{passwordErrors.confirmPassword}</p>
                  )}
                </div>
              </div>
              {brandNote && <p className="text-xs text-muted-foreground">{brandNote}</p>}
              <Button
                className="bg-green-600 hover:bg-green-700"
                disabled={!isVendorUser || savingPassword}
                onClick={handleChangePassword}
              >
                {savingPassword ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Updating...
                  </>
                ) : (
                  'Update Password'
                )}
              </Button>
              <Button type="button" variant="outline" disabled={savingPassword} className="ml-2" onClick={() => {
                setEditingPassword(false);
                setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
                setShowPassword({ current: false, new: false, confirm: false });
                setPasswordErrors({});
              }}>Cancel</Button>
            </CardContent>}
          </Card>
        </div>
      </div>
    </AdminLayout>
  );
}
