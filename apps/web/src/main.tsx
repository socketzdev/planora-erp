import React from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

function App() {
  return <main><div className="brand">planora<span>.</span></div><section><p className="eyebrow">FUNDAÇÃO DO PRODUTO</p><h1>Gestão começa<br />com clareza.</h1><p>O Planora está em construção. Esta é a base técnica para uma operação de alimentação integrada e confiável.</p><div className="notice"><strong>Ambiente de desenvolvimento</strong><br />Login, pedidos, estoque, financeiro e emissão fiscal ainda não estão disponíveis.</div></section><footer>Planora · Preparação da plataforma</footer></main>;
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
