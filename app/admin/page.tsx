import { Grain, Icon } from '../shell'
import { PasswordField } from './password-field'
import './signin.css'

export const metadata = {
  title: 'Admin sign in — Shaukat Rice Traders',
  robots: { index: false, follow: false },
}
const messages: Record<string, string> = {
  denied: 'Check your email, password and admin access.',
  offline: 'Sign-in is unavailable right now. Please try again shortly.',
  expired: 'Your session has ended. Sign in again to continue.',
  changed: 'Your password has changed. Sign in with your new password.',
  limit: 'Too many attempts. Please wait before trying again.',
}
export default async function SignIn({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { notice } = await searchParams
  return (
    <main id="main" className="rice-signin">
      <section aria-labelledby="signin-title">
        <div className="signin-brand">
          <Grain />
          <span>
            Shaukat<small>Rice Traders</small>
          </span>
        </div>
        <h1 id="signin-title">Admin sign in</h1>
        {notice && Object.hasOwn(messages, notice) && (
          <p className="signin-notice" role="status">
            {messages[notice]}
          </p>
        )}
        <form method="post" action="/admin/action">
          <input type="hidden" name="action" value="login" />
          <div>
            <label htmlFor="email">Email address</label>
            <div className="signin-field">
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="2" y="4" width="20" height="16" rx="3" />
                <path d="m3 6 9 7 9-7" />
              </svg>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                required
                maxLength={320}
              />
            </div>
          </div>
          <PasswordField />
          <button type="submit" className="signin-submit">
            Sign in <Icon />
          </button>
        </form>
        <a href="/" className="signin-back">
          <Icon /> Back to store
        </a>
      </section>
    </main>
  )
}
