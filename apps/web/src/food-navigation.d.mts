export declare function foodSectionFromSearch<T extends string>(
 search:string,
 items:ReadonlyArray<{key:T;path:string}>,
 fallback:T
):T;
export declare function foodSectionHref(
 currentHref:string,
 section:string,
 items:ReadonlyArray<{key:string;path:string}>
):string;
