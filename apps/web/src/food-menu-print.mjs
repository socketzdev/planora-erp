// Layout de impressão sem servidor de QR ou dependência de imagens externas.
// A matriz é vetorial: permanece legível em laser, jato de tinta e PDF.
import qrcode from './vendor/qrcode-generator.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const printLayouts=Object.freeze(['poster','cards']);

export function menuPrintCopies(layout){
  if(!printLayouts.includes(layout))throw new RangeError('INVALID_PRINT_LAYOUT');
  return layout==='cards'?4:1;
}

export function localMenuPrintWarning(href){
  const parsed=new URL(href);
  return ['localhost','127.0.0.1','[::1]'].includes(parsed.hostname)
    ? 'Este QR aponta para localhost. No celular de um cliente ele não abrirá seu computador. Use um endereço HTTPS acessível antes de imprimir para o salão.'
    : parsed.protocol!=='https:'
      ? 'Confirme se o endereço é acessível pelo celular dos clientes. Prefira HTTPS antes de imprimir para o salão.'
      : null;
}

export function createMenuPrintMatrix(href){
  const url=new URL(href);
  const id=url.pathname.match(/^\/menu\/([^/]+)$/)?.[1]??'';
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash
    ||!uuid.test(id)||url.toString()!==href)throw new TypeError('INVALID_PUBLIC_MENU_URL');
  const qr=qrcode(0,'M');
  qr.addData(href,'Byte');
  qr.make();
  const modules=qr.getModuleCount();
  // Quiet zone mínima de quatro módulos em todas as bordas.
  const quiet=4;
  const commands=[];
  for(let y=0;y<modules;y++){
    let start=-1;
    for(let x=0;x<=modules;x++){
      const dark=x<modules&&qr.isDark(y,x);
      if(dark&&start===-1)start=x;
      if(!dark&&start!==-1){
        // Retângulos de cada sequência horizontal, menos SVG e alta resolução.
        commands.push('M'+(start+quiet)+' '+(y+quiet)+'h'+(x-start)+'v1h-'+(x-start)+'z');
        start=-1;
      }
    }
  }
  return Object.freeze({size:modules+quiet*2,modules,quiet,path:commands.join('')});
}
