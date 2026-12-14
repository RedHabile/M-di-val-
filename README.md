# War The Knights — Les Bannières d’Acier

Jeu de bataille médiévale 3D solo, construit avec React, TypeScript, Three.js et Vite.

## Jouer localement

```bash
npm install
npm run dev
```

## Production

```bash
npm run build
npm run preview
```

Le build de production est généré dans `dist/`.

## Publier sur Vercel

Le fichier `vercel.json` configure déjà la commande de build, le dossier `dist` et la réécriture SPA.

1. Importer ce dépôt sur [vercel.com/new](https://vercel.com/new).
2. Conserver les paramètres détectés (`vite`, `npm run build`, `dist`).
3. Cliquer sur **Deploy**.

Ou avec la CLI Vercel, sur une machine connectée à votre compte :

```bash
npx vercel --prod
```

Aucune clé API ni service de jeu distant n’est nécessaire. Les combattants sont contrôlés localement par l’IA et la progression est enregistrée dans le stockage local du navigateur.

## Modes et commandes

- **Conquête** : quatre zones A/B/C/D, points de présence et d’élimination, premier à 800.
- **Assaut du château** : quatre étapes, trois vies et général final en trois phases.
- **Clavier** : ZQSD/WASD, J attaque, K attaque lourde, L garde, Espace esquive, Q verrouillage, R cri de guerre, H potion.
- **Souris** : clic sur le champ de bataille pour capturer le pointeur, clic gauche attaque, clic droit garde, molette zoom.
- **Mobile** : joystick analogique, glissement pour la caméra et boutons tactiles dédiés.

L’armurerie débloque des lames par niveau et des renforcements permanents avec l’or gagné en bataille.
