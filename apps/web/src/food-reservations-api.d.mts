import type {FoodCompany} from './food-company-access.mjs';
export class FoodReservationError extends Error{constructor(status:number,code?:string);status:number;code:string;}
export type ReservationStatus='booked'|'cancelled'|'completed';
export type FoodReservation={id:string;tableId:string;tableName:string;customerName:string;phone:string;partySize:number;startsAt:string;endsAt:string;notes:string;status:ReservationStatus;revision:number;createdAt:string};
export type ReservationInput={tableId:string;customerName:string;phone:string;partySize:number;startsAt:string;endsAt:string;notes:string};
export function normalizeReservation(input:unknown):ReservationInput|null;
export function getFoodReservations(fetcher:typeof fetch,company:FoodCompany,branchId:string,from:string,days?:number,signal?:AbortSignal):Promise<{reservations:FoodReservation[];hasMore:boolean;canManage:true;from:string;days:number;timezone:string}>;
export function createFoodReservation(fetcher:typeof fetch,company:FoodCompany,branchId:string,input:ReservationInput,key:string):Promise<{id:string;status:ReservationStatus;revision:number;replayed:boolean}>;
export function rescheduleFoodReservation(fetcher:typeof fetch,company:FoodCompany,branchId:string,reservationId:string,input:{tableId:string;startsAt:string;endsAt:string;expectedRevision:number}):Promise<{status:'booked';revision:number;replayed:boolean}>;
export function transitionFoodReservation(fetcher:typeof fetch,company:FoodCompany,branchId:string,reservationId:string,status:'cancelled'|'completed',expectedRevision:number):Promise<{status:'cancelled'|'completed';revision:number;replayed:boolean}>;
