CREATE TABLE public.platform_ecosystem (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE,
  description text NOT NULL,
  position integer NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE TABLE public.platform_segment (
  ecosystem_id text NOT NULL REFERENCES public.platform_ecosystem(id) ON DELETE RESTRICT,
  name text NOT NULL,
  position integer NOT NULL,
  PRIMARY KEY (ecosystem_id, position),
  UNIQUE (ecosystem_id, name)
);
--> statement-breakpoint
INSERT INTO public.platform_ecosystem (id, name, description, position) VALUES
 ('food', 'Planora Food', 'Alimentação e gastronomia', 1),
 ('beauty', 'Planora Beauty', 'Beleza e bem-estar', 2),
 ('retail', 'Planora Retail', 'Comércio e varejo', 3),
 ('imob', 'Planora Imob', 'Mercado imobiliário', 4),
 ('services', 'Planora Services', 'Prestadores de serviços', 5);
--> statement-breakpoint
INSERT INTO public.platform_segment (ecosystem_id, name, position) VALUES
 ('food','Restaurantes',1), ('food','Pizzarias',2), ('food','Hamburguerias',3), ('food','Restaurantes japoneses',4), ('food','Pastelarias',5), ('food','Cafeterias',6), ('food','Padarias',7), ('food','Bares',8), ('food','Lanchonetes',9), ('food','Sorveterias',10), ('food','Açaiterias',11), ('food','Confeitarias',12), ('food','Churrascarias',13), ('food','Food trucks',14), ('food','Dark kitchens',15), ('food','Operações de delivery',16), ('food','Outros estabelecimentos alimentícios',17),
 ('beauty','Barbearias',1), ('beauty','Salões de beleza',2), ('beauty','Esmalterias',3), ('beauty','Clínicas de estética',4), ('beauty','Spas',5), ('beauty','Estúdios de maquiagem',6), ('beauty','Estabelecimentos de serviços de beleza',7),
 ('retail','Lojas de roupas',1), ('retail','Calçados',2), ('retail','Eletrônicos',3), ('retail','Acessórios',4), ('retail','Mercados',5), ('retail','Minimercados',6), ('retail','Conveniências',7), ('retail','Papelarias',8), ('retail','Lojas de móveis',9), ('retail','Comércio especializado',10), ('retail','Lojas em geral',11),
 ('imob','Imobiliárias',1), ('imob','Corretores',2), ('imob','Administradoras de imóveis',3), ('imob','Locação de imóveis',4), ('imob','Compra e venda',5), ('imob','Gestão de propriedades',6),
 ('services','Assistências técnicas',1), ('services','Oficinas',2), ('services','Consultorias',3), ('services','Manutenção',4), ('services','Serviços profissionais',5), ('services','Serviços domiciliares',6), ('services','Empresas de instalação',7), ('services','Outros prestadores',8);
--> statement-breakpoint
GRANT SELECT ON public.platform_ecosystem, public.platform_segment TO planora_runtime;
