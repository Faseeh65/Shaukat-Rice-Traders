import { cookies } from 'next/headers'

export const cookieName = '__Host-rice-owner'

export async function sessionToken() {
  return (await cookies()).get(cookieName)?.value
}
