export type TicketPaperSize='58'|'80';
export const PAPER_KEY:string;
export function validPaperSize(value:unknown):value is TicketPaperSize;
export function readPaperPreference(storage:Pick<Storage,'getItem'>):TicketPaperSize;
export function savePaperPreference(storage:Pick<Storage,'setItem'>,size:TicketPaperSize):void;
