'use client'
import { useEffect } from 'react'
export default function Enhance() {
  useEffect(() => {
    void import('../web/site')
    if (document.querySelector('.drawer')) void import('../web/shop')
  }, [])
  return null
}
