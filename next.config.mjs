/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: [
        { key:'X-Frame-Options', value:'DENY' },
        { key:'X-Content-Type-Options', value:'nosniff' },
        { key:'Referrer-Policy', value:'strict-origin-when-cross-origin' },
        { key:'Permissions-Policy', value:'camera=(), microphone=(), geolocation=(), payment=()' },
        { key:'Cross-Origin-Resource-Policy', value:'same-origin' },
      ] },
      { source:'/static/:path*', headers:[{ key:'Cache-Control',value:'public, max-age=300, s-maxage=3600, must-revalidate' }] }
    ]
  },
  devIndicators: false,
  experimental: { cpus: 1 },
}
