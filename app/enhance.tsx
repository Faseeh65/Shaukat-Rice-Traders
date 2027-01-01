'use client'
import { useEffect } from 'react'
export default function Enhance() {
  useEffect(() => {
    void import('../web/browser/site')
    if (document.querySelector('.drawer')) void import('../web/browser/shop')
  }, [])
  return null
}
