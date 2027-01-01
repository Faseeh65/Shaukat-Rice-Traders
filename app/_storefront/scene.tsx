'use client'
import { useEffect, useRef } from 'react'

export function Scene(){
  const output=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const canvas=output.current!
    const root=document.documentElement
    const largeEnough=matchMedia('(min-height:600px) and (min-width:350px)')
    let cleanup:(()=>void)|undefined
    let version=0
    function refresh(){
      const n=++version
      cleanup?.()
      cleanup=undefined
      if(!largeEnough.matches||!root.classList.contains('animate'))return
      import('../../web/browser/film').then(({mount})=>{
        if(n===version)cleanup=mount(canvas)
      }).catch(()=>{ /* The original chapter sequence remains in normal flow. */ })
    }
    const observer=new MutationObserver(refresh)
    observer.observe(root,{attributeFilter:['class']})
    largeEnough.addEventListener('change',refresh)
    refresh()
    return ()=>{++version; observer.disconnect();largeEnough.removeEventListener('change',refresh);cleanup?.()}
  },[])
  return <canvas ref={output} aria-hidden="true" className="food-stage"/>
}

