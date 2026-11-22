export type FoodArtworkKind =
  | "overview" | "orders" | "tables" | "cashier" | "catalog" | "inventory"
  | "reports" | "print" | "team" | "logs" | "delivery" | "waiter"

// Original SVG illustrations stay on disk and work without external requests.
// Decorative imagery belongs in empty states, not an oversized page-top banner.
export function foodIllustration(kind:FoodArtworkKind){
  return "/illustrations/food/"+kind+".svg"
}

export function FoodEmptyArtwork({kind,heading,description,className=""}:{
  kind:FoodArtworkKind;heading:string;description?:string;className?:string
}){
  return <div data-food-art-empty={kind}
    className={"flex min-w-0 flex-col items-center justify-center px-5 py-7 text-center "+className}>
    <img data-food-illustration={kind} src={foodIllustration(kind)} alt=""
      width={520} height={320} loading="lazy" decoding="async"
      className="mb-1 h-[100px] w-[180px] max-w-full object-contain sm:h-[118px] sm:w-[210px]"/>
    <p className="mt-1 text-[13px] font-semibold text-foreground">{heading}</p>
    {description&&<p className="mt-1 max-w-sm text-[12px] leading-relaxed text-muted-foreground">{description}</p>}
  </div>
}
