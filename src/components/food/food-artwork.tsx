import type { ImgHTMLAttributes } from "react"

export type FoodArtworkKind =
  | "overview" | "orders" | "tables" | "cashier" | "catalog" | "inventory"
  | "reports" | "print" | "team" | "logs" | "delivery" | "waiter"

type Photo = {url:string;attribution:string;source:string}

const photoBase="https://images.unsplash.com/"
const foodPhotos:Partial<Record<FoodArtworkKind,Photo>>={
  overview:{
    url:photoBase+"photo-1651981075280-9a9e01acbff0?auto=format&fit=crop&w=980&q=78",
    attribution:"Daniel / Unsplash",
    source:"https://unsplash.com/photos/a-person-making-pizzas-T_PbUhfwd0U",
  },
  orders:{
    url:photoBase+"photo-1651980979183-79425af50103?auto=format&fit=crop&w=980&q=78",
    attribution:"Daniel / Unsplash",
    source:"https://unsplash.com/photos/pizzas-on-plates-on-a-table-JcTGyFY6lWk",
  },
  tables:{
    url:photoBase+"photo-1502491759181-ffa0aead0076?auto=format&fit=crop&w=980&q=78",
    attribution:"Gerrie van der Walt / Unsplash",
    source:"https://unsplash.com/photos/restaurant-interior-design-yM4GL3REtsU",
  },
  catalog:{
    url:photoBase+"photo-1683550070624-655e456450fd?auto=format&fit=crop&w=980&q=78",
    attribution:"Eriel Ezequiel Reyes Saviñon / Unsplash",
    source:"https://unsplash.com/photos/a-pizza-sitting-on-top-of-a-pizza-pan-on-top-of-a-table-sqsaeZDOrLc",
  },
  delivery:{
    url:photoBase+"photo-1715443973096-c74f7a532324?auto=format&fit=crop&w=980&q=78",
    attribution:"Prakriti Khajuria / Unsplash",
    source:"https://unsplash.com/photos/a-restaurant-with-tables-and-chairs-in-front-of-it-IZZ0KwgKsCI",
  },
}

const info:Record<FoodArtworkKind,{label:string;description:string}>={
  overview:{label:"Um restaurante, tudo organizado",description:"Pedidos, vendas e operação reunidos no mesmo lugar."},
  orders:{label:"Cada pedido no seu ritmo",description:"Da entrada até a entrega, acompanhe cada etapa."},
  tables:{label:"Seu salão em movimento",description:"Mesas e comandas em uma visão clara."},
  cashier:{label:"Controle de caixa sem complicação",description:"Recebimentos e movimentos do turno."},
  catalog:{label:"Seu cardápio em destaque",description:"Produtos, categorias e preços sempre organizados."},
  inventory:{label:"Ingredientes sob controle",description:"Entradas, consumo e fichas técnicas em um lugar."},
  reports:{label:"Decisões com dados reais",description:"Acompanhe resultados sem perder os detalhes."},
  print:{label:"Tudo pronto para a cozinha",description:"Comandas, impressão e setores de preparo."},
  team:{label:"Um time, uma operação",description:"Acesso e funções de cada pessoa da equipe."},
  logs:{label:"Tudo registrado",description:"Histórico das ações importantes do restaurante."},
  delivery:{label:"Entregas em movimento",description:"Rotas e pedidos para acompanhar com clareza."},
  waiter:{label:"Atendimento mais ágil",description:"Mesas e comandas sempre à mão."},
}

export function foodIllustration(kind:FoodArtworkKind){
  return "/illustrations/food/"+kind+".svg"
}

// Source image always has a committed local SVG fallback. No external script,
// placeholder service, API key, tracking pixel or false product photograph.
function EditorialImage({kind,alt,className,loading="lazy",preferIllustration=false,...props}:{
  kind:FoodArtworkKind;alt:string;className?:string;preferIllustration?:boolean;loading?:ImgHTMLAttributes<HTMLImageElement>["loading"]
}){
  const photo=preferIllustration?undefined:foodPhotos[kind]
  const source=photo?.url??foodIllustration(kind)
  return <img data-food-illustration={kind} src={source} alt={alt}
    width={520} height={320} loading={loading} decoding="async"
    referrerPolicy="no-referrer" className={className}
    onError={event=>{
      const target=event.currentTarget
      const fallback=foodIllustration(kind)
      if(!target.src.endsWith(fallback))target.src=fallback
    }} {...props}/>
}

export function FoodPageHero({kind,compact=false}:{
  kind:FoodArtworkKind;compact?:boolean
}){
  const {label,description}=info[kind]
  const photographic=Boolean(foodPhotos[kind])
  return <section data-food-page-hero={kind} aria-label={"Destaque visual: "+label}
    className={"relative isolate grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(100px,37%)] items-center overflow-hidden rounded-[22px] border border-border/70 bg-[linear-gradient(110deg,var(--card)_12%,var(--muted)_100%)] shadow-none "+(compact?"min-h-[112px] sm:min-h-[132px]":"min-h-[128px] sm:min-h-[152px]")}>
    <div className="relative z-10 min-w-0 px-4 py-4 sm:px-6 sm:py-5">
      <div className="mb-2 inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[.12em] text-primary/90">
        <span className="size-1.5 rounded-full bg-primary/70" aria-hidden="true"/>
        Planora Food
      </div>
      <h2 className="max-w-[36ch] text-[15px] font-semibold leading-tight tracking-[-.035em] text-foreground sm:text-[19px]">{label}</h2>
      <p className="mt-1.5 hidden max-w-[44ch] text-[12px] leading-relaxed text-muted-foreground sm:block">{description}</p>
    </div>
    <div className="relative h-full min-h-[112px] overflow-hidden">
      <EditorialImage kind={kind} alt={photographic?"Fotografia editorial do ambiente gastronômico":"Ilustração editorial de "+label}
        className={photographic?"absolute inset-0 h-full w-full object-cover object-center":"absolute inset-0 h-full w-full object-contain object-center p-1 sm:p-2"}/>
      {photographic&&<div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-r from-card/70 via-transparent to-transparent"/>}
    </div>
  </section>
}

export function FoodEmptyArtwork({kind,heading,description,className=""}:{
  kind:FoodArtworkKind;heading:string;description?:string;className?:string
}){
  return <div data-food-art-empty={kind} className={"flex min-w-0 flex-col items-center justify-center px-5 py-7 text-center "+className}>
    <EditorialImage kind={kind} alt="" preferIllustration className="mb-1 h-[100px] w-[180px] max-w-full object-contain sm:h-[118px] sm:w-[210px]"/>
    <p className="mt-1 text-[13px] font-semibold text-foreground">{heading}</p>
    {description&&<p className="mt-1 max-w-sm text-[12px] leading-relaxed text-muted-foreground">{description}</p>}
  </div>
}

export const FOOD_ARTWORK_SOURCES=Object.freeze(
  Object.entries(foodPhotos).map(([kind,photo])=>({kind,...photo}))
)
