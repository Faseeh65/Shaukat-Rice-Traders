// Public client configuration for the production storefront. Admin rights are checked in Postgres.
export const projectUrl = 'https://zxneqfnbwnoidciiybqw.supabase.co'
const production = process.env.VERCEL_ENV === 'production'
export const hostedUrl = process.env.SUPABASE_URL || (production ? projectUrl : undefined)
export const hostedKey = process.env.SUPABASE_PUBLISHABLE_KEY || (production ? 'sb_publishable_NNev4fFmghhwsWU5SYHopg_rVyJavP4' : undefined)
