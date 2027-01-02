'use client'

import { useState } from 'react'

export function PasswordField() {
  const [visible, setVisible] = useState(false)
  return (
    <div>
      <label htmlFor="password">Password</label>
      <div className="signin-field">
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="10" width="16" height="12" rx="3" />
          <path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v2" />
        </svg>
        <input
          id="password"
          name="password"
          type={visible ? 'text' : 'password'}
          autoComplete="current-password"
          required
          maxLength={1024}
        />
        <button
          type="button"
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-controls="password"
          onClick={() => setVisible(!visible)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M1.5 12Q12 -4 22.5 12Q12 28 1.5 12Z" />
            <circle cx="12" cy="12" r="3.2" />
            {visible && <path d="M3 3l18 18" />}
          </svg>
        </button>
      </div>
    </div>
  )
}
