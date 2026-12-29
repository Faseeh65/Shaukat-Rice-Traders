"""Presentation and synthetic store setup through the existing owner commands."""
from io import BytesIO
from pathlib import Path
from PIL import Image, UnidentifiedImageError, ImageOps

import commerce as c
from operations import ensure, execute

DISHES=("Biryani","Pulao","Everyday","Rice bowls")
ART=Path(__file__).resolve().parent/"demo_art"
SAMPLES=(
    ("Royal Basmati","Biryani","Slender white grains with a delicate aroma. Layer with saffron, browned onions and spiced chicken for a weekend biryani.","Rinse gently and soak before parboiling. Finish in layers over a low flame.",460),
    ("Classic Long Grain","Pulao","Long, separate grains for a fragrant yakhni pulao. A gentle canvas for cumin, cardamom and a deeply flavoured stock.","Toast the spices first and let the grains absorb the stock. Rest before fluffing.",370),
    ("Golden Sella","Everyday","Golden parboiled grains with a firmer bite. A useful choice for busy kitchens, generous portions and everyday curries.","Give the grains a longer soak. Check the texture towards the end of cooking.",410),
    ("Brown Basmati","Rice bowls","A nutty, wholegrain option that pairs well with grilled vegetables, lentils and bright dressings.","Allow extra water and time for the bran layer. Fluff with a fork before serving.",490)
)


def install(db,actor):
    """Explicit local demo only. A single transaction covers all product commands."""
    with c.transaction(db):
        c.owner(db,actor)
        if db.execute("SELECT 1 FROM sample_install").fetchone():
            return
        ensure(not db.execute("SELECT 1 FROM orders").fetchone(),"Use a fresh test store for the sample catalogue.")
        def run(cmd,**fields):
            return execute(db,actor,cmd,{k:str(v) for k,v in fields.items()})
        for index,(name,dish,description,tip,price) in enumerate(SAMPLES,1):
            pool="Rice-"+str(index)
            db.execute("INSERT INTO pool VALUES(?,0)",(pool,))
            db.execute("INSERT INTO pool_alert VALUES(?,25)",(pool,))
            run("adjust",pool=pool,document="OPEN-"+str(index),expected=0,direction="gain",units=500,reason="Sample stock in kg")
            product=run("draft",name=name)
            run("configure",sku=product,revision=0,name=name,pack="1 kg",pool=pool,units=1)
            for units in (1,5,10,25):
                sku=product if units==1 else run("variant",sku=product,revision=3,pack=f"{units} kg",pool=pool,units=units)
                rev=int(units==1)
                c.edit(db,actor,sku,rev,"price",price*units,"Demo pack price")
                c.edit(db,actor,sku,rev+1,"publish",1,"Local demo catalogue")
            data=(ART/f"{index}.webp").read_bytes()
            db.execute("""INSERT INTO presentation(product,description,dish,tip,asset,photo,position)
                          VALUES(?,?,?,?,?,?,?)""",(product,description,dish,tip,c.token(),data,index))
            c.event(db,actor,"profile/"+product,"sample",{"dish":dish,"image":index})
        for sku in ("A","B"):
            old=db.execute("SELECT * FROM offer WHERE sku=? AND name=? AND revision=2 AND published=1",(sku,"Fixture "+sku)).fetchone()
            if old:
                c.edit(db,actor,sku,2,"publish",0,"Keep technical fixtures private")
        for area,fee in (("Lahore",150),("Karachi",250),("Islamabad",200),("Faisalabad",150)):
            run("coverage",area=area,revision=0,fee=fee,terms="Sample COD quote · No dispatch",enabled=1)
        db.execute("UPDATE delivery SET enabled=0,revision=revision+1 WHERE area='Test area' AND revision=1")
        db.execute("INSERT INTO sample_install(id) VALUES(1)")
        c.event(db,actor,"sample-store","install",{"currency":"PKR","scope":"local demo"})


def derivative(upload):
    try:
        with Image.open(upload,formats=["JPEG","PNG","WEBP"]) as image:
            ensure(160<=min(image.size) and image.width*image.height<=12000000 and not image.is_animated,
                   "Use a still photo at least 160 pixels wide and tall, up to 12 megapixels.")
            image.thumbnail((1200,1200))
            clean=ImageOps.exif_transpose(image).convert("RGB")
            clean.info.clear()
            out=BytesIO()
            clean.save(out,"WEBP",quality=85)
            return out.getvalue()
    except (UnidentifiedImageError,OSError,ValueError,Image.DecompressionBombError):
        raise c.Conflict("Select a valid JPEG, PNG or WebP image.") from None


def profile(db,actor,product,revision,description,dish,tip,action,upload):
    ensure(0<len(description)<=450 and 0<len(tip)<=300 and dish in DISHES,"Check description, dish and cooking tip.")
    ensure(action in ("keep","remove","replace"),"Select a media action.")
    ensure(bool(upload and upload.filename)==(action=="replace"),"Choose Replace and attach a photo together.")
    with c.transaction(db):
        c.owner(db,actor)
        ensure(db.execute("SELECT 1 FROM product_pack m JOIN offer o USING(sku) WHERE product=? AND archived=0",(product,)).fetchone(),"Unknown product.")
        old=db.execute("SELECT * FROM presentation WHERE product=?",(product,)).fetchone()
        ensure(revision==(old["revision"] if old else 0),"Profile changed. Reload before editing.")
        photo,asset=(old["photo"],old["asset"]) if old and action=="keep" else (None,None)
        if action=="replace":
            photo,asset=derivative(upload.stream),c.token()
        db.execute("""INSERT INTO presentation(product,description,dish,tip,asset,photo) VALUES(?,?,?,?,?,?)
          ON CONFLICT(product) DO UPDATE SET description=excluded.description,dish=excluded.dish,tip=excluded.tip,
          asset=excluded.asset,photo=excluded.photo,revision=revision+1""",(product,description,dish,tip,asset,photo))
        c.event(db,actor,f"profile/{product}/{revision}","edit",{"media":action,"dish":dish})


def settings(db,actor,revision,*values):
    ensure(all(0<len(x)<=n for x,n in zip(values,(24,26,125,650,650),strict=True)),"Check the length of the page copy.")
    with c.transaction(db):
        c.owner(db,actor)
        ensure(db.execute("""UPDATE storefront SET headline=?,accent=?,intro=?,about=?,policies=?,revision=revision+1
                     WHERE id=1 AND revision=?""",(*values,revision)).rowcount,"Reload the latest page copy.")
        c.event(db,actor,f"storefront/{revision}","edit",{"scope":"local"})

