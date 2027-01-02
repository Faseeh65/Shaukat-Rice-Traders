import { Grain } from '../shell'
import './owner.css'

export const metadata={title:'Admin sign in — Shaukat Rice Traders', robots:{index:false,follow:false}}
const messages:Record<string,string>={
  denied:'Check your email, password and admin access.',
  offline:'Sign-in is unavailable right now. Please try again shortly.',
  expired:'Your session has ended. Sign in again to continue.',
  changed:'Your password has changed. Sign in with your new password.',
  limit:'Too many attempts. Please wait before trying again.'
}
export default async function SignIn({searchParams}:{searchParams:Promise<{notice?:string}>}) {
  const {notice}=await searchParams
  return <main id="main" className="rice-signin">
    <section>
      <Grain/>
      <h1>Admin sign in</h1>
      <p>Use your Shaukat Rice Traders admin account.</p>
      {notice && Object.hasOwn(messages,notice) && <p className="rice-note" role="status">{messages[notice]}</p>}
      <form method="post" action="/admin/action">
        <input type="hidden" name="action" value="login"/>
        <label>Email address<input name="email" type="email" autoComplete="username" required maxLength={320}/></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required maxLength={1024}/></label>
        <button>Sign in</button>
      </form>
    </section>
  </main>
}
