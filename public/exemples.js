/* Catalogue de la démonstration : d'autres loueurs, leurs voitures et leurs résidences. Tout est inventé. Ce fichier ne sert que dans la démo. */
'use strict';
const Exemples = (() => {
  const COLORS = { blanc: '#eceae6', gris: '#8d9299', noir: '#17191d', bleu: '#27549c', rouge: '#b32733', vert: '#3f5f4a', sable: '#c7a97a', jaune: '#f2b01e' };
  /* modèle, marque, année, catégorie, forme, couleur, places, boîte, énergie, valises, prix par jour, agence, atouts */
  const CARS = {
    lagune: [
      ['Yaris', 'Toyota', 2024, 'eco', 'city', 'rouge', 5, 'auto', 'Hybride', 2, 28000, 0, ['Climatisation', 'Apple CarPlay', 'Caméra de recul']], ['i10', 'Hyundai', 2023, 'eco', 'city', 'bleu', 4, 'manuelle', 'Essence', 1, 19000, 1, ['Climatisation', 'Bluetooth']],
      ['Sentra', 'Nissan', 2023, 'berline', 'sedan', 'gris', 5, 'auto', 'Essence', 3, 37000, 0, ['Climatisation', 'Régulateur']], ['Sportage', 'Kia', 2024, 'suv', 'suv', 'vert', 5, 'auto', 'Diesel', 4, 58000, 0, ['Climatisation bizone', 'Toit panoramique', 'Apple CarPlay']],
      ['Creta', 'Hyundai', 2023, 'suv', 'suv', 'jaune', 5, 'auto', 'Essence', 3, 46000, 1, ['Climatisation', 'Caméra de recul']], ['Land Cruiser 300', 'Toyota', 2024, 'quatre', 'quatre', 'noir', 7, 'auto', 'Diesel', 5, 180000, 0, ['Quatre roues motrices', '7 places', 'Sièges en cuir']],
      ['Coaster', 'Toyota', 2021, 'minibus', 'minibus', 'blanc', 15, 'manuelle', 'Diesel', 12, 120000, 1, ['Climatisation arrière', 'Micro et sono'], 1], ['Classe S', 'Mercedes-Benz', 2023, 'prestige', 'sedan', 'noir', 5, 'auto', 'Diesel', 3, 250000, 0, ['Sièges en cuir', 'Wifi à bord', 'Eau fraîche'], 1]],
    'savane-rent': [
      ['Logan', 'Renault', 2022, 'eco', 'sedan', 'blanc', 5, 'manuelle', 'Essence', 3, 22000, 0, ['Climatisation', 'Grand coffre']], ['Corolla', 'Toyota', 2022, 'berline', 'sedan', 'sable', 5, 'auto', 'Essence', 3, 35000, 0, ['Climatisation', 'Bluetooth']],
      ['Duster', 'Renault', 2023, 'suv', 'suv', 'vert', 5, 'manuelle', 'Diesel', 3, 42000, 0, ['Climatisation', 'Garde au sol haute']], ['L200', 'Mitsubishi', 2022, 'pickup', 'pickup', 'gris', 5, 'manuelle', 'Diesel', 6, 60000, 0, ['Quatre roues motrices', 'Benne']], ['Patrol', 'Nissan', 2021, 'quatre', 'quatre', 'blanc', 7, 'auto', 'Diesel', 5, 90000, 0, ['Quatre roues motrices', '7 places']]],
    'san-pedro-evasion': [
      ['Swift', 'Suzuki', 2023, 'eco', 'city', 'jaune', 5, 'manuelle', 'Essence', 2, 23000, 0, ['Climatisation']], ['RAV4', 'Toyota', 2022, 'suv', 'suv', 'bleu', 5, 'auto', 'Hybride', 4, 57000, 0, ['Climatisation bizone', 'Apple CarPlay']], ['Hilux', 'Toyota', 2022, 'pickup', 'pickup', 'rouge', 5, 'manuelle', 'Diesel', 6, 62000, 0, ['Quatre roues motrices', 'Benne bâchée']], ['Hiace', 'Toyota', 2021, 'minibus', 'minibus', 'blanc', 14, 'manuelle', 'Diesel', 10, 72000, 0, ['14 places', 'Climatisation arrière'], 1]]
  };
  /* nom, type, quartier, zone de taxe, commune, personnes, lits, bains, nuit, couleur, atouts */
  const HOMES = {
    lagune: [
      ['Studio Angré', 'studio', 'Cocody Angré', 'abidjan', 'Cocody', 2, 1, 1, 28000, '#3f6fa0', ['Climatisation', 'Wifi', 'Gardien']], ['Appartement Biétry', 'p3', 'Marcory Biétry', 'abidjan', 'Marcory', 6, 3, 2, 75000, '#b8643c', ['Climatisation', 'Wifi', 'Vue lagune', 'Parking']],
      ['Loft du Plateau', 'p2', 'Plateau', 'abidjan', 'Plateau', 3, 1, 1, 60000, '#5b5f8c', ['Climatisation', 'Wifi', 'Ascenseur', 'Bureau']], ['Villa Riviera Golf', 'villa', 'Cocody Riviera Golf', 'abidjan', 'Cocody', 8, 4, 3, 160000, '#4f7a52', ['Piscine', 'Jardin', 'Climatisation', 'Gardien']]],
    'assinie-sejours': [
      ['Bungalow Lagune', 'studio', 'Assinie', 'petite', 'Adiaké', 2, 1, 1, 55000, '#2f8f8a', ['Accès plage', 'Climatisation', 'Petit déjeuner']], ['Villa des Cocotiers', 'villa', 'Assinie', 'petite', 'Adiaké', 12, 6, 5, 280000, '#c2703a', ['Piscine', 'Les pieds dans l’eau', 'Cuisinier sur demande']],
      ['Maison du Passe', 'p4', 'Assinie', 'petite', 'Adiaké', 8, 4, 3, 150000, '#7a5a9a', ['Piscine', 'Terrasse', 'Parking']], ['Villa Coloniale', 'villa', 'Grand-Bassam, quartier France', 'grande', 'Grand-Bassam', 10, 5, 4, 190000, '#b98a2e', ['Jardin', 'Accès plage', 'Climatisation']],
      ['Appartement Azuretti', 'p2', 'Grand-Bassam, Azuretti', 'grande', 'Grand-Bassam', 4, 2, 1, 48000, '#3c7fb0', ['Wifi', 'Climatisation', 'Balcon']], ['Studio Plage', 'studio', 'Grand-Bassam, Mockeyville', 'grande', 'Grand-Bassam', 2, 1, 1, 32000, '#d9573f', ['Wifi', 'Climatisation']]],
    'san-pedro-evasion': [
      ['Villa Monogaga', 'villa', 'San-Pédro, Monogaga', 'grande', 'San-Pédro', 8, 4, 3, 140000, '#2f7f86', ['Accès plage', 'Jardin', 'Cuisinier sur demande']], ['Appartement Balmer', 'p3', 'San-Pédro, Balmer', 'grande', 'San-Pédro', 6, 3, 2, 52000, '#8c4a79', ['Wifi', 'Climatisation', 'Parking']], ['Studio du Port', 'studio', 'San-Pédro centre', 'grande', 'San-Pédro', 2, 1, 1, 25000, '#4f6d3a', ['Wifi', 'Climatisation']]]
  };
  const G = (id, name, address, lat, lng) => ({ id, name, address, phone: '', hours: 'Lun. à sam., 8 h à 18 h', lat, lng });
  const WHO = {
    lagune: ['Lagune Auto (exemple)', '+225 05 00 00 05 59', null], 'savane-rent': ['Savane Rent (exemple)', '+225 05 00 00 05 60', [G('bouake', 'Bouaké centre', 'Quartier Commerce, Bouaké', 7.69, -5.03)]],
    'assinie-sejours': ['Assinie Séjours (exemple)', '+225 05 00 00 05 61', [G('assinie', 'Assinie', 'Assinie', 5.13, -3.28)]], 'san-pedro-evasion': ['San-Pédro Évasion (exemple)', '+225 05 00 00 05 62', [G('sanpedro', 'San-Pédro', 'San-Pédro centre', 4.75, -6.64)]]
  };
  function make(slug, now, moi) {
    const db = Core.seed(now, false), [company, phone, ags] = WHO[slug], base = db.vehicles[0], h0 = db.homes[0], code = slug.slice(0, 2).toUpperCase(), cars = CARS[slug] || [], homes = HOMES[slug] || [];
    Object.assign(db.settings, { company, phone, whatsapp: phone, payNumbers: 'Wave : ' + phone }); Object.assign(db.settings.modules, { cars: cars.length > 0, homes: homes.length > 0, pack: false }); if (ags) db.agencies = ags; const own = cars.map(([model, brand, year, cat, body, c, seats, gear, fuel, bags, price, a, features, drv], i) => ({ ...structuredClone(base), id: code.toLowerCase() + 'v' + i, brand, model, year, cat, body, color: COLORS[c], seats, doors: body === 'pickup' ? 4 : 5, gear, fuel, bags, price, deposit: price * 5, agency: db.agencies[a].id, km: 21000 + i * 7300, oil: 20000 + i * 7300, features, kmPrice: Math.round(price / 200 / 25) * 25 || 100, photo: '', driverOnly: !!drv, minAge: price > 60000 ? 25 : 21, plate: `${code}-${200 + i}-CI`, active: true }));
    /* Lagune Auto garde ses véhicules d'origine, masqués : le réseau de secours entre loueurs s'en sert. */
    db.vehicles = slug === 'lagune' ? [...db.vehicles.map(v => ({ ...v, plate: v.plate.replace('EX-1', 'LG-1'), active: !['picanto', 'hiace', 'master'].includes(v.id) })), ...own] : own;
    db.homes = homes.map(([name, type, area, zone, commune, guests, beds, baths, night, hue, features], i) => ({ ...structuredClone(h0), id: code.toLowerCase() + 'h' + i, name, type, area, zone, commune, address: area, guests, beds, baths, night, week: Math.round(night * 6.2 / 1000) * 1000, month: type === 'villa' ? 0 : Math.round(night * 21 / 1000) * 1000, cleanFee: type === 'villa' ? 25000 : 10000, deposit: night * 2, minNights: type === 'villa' ? 2 : 1, hue, features, ownerId: '', ownerPct: 0, active: true }));
    /* La cliente d'exemple a le même compte partout. */
    const awa = moi.users.find(u => u.id === 'awa'); db.users = [{ ...structuredClone(awa), points: 0 }]; return db;
  }
  return { slugs: Object.keys(WHO), all: (now, moi) => Object.fromEntries(Object.keys(WHO).map(s => [s, make(s, now, moi)])), count: s => [(CARS[s] || []).length, (HOMES[s] || []).length] };
})();
