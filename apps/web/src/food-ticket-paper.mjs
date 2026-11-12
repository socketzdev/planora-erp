// Configuração local da bobina. Não representa confirmação da impressora.
export const PAPER_KEY='planora.food.ticket.paperSize.v1';
export const validPaperSize=value=>value==='58'||value==='80';
export function readPaperPreference(storage){
  try{const value=storage.getItem(PAPER_KEY);return validPaperSize(value)?value:'80';}
  catch{return '80';}
}
export function savePaperPreference(storage,size){
  if(!validPaperSize(size))throw new TypeError('Largura da bobina inválida');
  storage.setItem(PAPER_KEY,size);
}
