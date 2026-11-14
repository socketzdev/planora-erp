// Dinheiro em centavos sem float (evita arredondamentos invisíveis no caixa).
export function decimalBRLToCents(text){
 if(typeof text!=='string')return null;
 const value=text.trim();
 if(!/^(?:[0-9]{1,8})(?:[.,][0-9]{1,2})?$/.test(value))return null;
 const [whole,decimal='']=value.replace(',','.').split('.');
 const cents=BigInt(whole)*100n+BigInt(decimal.padEnd(2,'0'));
 return cents>=1n&&cents<=10000000000n?Number(cents):null;
}
