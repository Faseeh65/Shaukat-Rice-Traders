import type { PublicView } from './public-site'
import {channels} from '../web/shop'
export const directories={
 Shop:{'/shop':'Shop all rice','/#guide':'Rice guide','/cart':'Cart','/delivery':'Delivery'},
 Company:{'/about':'Our story','/wholesale':'Wholesale','/contact':'Contact us'},
 Help:{'/faq':'FAQs','/policies':'Order policies','/returns':'Returns and refunds'},
 Information:{'/privacy':'Privacy','/terms':'Terms','/sitemap':'Sitemap'}
}
export function Links({links}:{links:Record<string,string>}){
 return <>{Object.entries(links).map(([path,name])=><a key={path} href={path}>{name}</a>)}</>
}
import type { View } from './model'

const paths: Record<string, string> = {
  bag: 'M4 7h16l1 14H3L4 7ZM8 9V6a4 4 0 0 1 8 0v3',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  diagonal: 'M5 19 19 5M6 5h13v13',
  down: 'M12 2v19M5 14l7 7 7-7',
  menu: 'M2 8h20M2 16h20',
  motion: 'M2 7h12m-9 5h14M2 17h12',
  arrow: 'M2 12h19m-7-7 7 7-7 7',
}
export function Icon({ name = 'arrow' }: { name?: string }) {
  return (
    <svg
      width="23"
      height="23"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}
export function Grain() {
  const points = [
    [25, 6, 7],
    [19, 13, -35],
    [31, 13, 41],
    [18, 22, -34],
    [30, 21, 49],
    [15, 30, -25],
    [7, 15, -27],
    [37, 24, 67],
    [31, 30, 78],
    [23, 36, 77],
    [7, 28, -38],
    [6, 38, -49],
  ]
  return (
    <svg viewBox="0 0 44 54" width="43" height="53" aria-hidden="true" className="grain">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
        d="M6 51Q29 28 25 5M12 44Q27 25 41 25M10 45Q19 32 8 14"
      />
      <g fill="currentColor">
        {points.map(([x, y, a], i) => (
          <ellipse key={i} cx={x} cy={y} rx="2.3" ry="5.5" transform={`rotate(${a} ${x} ${y})`} />
        ))}
      </g>
    </svg>
  )
}
export function Hidden({ fields }: { fields: Record<string, string | number | null> }) {
  return (
    <>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value ?? ''} />
      ))}
    </>
  )
}
function Brand() {
  return (
    <a className="brand" href="/">
      <Grain />
      <span>
        Shaukat<small>Rice Traders</small>
      </span>
    </a>
  )
}
export function Header({ v }: { v: Pick<View,'demo'|'samples'|'path'|'count'> & {publicOnly?:boolean,testStore?:boolean} }) {
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      {(v.testStore||v.demo) && !v.samples && <aside>{v.publicOnly?'Private preview · Test products only · No real orders':'Isolated test store · Synthetic data only · No real orders'}</aside>}
      <header>
        <Brand />
        <nav id="navigation" aria-label="Main">
          {Object.entries({

            '/shop': 'Shop rice',
            '/#guide': 'Rice guide',
            '/wholesale': 'Wholesale',
            '/about': 'Our story',...(v.publicOnly?{'/contact':'Contact'}:{}),
          }).map(([path, label]) => (
            <a key={path} href={path} aria-current={v.path === path ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>
        <div className="tools">
          {v.publicOnly&&<a href="/shop" className="shop-now">Shop</a>}
          <a href="/shop#search" aria-label="Search rice">
            <Icon name="search" />
          </a>
          <a href="/cart" aria-label="Cart" className="bag">
            <Icon name="bag" />
            <span>Cart</span>
            <b aria-live="polite">{v.count}</b>
          </a>
          <details className="mobile-menu">
            <summary id="menu" aria-controls="navigation" aria-label="Menu">
              <Icon name="menu" />
            </summary>
          </details>
        </div>
      </header>
    </>
  )
}
export function Footer({ v }: { v: Pick<View,'demo'>&{publicOnly?:false}|PublicView }) {
 if(v.publicOnly){
 const compact=['checkout','confirmation'].includes(v.mode)
 return <footer className={'footprint'+(compact?' compact':'')}>
 {!compact&&<div className="foot-grid">
 <div><Brand/><p>Rice for home and trade. One price per pack for every buyer.</p>
 {channels(v.site.info).map(([name,href])=><a key={href} href={href}>{name}</a>)}</div>
 {Object.entries(directories).slice(0,3).map(([title,links])=><div key={title}><h2>{title}</h2><Links links={links}/></div>)}
 </div>}
 <div className="foot-base">
 <small>© {new Date().getFullYear()} Shaukat Rice Traders</small>
 {compact&&<Links links={{'/contact':'Contact','/delivery':'Delivery','/returns':'Returns'}}/>}
 <Links links={directories.Information}/>
 <button id="reduce" aria-pressed="false" hidden><span>Reduce motion</span></button>
 <a href="#top">Back to top ↑</a></div></footer>
 }
  return (
    <footer className="estate">
      <div className="signature">
        <Brand />
        <p>
          Rice for home kitchens, restaurants and wholesale buyers. Every buyer pays the same price for each
          pack.
        </p>
        <a href="/contact" className="write">
          {v.demo?'Make an enquiry':'Contact information'} <Icon name="diagonal" />
        </a>
      </div>
      <div className="directory">
        <h2>Collection</h2>
        <a href="/shop">Shop all rice</a>
        <a href="/#guide">Rice guide</a>
        <a href="/wholesale">Wholesale</a>
        <a href="/cart">Your cart</a>
      </div>
      <div className="directory">
        <h2>Information</h2>
        <a href="/about">About us</a>
        <a href="/delivery">Delivery</a>
        <a href="/policies">Order policies</a>
        <a href="/contact">Contact us</a>
      </div>
      <div className="directory">
        <h2>Preferences</h2>
        <button id="reduce" aria-pressed="false" hidden>
          <Icon name="motion" />
          <span>Reduce motion</span>
        </button>
        {v.demo && (
          <>
            <a href="/admin">Owner workspace</a>
            <a href="/team">Team sign in</a>
          </>
        )}
        <a href="#top">Back to top ↑</a>
      </div>
      <a href="/" className="monument" aria-label="Shaukat Rice Traders home">Shaukat <em>Rice</em> Traders</a>
      <div className="engraving" aria-hidden="true">
        <svg viewBox="0 0 1440 180" preserveAspectRatio="none" fill="none" stroke="currentColor">
          {Array.from({ length: 21 }, (_, i) => (
            <path
              key={i}
              d={`M-10 ${18 + i * 8} Q205 ${-12 + i * 10} 502 ${116 + i * 4} T990 ${98 + i * 5} T1460 ${14 + i * 8}M-10 ${162 + i * 4} C350 ${106 + i * 5} 515 ${-70 + i * 12} 950 ${100 + i * 4} S1320 ${160 + i * 7} 1460 ${76 + i * 7}`}
            />
          ))}
        </svg>
      </div>
      <div className="colophon">
        <span>© Shaukat Rice Traders</span>
        <span>
          {v.demo ? 'Local demo · Illustrative products, imagery and prices' : 'Retail & wholesale'}
        </span>
      </div>
    </footer>
  )
}
