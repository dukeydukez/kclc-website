# Portal email templates (Supabase, Auth, Email Templates)

Paste each subject and body into the matching template in Supabase. Each link must keep `{{ .SiteURL }}`, `{{ .TokenHash }}` and its own `type=` exactly as written.

---

## 1. Confirm signup

**Subject:** Confirm your email for the KCLC staff portal

```html
<div style="font-family: Arial, Helvetica, sans-serif; color: #1A1A2E; max-width: 520px; line-height: 1.5;">
  <p style="font-size: 13px; letter-spacing: 1px; text-transform: uppercase; color: #131537; margin: 0 0 16px;">Kingsway Community Life Centre</p>
  <h1 style="font-size: 22px; color: #131537; margin: 0 0 12px;">Confirm your email</h1>
  <p>You asked for access to the KCLC staff portal. Confirm this is your email address, and we'll send your request to the portal admin for approval.</p>
  <p style="margin: 24px 0;">
    <a href="{{ .SiteURL }}/portal/auth/confirm?token_hash={{ .TokenHash }}&type=signup" style="background: #131537; color: #FFFFFF; padding: 12px 22px; text-decoration: none; border-radius: 4px; display: inline-block;">Confirm my email</a>
  </p>
  <p style="font-size: 13px; color: #555;">If you didn't ask for access, you can ignore this email. Nothing will happen.</p>
</div>
```

## 2. Magic link

**Subject:** Your sign-in link for the KCLC staff portal

```html
<div style="font-family: Arial, Helvetica, sans-serif; color: #1A1A2E; max-width: 520px; line-height: 1.5;">
  <p style="font-size: 13px; letter-spacing: 1px; text-transform: uppercase; color: #131537; margin: 0 0 16px;">Kingsway Community Life Centre</p>
  <h1 style="font-size: 22px; color: #131537; margin: 0 0 12px;">Sign in to the staff portal</h1>
  <p>Use this link to sign in. It works once and expires soon.</p>
  <p style="margin: 24px 0;">
    <a href="{{ .SiteURL }}/portal/auth/confirm?token_hash={{ .TokenHash }}&type=magiclink" style="background: #131537; color: #FFFFFF; padding: 12px 22px; text-decoration: none; border-radius: 4px; display: inline-block;">Sign in</a>
  </p>
  <p style="font-size: 13px; color: #555;">If you didn't ask to sign in, you can ignore this email. Your account stays as it is.</p>
</div>
```

## 3. Reset password

**Subject:** Reset your KCLC staff portal password

```html
<div style="font-family: Arial, Helvetica, sans-serif; color: #1A1A2E; max-width: 520px; line-height: 1.5;">
  <p style="font-size: 13px; letter-spacing: 1px; text-transform: uppercase; color: #131537; margin: 0 0 16px;">Kingsway Community Life Centre</p>
  <h1 style="font-size: 22px; color: #131537; margin: 0 0 12px;">Reset your password</h1>
  <p>Someone asked to reset the password for this email. If it was you, choose a new one here. The link works once and expires soon.</p>
  <p style="margin: 24px 0;">
    <a href="{{ .SiteURL }}/portal/auth/confirm?token_hash={{ .TokenHash }}&type=recovery" style="background: #131537; color: #FFFFFF; padding: 12px 22px; text-decoration: none; border-radius: 4px; display: inline-block;">Choose a new password</a>
  </p>
  <p style="font-size: 13px; color: #555;">If it wasn't you, ignore this email. Your password won't change.</p>
</div>
```

## 4. Invite user

**Subject:** You're invited to the KCLC staff portal

```html
<div style="font-family: Arial, Helvetica, sans-serif; color: #1A1A2E; max-width: 520px; line-height: 1.5;">
  <p style="font-size: 13px; letter-spacing: 1px; text-transform: uppercase; color: #131537; margin: 0 0 16px;">Kingsway Community Life Centre</p>
  <h1 style="font-size: 22px; color: #131537; margin: 0 0 12px;">You're invited to the staff portal</h1>
  <p>The KCLC staff portal is where staff share the calendar, announcements and ministry files. Accept the invite to set up your account.</p>
  <p style="margin: 24px 0;">
    <a href="{{ .SiteURL }}/portal/auth/confirm?token_hash={{ .TokenHash }}&type=invite" style="background: #131537; color: #FFFFFF; padding: 12px 22px; text-decoration: none; border-radius: 4px; display: inline-block;">Accept the invite</a>
  </p>
  <p style="font-size: 13px; color: #555;">If you weren't expecting this, you can ignore it.</p>
</div>
```
