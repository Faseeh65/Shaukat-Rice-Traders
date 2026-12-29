'use client'
export default function ErrorPage({reset}:{reset:()=>void}){
  return <main id="main" className="paper"><h1>Temporarily unavailable</h1>
    <p>We couldn’t load this page.</p><button onClick={reset}>Try again</button> <a href="/">Home</a></main>
}
