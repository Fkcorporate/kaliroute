/* Rouvre une copie automatique dans un dossier vide.
   Usage : BACKUP_PASS="votre phrase" node restaurer.js jour-3.kali ./data-restaure */
'use strict';
const { unpack } = require('./sauvegarde.js'), [, , file, dir] = process.argv;
if (!file || !dir || !process.env.BACKUP_PASS) { console.error('Usage : BACKUP_PASS="votre phrase" node restaurer.js fichier.kali dossier-vide'); process.exit(1); }
unpack(file, dir, process.env.BACKUP_PASS).then(r => { console.log(`${r.files} fichiers restaurés dans ${dir}.`); const k = r.extra['SECRET_KEY.txt']; if (k) console.log(`Remettez cette valeur dans SECRET_KEY, sinon les pièces et les clés restent illisibles :\n${k}`); }).catch(e => { console.error(e.message); process.exit(1); });
