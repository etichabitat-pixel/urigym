// Seasonal Mediterranean dish library used by the menu generator.
// Portions are ONE adult ration sized like a weight-loss plan
// (mig matí ≈450, dinar ≈850, sopar ≈650 kcal) and use the names of the
// food-exchange table so each ingredient can still be swapped.
// Item syntax: "80 g Pa | 2 u Ous (durs) | Amanida" (no amount = free veg).

// Seasons: hiv (des–feb), pri (mar–mai), est (jun–ago), tar (set–nov).
export function seasonOf(iso) {
  const m = Number(iso.slice(5, 7));
  if (m === 12 || m <= 2) return 'hiv';
  if (m <= 5) return 'pri';
  if (m <= 8) return 'est';
  return 'tar';
}

export const SEASON_LABEL = { hiv: 'Hivern', pri: 'Primavera', est: 'Estiu', tar: 'Tardor' };

// What's in season in Catalonia, month by month (1–12).
export const SEASONAL_PRODUCE = {
  1: { fruita: ['taronja', 'mandarina', 'poma', 'pera', 'kiwi'], verdura: ['carxofa', 'col', 'coliflor', 'bròquil', 'porro', 'escarola', 'calçots'] },
  2: { fruita: ['taronja', 'mandarina', 'poma', 'pera', 'kiwi'], verdura: ['carxofa', 'col', 'bròquil', 'espinacs', 'porro', 'calçots'] },
  3: { fruita: ['taronja', 'poma', 'kiwi', 'maduixes'], verdura: ['carxofa', 'espinacs', 'pèsols', 'faves', 'espàrrecs'] },
  4: { fruita: ['maduixes', 'taronja', 'poma', 'nespres'], verdura: ['pèsols', 'faves', 'espàrrecs', 'carxofa', 'enciam'] },
  5: { fruita: ['maduixes', 'cireres', 'nespres', 'albercoc'], verdura: ['pèsols', 'faves', 'espàrrecs', 'mongeta tendra', 'carbassó'] },
  6: { fruita: ['cireres', 'albercoc', 'préssec', 'meló', 'síndria'], verdura: ['carbassó', 'mongeta tendra', 'cogombre', 'tomàquet', 'pebrot'] },
  7: { fruita: ['préssec', 'nectarina', 'meló', 'síndria', 'figues'], verdura: ['tomàquet', 'albergínia', 'pebrot', 'carbassó', 'cogombre'] },
  8: { fruita: ['préssec', 'meló', 'síndria', 'figues', 'pruna'], verdura: ['tomàquet', 'albergínia', 'pebrot', 'carbassó', 'mongeta tendra'] },
  9: { fruita: ['raïm', 'figues', 'poma', 'pera', 'préssec'], verdura: ['albergínia', 'pebrot', 'tomàquet', 'bolets', 'carbassa'] },
  10: { fruita: ['raïm', 'poma', 'pera', 'caqui', 'magrana'], verdura: ['carbassa', 'bolets', 'moniato', 'bròquil', 'col'] },
  11: { fruita: ['mandarina', 'caqui', 'poma', 'pera', 'castanyes'], verdura: ['carbassa', 'moniato', 'col', 'coliflor', 'bròquil', 'carxofa'] },
  12: { fruita: ['mandarina', 'taronja', 'poma', 'pera', 'kiwi'], verdura: ['carxofa', 'col', 'coliflor', 'bròquil', 'escarola', 'porro'] },
};

export function produceFor(iso) {
  return SEASONAL_PRODUCE[Number(iso.slice(5, 7))];
}

// kcal / protein / fat / carbs per 100 g, or per unit when `u` is set.
export const NUTRIENTS = {
  'Pitera de pollastre': [165, 31, 3.6, 0], 'Pit de gall dindi': [135, 30, 1, 0], Conill: [173, 21, 8, 0],
  Vedella: [158, 22, 7, 0], 'Llom de porc': [143, 21, 6, 0], 'Cuixa de pollastre': [172, 20, 10, 0],
  Salmó: [208, 20, 13, 0], Lluç: [86, 18, 1, 0], Gambes: [85, 20, 0.5, 0.9], Musclos: [86, 12, 2.2, 3.7],
  Bacallà: [80, 18, 0.7, 0], Orada: [121, 20, 4.5, 0], Sardines: [208, 25, 11, 0], Verat: [205, 19, 13, 0],
  Seitó: [131, 20, 4.8, 0], Pop: [82, 15, 1, 2.2], Tofu: [120, 13, 7, 2],
  Ous: { u: [93, 7.8, 6.6, 0.7] }, 'Iogurt natural': { u: [76, 4.4, 4.1, 5.9] }, Fruita: { u: [75, 1, 0.3, 18] },
  'Tonyina en llauna': { u: [70, 16, 0.6, 0] }, 'Sardines en llauna': { u: [177, 21, 10, 0] },
  Pasta: [371, 13, 1.5, 75], Arròs: [360, 7, 0.6, 79], Quinoa: [368, 14, 6, 64], Cuscús: [376, 13, 0.6, 77],
  Gnocchi: [160, 4, 0.5, 34], Patata: [77, 2, 0.1, 17], Moniato: [86, 1.6, 0.1, 20], Pa: [265, 9, 1.5, 53],
  Civada: [379, 13, 7, 67], Llenties: [353, 25, 1, 60], Llegums: [120, 7.5, 2, 18], Pèsols: [81, 5.4, 0.4, 14],
  Faves: [88, 8, 0.6, 12], 'Pa ratllat': [395, 13, 5, 72],
  'Pernil salat': [241, 31, 13, 0], 'Embotit de gall dindi': [104, 18, 2, 2], 'Formatge fresc': [174, 13, 13, 3],
  Mató: [98, 12, 5, 2], 'Iogurt grec 0 %': [59, 10, 0.4, 3.6], 'Formatge ratllat': [390, 28, 30, 2],
  'Formatge semicurat': [380, 25, 30, 1.5], Mozzarella: [250, 18, 19, 2], 'Llet semidesnatada': [46, 3.3, 1.6, 4.8],
  AOVE: [884, 0, 100, 0], Alvocat: [160, 2, 15, 9], 'Fruits secs': [620, 18, 55, 16], Olives: [115, 0.8, 11, 6],
  Carbassa: [26, 1, 0.1, 6.5], 'Tomàquet triturat': [30, 1.5, 0.2, 5],
};

// Free vegetables/condiments (no amount) count as a small fixed amount.
const FREE_KCAL = 25;

export const RECIPE_CATEGORIES = {
  Sardines: 'Proteïnes', Verat: 'Proteïnes', Seitó: 'Proteïnes', Orada: 'Proteïnes', Pop: 'Proteïnes',
  Bacallà: 'Proteïnes', Musclos: 'Proteïnes', Gambes: 'Proteïnes', Conill: 'Proteïnes', Tofu: 'Proteïnes',
  'Sardines en llauna': 'Proteïnes', 'Tonyina en llauna': 'Proteïnes', 'Cuixa de pollastre': 'Proteïnes',
  'Pitera de pollastre': 'Proteïnes', 'Pit de gall dindi': 'Proteïnes', Vedella: 'Proteïnes', 'Llom de porc': 'Proteïnes',
  Salmó: 'Proteïnes', Lluç: 'Proteïnes', Ous: 'Proteïnes', 'Pernil salat': 'Proteïnes', 'Embotit de gall dindi': 'Proteïnes',
  'Formatge fresc': 'Làctics', Mató: 'Làctics', 'Iogurt grec 0 %': 'Làctics', 'Iogurt natural': 'Làctics',
  'Formatge ratllat': 'Làctics', 'Formatge semicurat': 'Làctics', Mozzarella: 'Làctics', 'Llet semidesnatada': 'Làctics',
  Pasta: 'Hidrats', Arròs: 'Hidrats', Quinoa: 'Hidrats', Cuscús: 'Hidrats', Gnocchi: 'Hidrats', Patata: 'Hidrats',
  Moniato: 'Hidrats', Pa: 'Hidrats', Civada: 'Hidrats', 'Pa ratllat': 'Hidrats',
  Llenties: 'Llegums', Llegums: 'Llegums', Pèsols: 'Llegums', Faves: 'Llegums',
  AOVE: 'Greixos', Alvocat: 'Greixos', 'Fruits secs': 'Greixos', Olives: 'Greixos',
  Fruita: 'Fruita i verdura', Carbassa: 'Fruita i verdura', 'Tomàquet triturat': 'Fruita i verdura',
};

// [id, title, seasons ('tot' or e.g. 'hiv pri'), tag, family-friendly, minutes, items, how]
// tags: au, vermella (vedella/porc), peix, blau (peix blau), marisc, llegum, ou, lactic
const MID = [
  ['pernil-tomaquet', 'Pa amb tomàquet i pernil', 'tot', 'vermella', true, 5, '80 g Pa | 50 g Pernil salat | Tomàquet | 5 g AOVE | 1 u Fruita', 'Frega el tomàquet al pa, un fil d\'oli i el pernil.'],
  ['tonyina-alvocat', 'Torrada de tonyina i alvocat', 'tot', 'peix', true, 5, '80 g Pa | 1 u Tonyina en llauna (60 g) | 40 g Alvocat | Tomàquet | 1 u Fruita', 'Aixafa l\'alvocat sobre la torrada i posa-hi la tonyina escorreguda.'],
  ['iogurt-civada', 'Iogurt amb civada, nous i fruita', 'tot', 'lactic', true, 3, '2 u Iogurt natural | 30 g Civada | 20 g Fruits secs | 1 u Fruita (a trossos)', 'Barreja-ho en un bol o en un pot per endur.'],
  ['truita-espinacs', 'Entrepà de truita d\'espinacs', 'hiv pri tar', 'ou', true, 10, '80 g Pa | 2 u Ous | Espinacs | 5 g AOVE | 1 u Fruita', 'Salteja els espinacs, afegeix els ous batuts i fes la truita.'],
  ['truita-carbasso', 'Entrepà de truita de carbassó', 'pri est', 'ou', true, 10, '80 g Pa | 2 u Ous | Carbassó | 5 g AOVE | 1 u Fruita', 'Carbassó a daus a la paella, ous batuts i truita.'],
  ['fresc-tomaquet', 'Torrada amb formatge fresc i tomàquet', 'tot', 'lactic', true, 5, '80 g Pa | 80 g Formatge fresc | Tomàquet | Orenga | 1 u Fruita', 'Torrada, llesques de formatge i tomàquet amb orenga.'],
  ['gall-dindi-formatge', 'Entrepà de gall dindi i formatge', 'tot', 'au', true, 5, '80 g Pa | 60 g Embotit de gall dindi | 20 g Formatge semicurat | Tomàquet | 1 u Fruita', 'Pa amb tomàquet, gall dindi i formatge.'],
  ['mato-nous', 'Torrada amb mató i nous', 'tar hiv', 'lactic', true, 3, '80 g Pa | 100 g Mató | 15 g Fruits secs | 1 u Fruita', 'Mató sobre la torrada i nous trossejades per sobre.'],
  ['hummus', 'Hummus amb pa i crudités', 'pri est tar', 'llegum', true, 10, '60 g Pa | 150 g Llegums (cigrons cuits) | 5 g AOVE | Pastanaga i cogombre | 1 u Fruita', 'Tritura els cigrons amb llimona, comí i l\'oli. Suca-hi pa i verdura.'],
  ['sardines-llauna', 'Entrepà de sardines amb tomàquet', 'tot', 'blau', false, 5, '80 g Pa | 1 u Sardines en llauna (85 g) | Tomàquet | 1 u Fruita', 'Escorre les sardines i posa-les sobre pa amb tomàquet.'],
  ['ou-alvocat', 'Torrades amb ou dur i alvocat', 'pri est', 'ou', true, 12, '80 g Pa | 2 u Ous (durs) | 30 g Alvocat | Tomàquet', 'Ous bullits 10 minuts, a rodanxes sobre l\'alvocat aixafat.'],
  ['grec-maduixes', 'Iogurt grec amb maduixes i ametlles', 'pri', 'lactic', true, 3, '250 g Iogurt grec 0 % | 30 g Civada | 20 g Fruits secs | 1 u Fruita (maduixes)', 'Tot en un bol; les maduixes a trossos.'],
  ['pernil-olives', 'Entrepà de pernil amb olives', 'tot', 'vermella', true, 5, '80 g Pa | 50 g Pernil salat | Tomàquet | 20 g Olives | 1 u Fruita', 'Pa amb tomàquet i pernil; les olives al costat.'],
];

const LUNCH = [
  ['arros-pollastre-carxofes', 'Arròs amb pollastre i carxofes', 'hiv pri', 'au', true, 40, '100 g Arròs (cru) | 150 g Pitera de pollastre | Carxofes | 15 g AOVE | 1 u Fruita', 'Daura el pollastre i les carxofes, afegeix l\'arròs i el brou (2,5 parts per 1 d\'arròs).'],
  ['llenties-verdures', 'Llenties estofades amb verdures', 'tar hiv pri', 'llegum', true, 45, '100 g Llenties (crues) | 150 g Patata | Pastanaga, ceba i pebrot | 15 g AOVE | 40 g Pa | 1 u Fruita', 'Sofregit de ceba i pebrot, afegeix llenties, patata, pastanaga i aigua; 35 minuts.'],
  ['cigrons-bacalla', 'Cigrons amb bacallà i espinacs', 'hiv pri', 'llegum', false, 25, '250 g Llegums (cigrons cuits) | 150 g Bacallà (dessalat) | Espinacs | 15 g AOVE | 40 g Pa | 1 u Fruita', 'Sofregit d\'all, espinacs i bacallà esqueixat; afegeix els cigrons i un raig d\'aigua.'],
  ['salmo-patata-broquil', 'Salmó al forn amb patata i bròquil', 'tar hiv', 'blau', true, 35, '150 g Salmó | 300 g Patata | Bròquil | 5 g AOVE | 40 g Pa | 1 u Fruita', 'Patata a rodanxes 20 minuts a 200 °C; afegeix el salmó i el bròquil 12 minuts més.'],
  ['pasta-gall-dindi', 'Pasta amb gall dindi i carbassó', 'pri est', 'au', true, 20, '100 g Pasta (crua) | 150 g Pit de gall dindi (a daus) | Carbassó i tomàquet | 10 g AOVE | 1 u Fruita', 'Bull la pasta; saltaja el gall dindi amb el carbassó i el tomàquet i barreja-ho.'],
  ['mongetes-llom-bolets', 'Mongetes amb llom i bolets', 'tar hiv', 'llegum', false, 20, '250 g Llegums (mongetes cuites) | 100 g Llom de porc | Bolets | 10 g AOVE | 40 g Pa | 1 u Fruita', 'Llom a tires a la planxa, bolets saltejats i mongetes escalfades amb all i julivert.'],
  ['vedella-moniato', 'Vedella a la planxa amb moniato al forn', 'tar hiv', 'vermella', true, 35, '180 g Vedella (magra) | 300 g Moniato | Amanida | 10 g AOVE | 40 g Pa | 1 u Fruita', 'Moniato a daus 30 minuts a 200 °C; la vedella a la planxa al final.'],
  ['paella-marisc', 'Paella de marisc', 'pri est', 'marisc', true, 45, '100 g Arròs (cru) | 120 g Gambes | 150 g Musclos (sense closca) | Pebrot i tomàquet | 15 g AOVE | 1 u Fruita', 'Sofregit, arròs nacrat, brou de peix calent i el marisc als últims 8 minuts.'],
  ['fideua-peix', 'Fideuà de lluç i gambes', 'tot', 'peix', true, 35, '100 g Pasta (fideus crus) | 120 g Lluç | 60 g Gambes | Tomàquet i all | 10 g AOVE | 1 u Fruita', 'Torra els fideus amb l\'oli, sofregit, brou de peix i el peix als últims 5 minuts.'],
  ['orada-patata', 'Orada al forn amb patata i ceba', 'tot', 'peix', false, 40, '200 g Orada | 300 g Patata | Ceba | 10 g AOVE | 40 g Pa | 1 u Fruita', 'Llit de patata i ceba 25 minuts a 200 °C; a sobre l\'orada 15 minuts més.'],
  ['amanida-cigrons', 'Amanida de cigrons, tonyina i ou', 'est', 'llegum', true, 15, '250 g Llegums (cigrons cuits) | 1 u Tonyina en llauna (60 g) | 1 u Ous (dur) | Tomàquet, pebrot i ceba tendra | 10 g AOVE | 40 g Pa | 1 u Fruita', 'Tot a daus en un bol amb vinagreta d\'oli i vinagre.'],
  ['quinoa-escalivada', 'Quinoa amb pollastre i escalivada', 'est tar', 'au', false, 30, '95 g Quinoa (crua) | 150 g Pitera de pollastre | Escalivada (albergínia, pebrot, ceba) | 10 g AOVE | 1 u Fruita', 'Quinoa bullida 12 minuts, pollastre a la planxa i escalivada del forn.'],
  ['llom-mongeta', 'Llom amb mongeta tendra i patata', 'pri est', 'vermella', true, 25, '160 g Llom de porc | 300 g Patata | Mongeta tendra | 10 g AOVE | 40 g Pa | 1 u Fruita', 'Patata i mongeta bullides 15 minuts, el llom a la planxa.'],
  ['sardines-patata', 'Sardines a la planxa amb patata i amanida', 'est', 'blau', false, 25, '180 g Sardines | 300 g Patata | Amanida | 5 g AOVE | 40 g Pa | 1 u Fruita', 'Patata bullida o al forn; les sardines a la planxa ben calenta.'],
  ['estofat-vedella', 'Estofat de vedella amb patata i pèsols', 'hiv pri', 'vermella', true, 60, '170 g Vedella (a daus) | 250 g Patata | 80 g Pèsols | Ceba i pastanaga | 15 g AOVE | 40 g Pa | 1 u Fruita', 'Daura la vedella, sofregit, aigua i 40 minuts; afegeix patata i pèsols els últims 20.'],
  ['llenties-arros', 'Llenties amb arròs i verdures', 'tot', 'llegum', true, 40, '80 g Llenties (crues) | 50 g Arròs (cru) | Ceba, pastanaga i pebrot | 15 g AOVE | 1 u Iogurt natural | 1 u Fruita', 'Llenties 20 minuts, afegeix l\'arròs i el sofregit 15 minuts més.'],
  ['pop-gallega', 'Pop a la gallega amb patata', 'tot', 'peix', false, 20, '200 g Pop (cuit) | 300 g Patata | Pebre vermell | 15 g AOVE | 40 g Pa | 1 u Fruita', 'Patata bullida a rodanxes, el pop a sobre, pebre vermell i oli.'],
  ['escudella-lleugera', 'Escudella lleugera', 'hiv', 'llegum', true, 50, '60 g Pasta (galets) | 150 g Llegums (cigrons cuits) | 100 g Pitera de pollastre | Col, pastanaga, api i patata | 5 g AOVE | 1 u Fruita', 'Brou amb el pollastre i les verdures 40 minuts; galets i cigrons els últims 12.'],
  ['gnocchi-gall-dindi', 'Gnocchi amb tomàquet i gall dindi', 'tot', 'au', true, 20, '250 g Gnocchi | 130 g Pit de gall dindi | Tomàquet triturat i alfàbrega | 10 g AOVE | 1 u Fruita', 'Gall dindi a daus a la paella, tomàquet 10 minuts i els gnocchi bullits.'],
  ['bacalla-samfaina', 'Bacallà amb samfaina i arròs', 'est tar', 'peix', false, 40, '200 g Bacallà (dessalat) | 90 g Arròs (cru) | Samfaina (albergínia, carbassó, pebrot, tomàquet) | 15 g AOVE | 1 u Fruita', 'Samfaina a foc lent 25 minuts; el bacallà a sobre 8 minuts; arròs blanc al costat.'],
  ['conill-carxofes', 'Conill a la planxa amb patata i carxofes', 'hiv pri', 'au', false, 35, '180 g Conill | 300 g Patata | Carxofes | 10 g AOVE | 40 g Pa | 1 u Fruita', 'Patata i carxofes al forn 25 minuts; el conill a la planxa amb all i julivert.'],
  ['verat-moniato', 'Verat al forn amb moniato', 'tar hiv', 'blau', false, 35, '150 g Verat | 300 g Moniato | Amanida | 5 g AOVE | 40 g Pa | 1 u Fruita', 'Moniato 25 minuts a 200 °C; el verat obert a sobre 10 minuts més.'],
  ['pollastre-carbassa-cuscus', 'Pollastre amb carbassa al forn i cuscús', 'tar', 'au', true, 35, '170 g Pitera de pollastre | 90 g Cuscús | 250 g Carbassa | 10 g AOVE | 1 u Fruita', 'Carbassa i pollastre al forn 25 minuts; cuscús hidratat amb aigua bullent.'],
  ['espaguetis-musclos', 'Espaguetis amb musclos i tomàquet', 'est tar', 'marisc', true, 25, '100 g Pasta (espaguetis crus) | 200 g Musclos (sense closca) | Tomàquet triturat i all | 10 g AOVE | 1 u Fruita', 'Obre els musclos al vapor, salsa de tomàquet i barreja-ho amb la pasta.'],
  ['faves-catalana', 'Faves a la catalana lleugeres', 'pri', 'llegum', false, 30, '300 g Faves | 50 g Pernil salat | Ceba tendra i menta | 15 g AOVE | 60 g Pa | 1 u Fruita', 'Ceba tendra i pernil a la cassola, faves i un got d\'aigua; 20 minuts amb menta.'],
  ['amanida-pasta', 'Amanida de pasta amb tonyina i olives', 'est', 'peix', true, 20, '100 g Pasta (crua) | 2 u Tonyina en llauna (120 g) | Tomàquet, cogombre i pebrot | 20 g Olives | 5 g AOVE | 1 u Fruita', 'Pasta bullida i freda; barreja-hi la resta amb vinagreta.'],
  ['pebrots-farcits', 'Pebrots farcits de vedella i arròs', 'est tar', 'vermella', true, 50, '140 g Vedella (picada magra) | 70 g Arròs (cru) | Pebrots, ceba i tomàquet | 10 g AOVE | 1 u Fruita', 'Sofregeix la carn amb ceba, barreja amb l\'arròs mig cuit, omple els pebrots i 35 minuts al forn.'],
  ['truita-patata-dinar', 'Truita de patata amb amanida', 'tot', 'ou', true, 30, '3 u Ous | 250 g Patata | Ceba | 15 g AOVE | Amanida | 40 g Pa | 1 u Fruita', 'Patata i ceba a foc lent amb poc oli (o al microones), ous batuts i quallar.'],
];

const DINNER = [
  ['lluc-vapor', 'Lluç al vapor amb patata i bròquil', 'tot', 'peix', false, 25, '200 g Lluç | 250 g Patata | Bròquil | 10 g AOVE | 1 u Iogurt natural', 'Patata i bròquil al vapor 15 minuts; el lluç a sobre 6 minuts.'],
  ['truita-espinacs-sopar', 'Truita d\'espinacs amb pa i amanida', 'hiv pri tar', 'ou', true, 15, '2 u Ous | Espinacs | 10 g AOVE | Amanida | 60 g Pa | 1 u Iogurt natural', 'Espinacs saltejats, ous batuts i truita; amanida al costat.'],
  ['hamburguesa-pollastre', 'Hamburguesa de pollastre amb patates al forn', 'tot', 'au', true, 35, '170 g Pitera de pollastre (picada) | 250 g Patata (al forn) | Amanida | 10 g AOVE', 'Forma les hamburgueses amb all i julivert; patates a tires 25 minuts a 220 °C.'],
  ['salmo-verdures', 'Salmó a la planxa amb verdures i pa', 'tot', 'blau', false, 15, '150 g Salmó | Verdures a la planxa | 60 g Pa | 10 g AOVE', 'Verdures a la planxa i el salmó 3 minuts per banda.'],
  ['pizza-tonyina', 'Pizza casolana de verdures i tonyina', 'tot', 'peix', true, 25, '120 g Pa (massa de pizza) | Tomàquet triturat | 1 u Tonyina en llauna (60 g) | 40 g Mozzarella | Pebrot, ceba i bolets | 5 g AOVE', 'Massa estesa, tomàquet, verdures, tonyina i mozzarella; 12 minuts a 230 °C.'],
  ['amanida-llenties', 'Amanida tèbia de llenties amb ou', 'pri est', 'llegum', false, 15, '250 g Llegums (llenties cuites) | 1 u Ous (dur) | Tomàquet, pebrot i ceba tendra | 10 g AOVE | 40 g Pa', 'Llenties de pot esbandides, tot a daus i vinagreta.'],
  ['sopa-peix', 'Sopa de peix lleugera', 'hiv tar', 'peix', true, 35, '150 g Lluç | 60 g Gambes | 40 g Arròs (cru) | Porro, pastanaga i tomàquet | 10 g AOVE | 40 g Pa', 'Brou amb les verdures 20 minuts; arròs 15 minuts i el peix els últims 4.'],
  ['truita-carbasso-sopar', 'Truita de carbassó amb pa amb tomàquet', 'pri est', 'ou', true, 20, '3 u Ous | Carbassó i ceba | 10 g AOVE | 60 g Pa | Tomàquet', 'Carbassó i ceba a foc lent, ous batuts i truita; pa amb tomàquet.'],
  ['pollastre-forn', 'Pollastre al forn amb verdures i patata', 'tot', 'au', true, 45, '180 g Pitera de pollastre | 200 g Patata | Ceba, pebrot i carbassó | 10 g AOVE', 'Tot a la safata amb herbes, 35–40 minuts a 200 °C.'],
  ['orada-escalivada', 'Orada a la planxa amb escalivada', 'est tar', 'peix', false, 20, '200 g Orada | 150 g Patata | Escalivada (albergínia, pebrot, ceba) | 15 g AOVE | 40 g Pa', 'Escalivada al forn (o de pot); l\'orada oberta a la planxa.'],
  ['gall-dindi-bolets', 'Gall dindi amb bolets i moniato', 'tar', 'au', false, 30, '170 g Pit de gall dindi | 250 g Moniato | Bolets | 10 g AOVE', 'Moniato al forn 25 minuts; gall dindi i bolets saltejats amb all.'],
  ['mandonguilles-forn', 'Mandonguilles al forn amb tomàquet i patata', 'tar hiv', 'vermella', true, 40, '130 g Vedella (picada magra) | 1 u Ous | 10 g Pa ratllat | Tomàquet triturat | 200 g Patata | 5 g AOVE', 'Mandonguilles al forn 15 minuts, després a la salsa de tomàquet 10 minuts; patata al forn.'],
  ['fajites-pollastre', 'Fajites de pollastre amb verdures', 'tot', 'au', true, 20, '80 g Pa (2 fajites de blat) | 150 g Pitera de pollastre (a tires) | Pebrot i ceba | 30 g Alvocat | 5 g AOVE', 'Pollastre i verdures saltejats amb comí i pebre vermell; guacamole ràpid amb l\'alvocat.'],
  ['musclos-vapor', 'Musclos al vapor amb patata i amanida', 'est tar', 'marisc', false, 20, '300 g Musclos (sense closca) | 250 g Patata | Amanida | 10 g AOVE | 40 g Pa', 'Musclos al vapor amb llimona i llorer; patata bullida.'],
  ['crema-carbasso-ou', 'Crema de carbassó amb ou dur', 'est', 'ou', true, 25, 'Crema de carbassó i porro | 100 g Patata | 2 u Ous (durs) | 10 g AOVE | 60 g Pa | 1 u Iogurt natural', 'Carbassó, porro i patata bullits 15 minuts i triturats amb l\'oli.'],
  ['seitons-forn', 'Seitons al forn amb amanida', 'pri est', 'blau', false, 20, '180 g Seitó | Amanida | 10 g AOVE | 80 g Pa', 'Seitons oberts amb all i julivert, 8 minuts a 200 °C.'],
  ['tofu-saltat', 'Tofu saltat amb verdures i arròs', 'tot', 'llegum', false, 20, '160 g Tofu | 60 g Arròs (cru) | Bròquil, pastanaga i pebrot | 10 g AOVE', 'Tofu a daus daurat, verdures saltejades amb soja i l\'arròs al costat.'],
  ['llom-poma-moniato', 'Llom al forn amb poma i moniato', 'tar hiv', 'vermella', true, 40, '160 g Llom de porc | 200 g Moniato | 1 u Fruita (poma) | Ceba | 5 g AOVE', 'Tot a la safata, 30 minuts a 190 °C.'],
  ['bacalla-tomaquet', 'Bacallà amb tomàquet i patata', 'tot', 'peix', true, 30, '200 g Bacallà (dessalat) | 250 g Patata | Tomàquet triturat i ceba | 15 g AOVE | 40 g Pa', 'Sofregit de ceba i tomàquet, el bacallà a sobre 8 minuts; patata bullida.'],
  ['ous-pesols', 'Ous al plat amb pèsols i patata', 'pri', 'ou', true, 25, '2 u Ous | 100 g Pèsols | 150 g Patata | Tomàquet triturat | 10 g AOVE | 40 g Pa', 'Pèsols i patata amb tomàquet a la cassola; trenca-hi els ous i tapa 5 minuts.'],
  ['burger-cigrons', 'Hamburguesa de cigrons amb pa', 'tot', 'llegum', true, 25, '200 g Llegums (cigrons cuits) | 70 g Pa (d\'hamburguesa) | 20 g Formatge semicurat | Enciam i tomàquet | 5 g AOVE', 'Tritura els cigrons amb ceba i espècies, forma-les i a la planxa.'],
  ['macarrons-tonyina', 'Macarrons gratinats amb tonyina', 'tot', 'peix', true, 25, '80 g Pasta (macarrons crus) | 2 u Tonyina en llauna (120 g) | Tomàquet triturat | 20 g Formatge ratllat | 5 g AOVE | Amanida', 'Macarrons bullits amb tomàquet i tonyina, formatge per sobre i 5 minuts de gratinat.'],
  ['gambes-arros', 'Gambes a la planxa amb arròs i amanida', 'est', 'marisc', false, 20, '220 g Gambes | 60 g Arròs (cru) | Amanida | 15 g AOVE', 'Arròs blanc; gambes a la planxa amb all.'],
  ['pollastre-arrebossat', 'Pollastre arrebossat al forn', 'tot', 'au', true, 30, '170 g Pitera de pollastre | 1 u Ous | 20 g Pa ratllat | 200 g Patata (al forn) | Amanida | 10 g AOVE', 'Passa el pollastre per ou i pa ratllat i al forn 20 minuts a 210 °C, girant-lo a mitja cocció.'],
  ['crema-porro-truita', 'Crema de porro i truita francesa', 'hiv', 'ou', true, 25, 'Crema de porro i pastanaga | 150 g Patata | 2 u Ous | 10 g AOVE | 60 g Pa', 'Porro, pastanaga i patata bullits i triturats; truita francesa al costat.'],
  ['sardines-forn', 'Sardines al forn amb tomàquet', 'est', 'blau', false, 25, '180 g Sardines | Tomàquet i ceba | 5 g AOVE | 80 g Pa', 'Sardines sobre llit de tomàquet i ceba, 12 minuts a 200 °C.'],
];

function parseItems(spec) {
  return spec.split('|').map((raw) => {
    let part = raw.trim();
    let note;
    const m = part.match(/\(([^)]*)\)$/);
    if (m) { note = m[1]; part = part.slice(0, m.index).trim(); }
    const a = part.match(/^(\d+(?:[.,]\d+)?)\s*(g|u)\s+(.*)$/);
    const it = a ? { n: a[3], [a[2]]: Number(a[1].replace(',', '.')) } : { n: part };
    if (note) it.note = note;
    return it;
  });
}

export function itemKcal(it) {
  const nut = NUTRIENTS[it.n];
  if (it.u && nut?.u) return nut.u[0] * it.u;
  if (it.g && Array.isArray(nut)) return (nut[0] * it.g) / 100;
  if (!it.g && !it.u) return FREE_KCAL;
  return 0;
}

export function itemsKcal(items) {
  return Math.round(items.reduce((t, it) => t + itemKcal(it), 0) / 10) * 10;
}

// Same energy per meal as the weight-loss plan structure.
export const SLOT_TARGET_KCAL = { mid: 460, lunch: 850, dinner: 660 };
const CARB_ORDER = ['Arròs', 'Pasta', 'Quinoa', 'Cuscús', 'Gnocchi', 'Patata', 'Moniato', 'Pa'];

// Adjust the meal's main carbohydrate (in 10 g steps, at most ±40 %) so
// every dish lands near the slot's energy: dishes stay interchangeable.
function balance(items, target) {
  const carb = CARB_ORDER.map((n) => items.find((it) => it.n === n && it.g)).find(Boolean);
  if (!carb) return items;
  const per = NUTRIENTS[carb.n][0] / 100;
  const diff = target - items.reduce((t, it) => t + itemKcal(it), 0);
  if (Math.abs(diff) < target * 0.05) return items;
  const step = carb.n === 'Patata' || carb.n === 'Moniato' || carb.n === 'Gnocchi' ? 10 : 5;
  const wanted = Math.round((carb.g + diff / per) / step) * step;
  const bounded = Math.min(Math.round(carb.g * 1.4), Math.max(Math.round(carb.g * 0.6), wanted));
  return items.map((it) => (it === carb ? { ...it, g: Math.round(bounded / step) * step } : it));
}

function build(slot, rows) {
  return rows.map(([id, title, seasons, tag, family, min, spec, how]) => {
    const items = balance(parseItems(spec), SLOT_TARGET_KCAL[slot]);
    return {
      id: `r:${id}`,
      slot,
      title,
      seasons: seasons === 'tot' ? ['hiv', 'pri', 'est', 'tar'] : seasons.split(' '),
      tag,
      family,
      min,
      items,
      how,
      kcal: itemsKcal(items),
      recipe: true,
    };
  });
}

export const RECIPES = [...build('mid', MID), ...build('lunch', LUNCH), ...build('dinner', DINNER)];

const BY_ID = new Map(RECIPES.map((r) => [r.id, r]));

export function getRecipe(id) {
  return BY_ID.get(id) ?? null;
}

export function recipesFor(slot, season) {
  return RECIPES.filter((r) => r.slot === slot && (!season || r.seasons.includes(season)));
}

export const TAG_LABEL = {
  au: 'Au', vermella: 'Carn', peix: 'Peix', blau: 'Peix blau', marisc: 'Marisc', llegum: 'Llegums', ou: 'Ous', lactic: 'Làctic',
};

// Child portion compared with an adult's (weight-loss) ration.
export function childFactor(age) {
  if (!(age > 0)) return 0;
  if (age >= 12) return 0.85;
  if (age >= 9) return 0.7;
  if (age >= 4) return 0.55;
  return 0.35;
}

export function familyFactor(kidsAges) {
  return Math.round((1 + (kidsAges ?? []).reduce((t, a) => t + childFactor(a), 0)) * 100) / 100;
}
