export type MenuPrintLayout='poster'|'cards';
export type MenuPrintMatrix=Readonly<{size:number;modules:number;quiet:number;path:string}>;
export const printLayouts:ReadonlyArray<MenuPrintLayout>;
export function menuPrintCopies(layout:MenuPrintLayout):number;
export function localMenuPrintWarning(href:string):string|null;
export function createMenuPrintMatrix(href:string):MenuPrintMatrix;
