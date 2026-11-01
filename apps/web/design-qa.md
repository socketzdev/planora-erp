# Verificação visual — autenticação Planora

Referências: quatro imagens fornecidas pelo usuário. Foram observadas as telas de login, recuperação, redefinição e convite no navegador local, além de login em largura de celular. O login foi comparado em viewport de 1440 × 900 CSS pixels, equivalente à proporção da referência de 2880 × 1800. A página usa Albert Sans local, cartões, cores, campos e proporções baseadas nas imagens.

Diferenças intencionais: marca Planora em vez de Aven; o cartão de organização não exibe pessoas nem nome inventados. O convite não simula preferências de marketing sem armazenamento. O Google fica desabilitado quando o backend não informa configuração.

Verificações: build e lint web aprovados; testes de validação básicos aprovados. Não foram feitas comparação automatizada pixel a pixel nem homologação de e-mail, Google e convite. Os fluxos integrados dependem do backend e de configuração real; portanto, fidelidade extrema e funcionamento fim a fim ainda precisam de verificação.

final result: blocked
