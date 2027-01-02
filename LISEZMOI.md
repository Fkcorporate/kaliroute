# Application de location de véhicules, version 3

Aucune bibliothèque à installer : il faut seulement Node.js 20 ou plus.

## Essayer sur votre Mac

```
cd location-vehicules
npm run demo          une agence remplie d'exemples, http://localhost:3000
npm run plateforme    plusieurs loueurs, http://localhost:3000 et http://localhost:3000/console
npm test              vérifications
```

En démonstration, le mot de passe provisoire de `admin@exemple.com` s'affiche dans le Terminal au premier lancement. Pour la console locale : `vous@exemple.com` et `essai-local-1`.

## Deux façons de l'utiliser

- **Une seule agence** : ne définissez pas `MULTI`. Vos données de la version 1 sont reprises telles quelles.
- **Place de marché** : `MULTI=1`. L'accueil `/` montre aux particuliers les voitures et résidences de tous les pros. Les pros s'inscrivent sur `/pro` ; chacun a son adresse `/l/son-nom/`, ses données dans un dossier à part, ses clés et son argent. Votre console est sur `/console`.

Un particulier a un seul compte, valable chez tous les pros. Un pro ne reçoit sa fiche qu'au moment d'une réservation chez lui. Il paie le pro directement : l'argent des locations ne passe pas par vous.

**Qui paie, et quand** (console, Modèle et tarifs) :
- *Tout gratuit*, réglage de départ : aucune limite, aucun paiement demandé.
- *Abonnement* : chaque pro choisit une formule. À l'activation, les pros déjà inscrits gardent un délai gratuit, 30 jours par défaut.
- *Commission* : un pourcentage des réservations faites depuis votre accueil, calculé une fois la location terminée, hors taxe de nuitée, caution, retards et dommages. Le taux est celui du jour de la réservation. Le pro la règle ensuite ; elle n'est pas prélevée automatiquement.
- *Les deux*.

Un nouveau pro attend votre validation avant que ses annonces paraissent. Les véhicules d'exemple de son espace ne sont jamais publiés.

Après l'échéance, 7 jours de grâce, puis les nouvelles réservations sont bloquées ; les données restent lisibles. Les prix des formules sont des exemples à changer.

## Votre console

Adresse : `/console`, avec `SUPER_EMAIL` et `SUPER_PASSWORD`. Ce compte est le titulaire ; son mot de passe se change sur l'hébergeur.

- **Tableau de bord** : revenus, clients à relancer, et la liste des points à régler avant d'ouvrir au public.
- **Pros** : validation, fiche, formule, remise, jours offerts, paiements, notes privées, suspension, archivage. La suppression définitive demande d'archiver puis de recopier l'adresse du client.
- **Paiements** : trois façons de recevoir l'argent. Vous le notez ; le client le déclare dans son espace et vous vérifiez ; ou il paie en ligne si vous renseignez `PLATFORM_CINETPAY_API_KEY` et `PLATFORM_CINETPAY_SITE_ID` (testé avec un simulateur, faites un vrai petit paiement).
- **Modèle et tarifs** : gratuit, abonnement ou commission, puis formules : prix, limites (véhicules, résidences, comptes d'équipe) et fonctions incluses. Les véhicules et résidences d'exemple ne comptent pas. La facture FNE reste dans toutes les formules.
- **Annonces** : toutes les annonces des pros ; vous pouvez en retirer une avec une raison, que le pro voit.
- **Particuliers** : comptes inscrits, blocage.
- **Textes du site** : accueil des particuliers, page des pros, contact, points forts, questions, textes légaux, inscriptions ouvertes ou fermées.
- **Équipe et profils** : Gestionnaire, Comptable, Assistance, Éditeur de la page, Associé, ou sur mesure. Les droits sont contrôlés par le serveur. Couper un accès ferme ses sessions tout de suite.
- **Assistance** : entrer dans l'espace d'un client dure une heure, s'inscrit dans son journal, et ne permet ni les mots de passe, ni les clés, ni l'équipe, ni les versements. Le client peut refuser dans Mon abonnement.
- **Sauvegarde** : un fichier avec toutes les données, sans mots de passe, clés ni photos. Il sert d'archive ; il n'y a pas de bouton pour le recharger. Pour une restauration complète, activez les instantanés du disque chez l'hébergeur.

## E-mails

1. Créez un compte Brevo, ajoutez votre adresse d'expéditeur (Senders) et validez-la. Avec votre propre nom de domaine, authentifiez-le aussi : sinon beaucoup de messages finissent en indésirables.
2. Créez une clé API (SMTP & API, API keys), pas une clé SMTP.
3. Chez l'hébergeur : `BREVO_API_KEY` et `MAIL_FROM` (l'adresse validée).
4. Console, Journal, « M'envoyer un e-mail d'essai ».

Partent alors tout seuls : nouvelle réservation, acompte déclaré, confirmation, annulation, expiration, message (un toutes les 10 minutes au plus par dossier), validation d'un pro, badge, annonce retirée ou signalée, mot de passe oublié. Sans clé, l'application marche mais rien ne part. Les messages en attente au moment d'un redémarrage sont perdus.

## Confiance

- **Badge « Vérifié ».** Le pro envoie ses pièces dans Mes annonces. Elles sont chiffrées avec `SECRET_KEY`, visibles seulement des profils qui gèrent les pros, et chaque lecture est notée au journal. Effacez-les quand vous n'en avez plus besoin. Le badge dit aux clients que vous avez vraiment contrôlé.
- **Dossier conducteur.** Avant de conduire lui-même, le client envoie son permis (recto, verso) et une pièce d'identité au loueur chez qui il réserve. Les images sont chiffrées avec `SECRET_KEY` ; seuls ce loueur, son équipe et le client les voient, pas l'assistance. À la remise des clés, le loueur compare la personne et ses originaux, puis coche la case : sans elle, pas de départ (réglage du loueur).
- **Alertes.** Permis expiré, permis qui expire pendant la location, même numéro sur plusieurs comptes.
- **Effacement.** Les images s'effacent 30 jours après la dernière location (7 à 365 jours, réglage du loueur). Elles restent tant qu'une location est en cours ou à venir, qu'une somme ou une caution n'est pas réglée, qu'un incident est ouvert, ou que le loueur les garde pour un litige. Le numéro du permis reste au dossier. Les copies faites par l'hébergeur (instantanés du disque) suivent leur propre durée.
- **Visage et contrôle automatique des pièces.** Non inclus : la biométrie demande une autorisation préalable de l'ARTCI.
- **Signalements.** Un particulier peut signaler une annonce ; vous la retirez ou classez le signalement dans Annonces.

## Google et partage

Chaque annonce en ligne a sa page (`/annonce/...`), avec photo et prix quand on la partage. Chaque ville a la sienne (`/voitures/abidjan`, `/residences/assinie`). Après la mise en ligne, déclarez `https://votre-adresse/sitemap.xml` dans Google Search Console. L'apparition dans Google prend du temps et n'est pas garantie.

## Mettre en ligne sur Render

1. Déposez ce dossier dans un dépôt GitHub privé. Dézippez d'abord, puis déposez le contenu du dossier, pas le zip.
   Les gros fichiers du contrôle d'identité sont livrés à part (`kaliroute-identite.zip`), en lots à déposer un par un. Le site marche sans eux : seul le contrôle du visage maison reste indisponible.
2. Render : New, Blueprint, puis choisissez le dépôt.
3. Renseignez `BASE_URL` (sans barre finale), `SUPER_EMAIL` et `SUPER_PASSWORD`.

Le disque persistant est indispensable et demande une formule payante. Une seule instance du serveur à la fois.

## Raccorder les services (Gérer, Réglages, Raccordements)

**CinetPay.** Clé API et identifiant du site. L'argent arrive sur le compte du loueur.

**Facture normalisée électronique (FNE).** Obligatoire en Côte d'Ivoire. Pour passer par un logiciel, l'entreprise demande l'accord de la DGI :
1. Inscription sur la plateforme de test FNE et réglage de l'établissement et du point de vente.
2. Dans l'application : clé de test et adresse de test, puis quelques factures et avoirs.
3. Envoi des spécimens à support.fne@dgi.gouv.ci.
4. Après validation, la DGI donne l'adresse de production et la clé.
Seuls les domaines `dgi.gouv.ci` et l'adresse de test sont acceptés ; ajoutez-en avec `FNE_HOSTS` si la DGI vous en donne une autre. Les amendes refacturées et les dommages ne sont pas envoyés : demandez à votre comptable comment les traiter.

**WhatsApp.** Il faut un compte WhatsApp Business (Meta), un numéro et un jeton permanent.
- Webhook : `https://votre-adresse/webhook/whatsapp`, jeton de vérification `WA_VERIFY`, abonnement au champ `messages`. `WA_APP_SECRET` est le secret de l'application Meta.
- Meta exige des modèles approuvés pour écrire en premier à un client. Créez-les en français, catégorie Utilitaire, avec ces variables :

| Modèle | Variables dans l'ordre |
|---|---|
| `loc_depart` | nom, véhicule, date, agence, référence |
| `loc_retour` | nom, véhicule, date, agence |
| `loc_retard` | nom, véhicule, date prévue |
| `loc_acompte` | nom, montant, véhicule, référence |
| `loc_solde` | nom, montant, référence |
| `sej_arrivee` | nom, résidence, date, quartier, référence |
| `sej_depart` | nom, résidence, date |
| `loc_mouvement` | nom du propriétaire, véhicule, kilomètres |

Sans raccordement, les rappels se préparent seuls et partent d'un toucher depuis votre WhatsApp.

**Messages vocaux.** Un service de transcription compatible (`TRANSCRIBE_URL`). Sans lui, le robot demande au client d'écrire.

**Boîtiers GPS.** L'adresse et la clé de l'agence s'affichent dans Réglages. Le boîtier envoie :

```
{"cle":"…","plaque":"AB-123-CD","lat":5.32,"lng":-4.01,"vitesse":45}
```

## Règles à connaître

- **Kilomètres sans contrat.** Deux contrôles : le GPS, et l'écart de compteur entre deux locations, qui marche sans boîtier. Un déplacement interne déclaré avant de partir ne déclenche rien. L'agence explique, le propriétaire accepte ou conteste. Une explication ne peut pas être effacée de sa vue.
- **Part du propriétaire.** Calculée sur la location encaissée, hors chauffeur, options et livraison. Les dommages payés lui reviennent en totalité. La part est figée à la réservation.
- **Confiance.** La caution baisse seulement, jamais elle n'augmente. Les notes restent dans chaque agence.
- **Secours.** Un loueur active le réseau dans Réglages quand sa vraie flotte est saisie. Le client est transmis après accord du partenaire.
- **Sans réseau.** Départ, retour, signature, amende, message et déplacement s'enregistrent sur l'appareil, qui doit avoir ouvert l'application en ligne au moins une fois. Ils partent au retour du réseau. Des données de clients restent donc sur cet appareil jusqu'à la déconnexion.

## Résidences meublées

Activez « Résidences meublées » dans Réglages, Fonctions actives. « Offre résidence et voiture » ajoute le pack. Pour une activité de résidences seule, désactivez « Location de véhicules ». Les cinq logements fournis sont des exemples à remplacer.

- **Prix.** Nuit, semaine et mois. L'application retient le calcul le moins cher, et une nuit de plus ne coûte jamais moins.
- **Adresse et accès.** Le site montre le quartier. L'adresse est donnée une fois le séjour confirmé, l'accès après l'acompte.
- **Registre.** Le client remplit les fiches avant d'arriver. Les clés ne peuvent pas être remises sans registre complet, contrat signé, caution et ménage fini. Le propriétaire ne voit jamais ces identités. Vérifiez auprès des autorités le format et la durée de conservation attendus.
- **Taxe communale de nuitée** (annexe fiscale 2026). 1 000 F dans les communes du district d'Abidjan et celles de plus de 20 000 habitants, 500 F dans les autres communes et à Yamoussoukro, 300 F hors commune. À déclarer et reverser au trésorier municipal au plus tard le 15 du mois suivant l'encaissement. L'application prépare le montant par commune ; le versement se fait à la main. La loi ne précise pas si la nuitée se compte par personne : le réglage permet les deux, demandez à la mairie. La taxe de développement touristique (TDT) n'est pas calculée : voyez-la avec votre comptable.
- **Facture FNE.** La taxe de nuitée n'est pas envoyée comme un revenu. À valider avec votre comptable.
- **Pack.** Un seul paiement est réparti entre le séjour et la voiture, et les confirme ensemble. Chacun garde son contrat et sa caution. Annuler l'un n'annule pas l'autre.

## Sur téléphone

Sous 720 pixels de large, l'application passe en version téléphone : menu en bas, réservation en trois étapes (Dates, Options, Vous), et pour l'agence une liste « À faire » dans l'ordre d'urgence. Les règles sont les mêmes que sur grand écran. L'affichage est clair au départ ; chacun peut choisir Sombre dans Compte, et son choix est gardé sur son appareil.
Pour l'avoir comme une application : ouvrez le site sur le téléphone, puis « Ajouter à l'écran d'accueil ».

## Apparence (version 2.3)

- La police est fournie avec l'application (`police.woff2`, Hanken Grotesk, licence libre OFL) : rien n'est chargé depuis Google.
- Les couleurs sont regroupées en haut de `public/style.css`. Les animations d'écran sont dans `public/fluide.js` et s'arrêtent si le téléphone demande de réduire les animations.
- Les véhicules et logements sont dessinés tant qu'aucune photo n'est ajoutée. Vos vraies photos les remplacent : Gérer, Flotte ou Résidences, puis la fiche.

## Vérifications des particuliers

Réglages : console, Vérifications. Sans les clés d'un service, rien n'est demandé au client.

- **E-mail** : un code à six chiffres, avant la première réservation. Il part dès que Brevo est branché (`BREVO_API_KEY`, `MAIL_FROM`).
- **Téléphone** : un code par WhatsApp, ou par SMS en secours.
  - WhatsApp (Meta) : créez un modèle de message de catégorie « Authentification », en français, avec bouton « Copier le code », nommé `code_kaliroute`. Puis `PLATFORM_WA_TOKEN` et `PLATFORM_WA_PHONE_ID`. Un autre nom de modèle : `PLATFORM_WA_TEMPLATE`.
  - SMS (Twilio) : `SMS_SID`, `SMS_TOKEN`, `SMS_FROM`.
  - Les codes partent seulement vers les pays de `TEL_PAYS` (indicatifs séparés par des virgules). Un plafond par jour se règle dans la console.
- **Identité et visage, avec votre propre programme** (dossier `controle`) : choisi au départ dans la console.
  - Le client photographie sa pièce, puis tourne la tête et s'approche, dans un ordre tiré au hasard. Le programme lit la zone codée de la pièce et ses chiffres de contrôle, vérifie que le visage est vivant, puis le compare à la photo de la pièce.
  - Tout se calcule sur votre serveur, en mémoire. À la fin, et seulement avec l'accord du client, la pièce et la photo prise en direct vont dans le dossier des loueurs chez qui il a une réservation en cours. Elles sont chiffrées, lisibles par ce loueur et le client seulement, et effacées comme le permis : 30 jours après la dernière location, sauf litige. La plateforme ne les voit pas.
  - Autres contrôles : photocopie en noir et blanc, image figée, pièce déjà utilisée par un autre compte (une empreinte chiffrée du numéro est gardée, jamais le numéro), date de naissance différente, pièce qui expire avant le retour.
  - **Serveur** : il faut au moins 1 Go de mémoire, mieux 2 Go. Sur une offre plus petite, le programme reste fermé au lieu de faire tomber le site.
  - **Limites** : c'est une aide, pas une garantie. Il peut se laisser tromper par une vidéo truquée ou un masque réaliste, et se tromper plus souvent sur certains visages, notamment les peaux foncées, moins présentes dans les photos qui ont servi à créer ces modèles. Au moindre doute, il dit « à vérifier » et le loueur décide. Aucun client n'est bloqué par le programme.
  - **Avant d'ouvrir** : console, Vérifications, « Faire un essai sur moi », avec au moins 20 essais de la bonne personne et 20 avec la pièce de quelqu'un d'autre, volontaires et d'accord. Répondez à la question finale : le bilan calcule les erreurs et conseille la sévérité à choisir.
  - Le permis n'a pas de zone codée : le visage est comparé, mais le loueur regarde la pièce.
  - Les composants libres utilisés sont cités dans `controle/LICENCES.md`, à garder.
- **Identité et visage, chez Didit** : créez un parcours « KYC » avec pièce d'identité, présence réelle et comparaison du visage, acceptant la CNI, le passeport et le permis ivoiriens. Puis `DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID` et, pour les résultats immédiats, `DIDIT_WEBHOOK_SECRET` avec l'adresse `https://votre-site/plateforme/identite`.
  - **Fermé au départ.** L'analyse du visage demande une autorisation préalable de l'ARTCI (loi 2013-450, article 7). Saisissez sa référence dans la console pour l'ouvrir.
  - Proposé seulement après une réservation, toujours facultatif, cinq essais au plus. Avec Didit, le site garde le résultat, la date et le type de pièce, jamais les images. L'effacement est demandé à Didit après 30 jours.
- Si un service d'envoi est en panne, le client peut quand même réserver pendant deux heures.

## Mode simple des loueurs

Un nouveau loueur ne voit que quatre rubriques : Aujourd'hui, Mes annonces, Réservations et Messages. Un guide l'aide à démarrer, et les formulaires montrent d'abord l'essentiel. « Plus d'outils » ouvre tout le reste (planning, tarifs, finances, chauffeurs, GPS…), et « Mode simple » revient en arrière. Le choix est propre à chaque membre de l'équipe. Pour un nouveau loueur, demandez-lui de vérifier ses lieux de départ : ils fixent la ville de ses annonces.

## Questions, avis et favoris

- **Questions** : sur chaque annonce, un client connecté peut écrire au loueur avant de réserver. Le loueur répond dans Messages et reçoit un e-mail. Une question sans suite s'efface au bout d'un an.
- **Avis** : possibles après une location ou un séjour terminé, une fois par réservation. Le loueur répond en public. Il ne peut pas masquer un avis : il le signale, et vous décidez dans la console, rubrique Annonces.
- **Favoris** : gardés sur l'appareil, puis sur le compte une fois connecté.

## Copie automatique

Chaque nuit, tout (données, photos, pièces) part chiffré chez un second hébergeur. Sept copies de la semaine et quatre du dimanche sont gardées, donc une pièce effacée disparaît aussi des copies en cinq semaines au plus.

1. Ouvrez un compte chez un hébergeur compatible S3 (Cloudflare R2, Backblaze B2, Scaleway) et créez un espace de stockage privé, appelé « bucket ».
2. Créez une clé d'accès limitée à cet espace, avec droit d'écriture.
3. Dans Render, Environment, ajoutez `BACKUP_URL` (adresse du service, puis `/` et le nom de l'espace), `BACKUP_KEY_ID`, `BACKUP_SECRET` et `BACKUP_PASS`, une phrase de 14 caractères au moins. Chez un autre hébergeur que R2, ajoutez aussi `BACKUP_REGION`.
4. **Notez la phrase hors de l'ordinateur.** Sans elle, personne ne peut rouvrir les copies.
5. Console, Journal, « Copier maintenant ».

Pour restaurer : téléchargez une copie, puis lancez `BACKUP_PASS="votre phrase" node restaurer.js jour-3.kali ./data-restaure`. Le programme affiche la valeur de `SECRET_KEY` à remettre dans Render.

## Version démo

- Adresse : `/demo`. Le même site, rempli de voitures et de résidences inventées chez cinq loueurs.
- Le visiteur peut réserver, passer côté pro ou côté propriétaire. Tout reste dans son navigateur, rien n'arrive sur le serveur.
- Un lien y mène depuis l'accueil et la page des pros. Pour la fermer : console, Textes du site, Version démo.
- Le catalogue se modifie dans `public/exemples.js`.

## Film d'accueil

Le film fourni a été créé en 3D pour Kaliroute. La voiture vient du modèle « Car Concept » d'Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, licence CC BY 4.0, modifié (peinture, logos retirés, scène). Cette licence oblige à garder le crédit en bas de l'accueil tant que ce film ou ses images sont utilisés. Le modèle n'est pas une voiture à louer : ne le présentez pas comme telle.

- Pour mettre votre vidéo : console, Textes du site, Film d'accueil. MP4 H.264, 40 Mo au plus, 5 Mo conseillés.
- La vidéo démarre seule, sans son. L'image fixe reste seulement si le téléphone économise les données, en 2G, ou si les animations sont réduites dans les réglages de l'appareil ; un bouton lance alors la lecture.

## Avant d'ouvrir au public

- Conditions de location, suivi GPS des clients et conservation des permis : avis d'un juriste, et formalités auprès de l'ARTCI pour les données personnelles.
- Un vrai petit paiement CinetPay, une vraie facture de test FNE, un vrai message WhatsApp. Ces raccordements ont été testés avec des simulateurs.
