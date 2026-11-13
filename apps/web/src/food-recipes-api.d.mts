import type {FoodCompany} from './food-company-access.mjs';
import type {FoodStockUnit} from './food-stock-api.mjs';
export class FoodRecipeError extends Error{constructor(status:number,code?:string);status:number;code:string}
export type RecipeItem={stockItemId:string;name:string;unit:FoodStockUnit;quantityPerProduct:number};
export type RecipeInputItem={stockItemId:string;quantityPerProduct:number};
export function validRecipeParts(items:unknown):boolean;
export function getFoodRecipe(fetcher:typeof fetch,company:FoodCompany,branchId:string,productId:string,signal?:AbortSignal):Promise<{productId:string;items:RecipeItem[];canManage:true}>;
export function replaceFoodRecipe(fetcher:typeof fetch,company:FoodCompany,branchId:string,productId:string,items:RecipeInputItem[]):Promise<{productId:string;items:RecipeItem[];replayed:boolean}>;
