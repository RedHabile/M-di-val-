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

Le projet utilise Vite à la racine du dépôt. `vercel.json` définit la commande `npm run build`, le dossier de sortie `dist` et la réécriture SPA. Les chemins d’entrée et les imports ont été alignés sur cette structure.

1. Importer ce dépôt sur [vercel.com/new](https://vercel.com/new).
2. Vérifier les paramètres : framework **Vite**, commande `npm run build`, dossier de sortie `dist`, répertoire racine `./`.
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
