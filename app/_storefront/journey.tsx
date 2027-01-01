import { Icon } from '../shell'
import type { View } from '../model'
import { guides } from '../public-site'
import { Scene } from './scene'

const dishes=['handi','pulao','everyday','bowls']
const descriptions=['Biryani with saffron and crisp onions','Yakhni pulao in a brass karahi','Plain rice and tarka dal','Rice bowl with grilled chicken and herbs']
export const dishLabel=(i:number)=>['Biryani','Pulao','Everyday meals','Rice bowls'][i]
export function DishPhoto({index}:{index:number}){
  return <img loading="lazy" src={'/static/'+dishes[index]+'.webp'} alt={descriptions[index]} width="619" height="619"/>
}
export function Journey({v,featured,inbox=false}:{v:Pick<View,'display'|'samples'>&{publicOnly?:boolean,demo?:boolean},featured?:React.ReactNode,inbox?:boolean}){
  const custom=v.display?.headline && v.display.accent && (v.display.headline!=='Basmati,' || v.display.accent!=='at its finest.')
  return <section className="film" aria-label="A journey through a grain">
    <div className="film-stage">
      <section className="hero overture">
        <picture className="studio">
          <source media="(max-width:640px)" srcSet="/static/studio-phone.webp"/>
          <img alt="" src="/static/studio.webp" width="1672" height="941" fetchPriority="high"/>
        </picture>
        <div className="opening">
          <div className="folio"><i/>A journey through a grain<i/></div>
          <h1 className={custom?'custom-title':''}>
            <span className="first-line"><span><b>{custom?v.display?.headline:'Every'}</b></span>{' '}
              <span className="kernel" aria-hidden="true"><img src="/static/kernel.svg" width="236" height="236" alt=""/></span>
              <span><b>{custom?'':'grain'}</b></span>
            </span>{' '}
            <span className="last-line"><b>{custom?v.display?.accent:<>has a <em>story.</em></>}</b></span>
          </h1>
          <p>{v.display?.intro || 'Rice for home kitchens and wholesale buyers, at one shared price.'}</p>
          <div className="actions">
            {v.publicOnly?<><a className="button" href={v.demo||featured?'/shop':'/#guide'}>{v.demo?'Shop rice':featured?'Browse rice':'Explore rice guide'} <Icon/></a>
            <a href={inbox?'/wholesale':'/contact'}>{inbox?'Wholesale enquiry':'Contact options'}</a></>:<a href="/shop" className="button">Explore our rice <Icon/></a>}
            <a href="#guide" className="finder" data-finder="">Find your rice <Icon name="diagonal"/></a>
          </div>
        </div>
        <div className="film-foot">
          <a className="descend" href="#origin"><span><Icon name="down"/></span>Scroll to explore</a>
          <a href="/wholesale">Wholesale enquiries <Icon name="diagonal"/></a>
        </div>
      </section>
      {featured}
      <section className="field chapter" id="origin">
        <picture><source media="(max-width:740px)" srcSet="/static/field-compact.webp"/>
          <img src="/static/field.webp" alt="Golden panicles of rice at sunset" width="1881" height="836" loading="lazy"/></picture>
        <div className="narration"><div className="folio">02 / Cultivation</div>
          <h2>Before the <em>grain.</em></h2><p>As rice ripens, its green shoots turn to gold. Each stem bends under the weight of its harvest.</p></div>
      </section>
      <section className="harvest chapter">
        <div className="narration"><div className="folio">03 / Harvest</div>
          <h2>A handful<br/>of <em>rice.</em></h2><p>Threshing frees the grain from the stalk. Milling reveals the delicate kernel inside.</p></div>
        <img className="harvest-still" src="/static/rice.webp" width="720" height="720" loading="lazy" alt="Long grains of white rice in a wooden bowl"/>
      </section>
      {!featured&&<Scene/>}
      <div className="reel" aria-hidden="true"><span>01</span><i/><span>05</span></div>
    </div>
  </section>
}

export function Selection(){
  return <section className="selection">
    <figure><img src="/static/sorting.webp" width="619" height="619" loading="lazy" alt="A close study of rice grains being sifted by hand"/></figure>
    <div><div className="folio">04 / Selection &amp; packing</div>
      <h2>Look <em>closer.</em></h2>
      <p>Length, texture and aroma shape the way rice cooks. Start with the dish, then choose a pack that fits your kitchen.</p>
      <a className="underline" href="/shop">Explore the collection <Icon name="diagonal"/></a>
    </div>
  </section>
}

export function Dining(){
  return <section className="dining" id="guide" aria-labelledby="guide-title">
    <div className="dining-copy">
      <div className="folio">05 / At the table</div>
      <h2 id="guide-title">What’s <em>cooking?</em></h2>
      <div className="dish-list">
      {guides.map(([name],i)=><a key={name} data-dish="" data-choice={i} href={'/shop?dish='+encodeURIComponent(name)}>
        <small>0{i+1}</small><span>{dishLabel(i)}</span><Icon name="diagonal"/></a>)}
      </div>
    </div>
    <div className="dish-studies">{guides.map(([name,title,copy],i)=>
      <figure key={name} data-plate={i} className={i===0?'selected':''}>
        <div><DishPhoto index={i}/></div>
        <figcaption><strong>{title}</strong><span>{copy}</span></figcaption>
      </figure>)}</div>
  </section>
}

export function Trade(){
  return <section className="bulk-section"><div className="folio">For the trade</div>
    <h2>From a family table<br/>to a <em>full house.</em></h2>
    <a href="/wholesale" className="button">Wholesale enquiries <Icon/></a></section>
}

