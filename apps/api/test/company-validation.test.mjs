import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCompany } from '../dist/platform/company-validation.js';

const valid = () => ({
  name: ' Pizzaria Horizonte ', legalName: ' Horizonte Ltda ', document: '11.222.333/0001-81',
  email: ' CONTATO@EXAMPLE.TEST ', phone: '(11) 99999-9999', whatsapp: '', website: 'https://example.test/',
  stateRegistration: '', municipalRegistration: '', address: 'Rua A, 10', city: 'São Paulo', state: 'SP', postalCode: '01001-000',
  country: 'BR', timezone: 'America/Sao_Paulo', currency: 'BRL', locale: 'pt-BR', ecosystemId: 'food', segmentName: 'Pizzarias',
});

test('normaliza e valida dados cadastrais sem confiar no navegador', () => {
  const result = validateCompany(valid());
  assert.equal(result.ok, true);
  assert.equal(result.value.name, 'Pizzaria Horizonte');
  assert.equal(result.value.legalName, 'Horizonte Ltda');
  assert.equal(result.value.document, '11222333000181');
  assert.equal(result.value.email, 'contato@example.test');
  assert.equal(result.value.phone, '+5511999999999');
  assert.equal(result.value.postalCode, '01001000');
  assert.equal(result.value.whatsapp, null);
});

test('aceita CPF válido e documento não informado; rejeita dígitos inválidos ou repetidos', () => {
  for (const document of ['529.982.247-25', '']) assert.equal(validateCompany({ ...valid(), document }).ok, true);
  for (const document of ['529.982.247-24', '11.222.333/0001-80', '111.111.111-11', 'abc52998224725', '00000000000000']) assert.equal(validateCompany({ ...valid(), document }).ok, false);
});

test('aceita o CNPJ alfanumérico do exemplo oficial e normaliza letras', () => {
  for (const document of ['12.ABC.345/01DE-35', '12.abc.345/01de-35']) {
    const result = validateCompany({ ...valid(), document });
    assert.equal(result.ok, true);
    assert.equal(result.value.document, '12ABC34501DE35');
  }
  for (const document of ['12.ABC.345/01DE-34', '12.ABC.345/01DE-3A', '12.ABC.345/01DÉ-35']) {
    assert.equal(validateCompany({ ...valid(), document }).ok, false);
  }
});

test('rejeita campos desconhecidos, valores excessivos e formatos inválidos', () => {
  for (const input of [
    { ...valid(), status: 'active' }, { ...valid(), name: ' ' }, { ...valid(), name: 'x'.repeat(201) },
    { ...valid(), email: 'incorreto' }, { ...valid(), website: 'javascript:alert(1)' },
    { ...valid(), website: 'https://user:password@example.test' }, { ...valid(), phone: '12' },
    { ...valid(), postalCode: '123' }, { ...valid(), timezone: 'America/Invalid_City' },
    { ...valid(), currency: 'XYZ' }, { ...valid(), country: 'BRA' }, { ...valid(), country: 'ZZ', document: '', phone: '' }, { ...valid(), country: 'XX', document: '', phone: '' }, { ...valid(), segmentName: '' },
  ]) assert.equal(validateCompany(input).ok, false, JSON.stringify(Object.keys(input)));
  for (const input of [null, [], 'texto', 1]) assert.equal(validateCompany(input).ok, false);
});

test('e-mail corporativo rejeita domínios e partes locais malformados', () => {
  for (const email of ['x@example..test','x@-example.test','x@example-.test','x@.example.test','a..b@example.test','.a@example.test','a.@example.test','a@'+('a'.repeat(64))+'.test']) {
    const result=validateCompany({...valid(),email});
    assert.equal(result.ok,false,email);
  }
  for (const email of ['nome.sobrenome+loja@example.test','contato@sub.example.test']) assert.equal(validateCompany({...valid(),email}).ok,true,email);
});
